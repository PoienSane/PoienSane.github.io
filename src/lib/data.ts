import fs from "node:fs";
import path from "node:path";
import { sql, eq, and, inArray, ilike, arrayOverlaps, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { questions, bankMeta } from "@/db/schema";
import type { Q } from "./types";

const DATA_DIR = path.join(/*turbopackIgnore: true*/ process.cwd(), "data");
let ready: Promise<void> | null = null;

export function readStats(): Record<string, unknown> | null {
  try {
    return JSON.parse(fs.readFileSync(path.join(DATA_DIR, "reports", "stats.json"), "utf8"));
  } catch {
    return null;
  }
}

/** 首次访问时建表并把 data/questions.json 导入 PostgreSQL；题库重建(generated_at 变化)后自动重导。 */
export function ensureData(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      await db.execute(sql`CREATE TABLE IF NOT EXISTS bank_meta (k text PRIMARY KEY, v text NOT NULL)`);
      await db.execute(sql`CREATE TABLE IF NOT EXISTS questions (
        id text PRIMARY KEY, grade text NOT NULL, unit_name text, domain text NOT NULL, type text NOT NULL, difficulty integer NOT NULL,
        year integer, region text, exam_type text, has_img boolean NOT NULL DEFAULT false, simhash text,
        topic_tags text[] NOT NULL, unit_tags text[] NOT NULL, method_tags text[] NOT NULL, scene_tags text[] NOT NULL, search text NOT NULL, data jsonb NOT NULL)`);
      const file = path.join(DATA_DIR, "questions.json");
      const stats = readStats();
      if (!fs.existsSync(file) || !stats) return;
      const cur = await db.select().from(bankMeta).where(eq(bankMeta.k, "generated_at"));
      if (cur[0]?.v === stats.generated_at) return;
      const all: Q[] = JSON.parse(fs.readFileSync(file, "utf8"));
      await db.execute(sql`TRUNCATE questions`);
      for (let i = 0; i < all.length; i += 150) {
        await db.insert(questions).values(
          all.slice(i, i + 150).map((q) => ({
            id: q.id, grade: q.grade, unitName: q.unit_name, domain: q.domain, type: q.type, difficulty: q.difficulty,
            year: q.source.year, region: q.source.region, examType: q.source.exam_type, hasImg: q.has_img, simhash: q.simhash,
            topicTags: q.tags.topic_tags, unitTags: q.tags.unit_tags, methodTags: q.tags.method_tags, sceneTags: q.tags.scene_tags,
            search: q.search, data: q as unknown as Record<string, unknown>,
          })),
        );
      }
      await db.delete(bankMeta);
      await db.insert(bankMeta).values({ k: "generated_at", v: String(stats.generated_at) });
    })().catch((e) => {
      ready = null;
      throw e;
    });
  }
  return ready;
}

export interface Filter {
  grade?: string[]; type?: string[]; level?: string[]; domain?: string[]; unit?: string[]; topic?: string[]; method?: string[]; scene?: string[];
  year?: string[]; region?: string[]; examType?: string[]; img?: string; q?: string; ids?: string[]; hasSource?: string;
}
const L = (s?: string | null) => (s ? s.split(",").filter(Boolean) : undefined);
export function parseFilter(sp: URLSearchParams): Filter {
  return {
    grade: L(sp.get("grade")), type: L(sp.get("type")), level: L(sp.get("level")), domain: L(sp.get("domain")), unit: L(sp.get("unit")),
    topic: L(sp.get("topic")), method: L(sp.get("method")), scene: L(sp.get("scene")), year: L(sp.get("year")), region: L(sp.get("region")),
    examType: L(sp.get("examType")), img: sp.get("img") ?? undefined, q: sp.get("q")?.trim() || undefined, ids: L(sp.get("ids")),
    hasSource: sp.get("hasSource") ?? undefined,
  };
}
export function where(f: Filter): SQL | undefined {
  const c: (SQL | undefined)[] = [];
  if (f.grade) c.push(inArray(questions.grade, f.grade));
  if (f.type) c.push(inArray(questions.type, f.type));
  if (f.level) c.push(inArray(questions.difficulty, f.level.map(Number)));
  if (f.domain) c.push(inArray(questions.domain, f.domain));
  if (f.unit) c.push(inArray(questions.unitName, f.unit));
  if (f.topic) c.push(arrayOverlaps(questions.topicTags, f.topic));
  if (f.method) c.push(arrayOverlaps(questions.methodTags, f.method));
  if (f.scene) c.push(arrayOverlaps(questions.sceneTags, f.scene));
  if (f.year) c.push(inArray(questions.year, f.year.map(Number)));
  if (f.region) c.push(inArray(questions.region, f.region));
  if (f.examType) c.push(inArray(questions.examType, f.examType));
  if (f.img === "1") c.push(eq(questions.hasImg, true));
  if (f.img === "0") c.push(eq(questions.hasImg, false));
  if (f.hasSource === "1") c.push(sql`${questions.year} is not null`);
  if (f.ids) c.push(inArray(questions.id, f.ids));
  if (f.q) for (const w of f.q.split(/\s+/).slice(0, 5)) c.push(ilike(questions.search, `%${w.replace(/[%_]/g, "")}%`));
  const cs = c.filter(Boolean) as SQL[];
  return cs.length ? and(...cs) : undefined;
}

export async function listQuestions(f: Filter, opts: { limit: number; offset: number; seed?: string; stripAnswers?: boolean }) {
  await ensureData();
  const w = where(f);
  const total = (await db.select({ n: sql<number>`count(*)::int` }).from(questions).where(w))[0].n;
  const base = db.select({ data: questions.data }).from(questions).where(w);
  const rows = await (opts.seed ? base.orderBy(sql`md5(${opts.seed} || ${questions.id})`) : base.orderBy(questions.id)).limit(opts.limit).offset(opts.offset);
  const items = rows.map((r) => r.data as unknown as Q);
  return { total, items: opts.stripAnswers ? items.map(stripAns) : items };
}
export function stripAns(q: Q): Q {
  return { ...q, answer: "", analysis: "", ans_text: "", choice_key: null, blank_answers: [] };
}

export async function facets() {
  await ensureData();
  const g = async (col: string) => {
    const r = await db.execute(sql.raw(`select ${col} as k, count(*)::int as n from questions where ${col} is not null group by 1 order by 2 desc`));
    return r.rows as { k: string | number; n: number }[];
  };
  const arr = async (col: string) => {
    const r = await db.execute(sql.raw(`select t as k, count(*)::int as n from questions, unnest(${col}) t group by 1 order by 2 desc`));
    return r.rows as { k: string; n: number }[];
  };
  const [grade, type, level, domain, unit, year, region, examType, topic, method, scene, unitTags] = await Promise.all([
    g("grade"), g("type"), g("difficulty"), g("domain"), g("unit_name"), g("year"), g("region"), g("exam_type"),
    arr("topic_tags"), arr("method_tags"), arr("scene_tags"), arr("unit_tags"),
  ]);
  const total = (await db.execute(sql`select count(*)::int n, count(*) filter (where has_img)::int img, count(*) filter (where year is not null)::int src from questions`)).rows[0] as { n: number; img: number; src: number };
  return { total: total.n, withImg: total.img, withSourceTag: total.src, grade, type, level, domain, unit, year, region, examType, topic, method, scene, unitTags };
}
