import { sql, inArray } from "drizzle-orm";
import { db } from "@/db";
import { questions } from "@/db/schema";
import { ensureData } from "./data";
import { GRADES, unitsOfGrade } from "./units";
import type { Q, PaperResult, PaperSection } from "./types";

interface Row { id: string; type: string; domain: string; difficulty: number; unit_name: string | null; grade: string; simhash: string | null; topics: string[] }
let pool: Row[] | null = null;
async function getPool(): Promise<Row[]> {
  await ensureData();
  if (!pool) {
    const r = await db.execute(sql`select id, type, domain, difficulty, unit_name, grade, simhash, topic_tags as topics from questions`);
    pool = r.rows as unknown as Row[];
  }
  return pool;
}
export function invalidatePool() { pool = null; }

export function mulberry32(a: number) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export { GRADES, unitsOfGrade };

interface Slot { type: string; n: number; total: number; title: string }
interface BP { title: string; minutes: number; total: number; slots: Slot[]; domainShare?: Record<string, number>; note: string }
const S = (type: string, n: number, total: number, title: string): Slot => ({ type, n, total, title });
const FULL: Slot[] = [S("单选", 10, 30, "单项选择题"), S("填空", 6, 18, "填空题"), S("作图", 2, 6, "作图题"), S("实验探究", 3, 22, "实验探究题"), S("计算", 2, 16, "计算题"), S("综合分析", 1, 8, "综合分析题")];
export const PRESETS: Record<string, BP> = {
  unit: { title: "单元测试", minutes: 40, total: 50, note: "单元测默认蓝图(未经真题统计校准)", slots: [S("单选", 6, 18, "单项选择题"), S("填空", 4, 12, "填空题"), S("实验探究", 1, 10, "实验探究题"), S("计算", 1, 10, "计算题")] },
  mid: { title: "期中考试", minutes: 90, total: 100, note: "默认蓝图(未经真题统计校准)", slots: [S("单选", 8, 24, "单项选择题"), S("填空", 6, 18, "填空题"), S("作图", 2, 6, "作图题"), S("实验探究", 2, 20, "实验探究题"), S("计算", 2, 20, "计算题"), S("综合分析", 1, 12, "综合分析题")] },
  final: { title: "期末考试", minutes: 90, total: 100, note: "默认蓝图(未经真题统计校准)", slots: [S("单选", 8, 24, "单项选择题"), S("填空", 6, 18, "填空题"), S("作图", 2, 6, "作图题"), S("实验探究", 2, 20, "实验探究题"), S("计算", 2, 20, "计算题"), S("综合分析", 1, 12, "综合分析题")] },
  zhongkao: { title: "中考模拟", minutes: 90, total: 100, note: "通用中考默认蓝图(单选10/填空6/作图2/实验3/计算2/综合1)，板块比例为默认值而非深圳真题统计", slots: FULL, domainShare: { 力: 0.38, 电: 0.32, 热: 0.12, 光: 0.08, 声: 0.03, 电磁: 0.07 } },
};
const CN = ["一", "二", "三", "四", "五", "六", "七"];
const DIFF_TARGET: Record<string, number> = { easy: 0.6, mid: 0.3, hard: 0.1 }; // 易=L2 中=L3 难=L4~L5 (按分值)
const cls = (d: number) => (d <= 2 ? "easy" : d === 3 ? "mid" : "hard");
function ham(a: string | null, b: string | null) {
  if (!a || !b) return 99;
  let h = 0;
  for (let i = 0; i < 16; i += 8) {
    let x = (parseInt(a.slice(i, i + 8), 16) ^ parseInt(b.slice(i, i + 8), 16)) >>> 0;
    while (x) { h += x & 1; x >>>= 1; }
  }
  return h;
}

export async function buildPaper(p: { preset: string; grade: string; unit?: string; seed: number }): Promise<PaperResult> {
  const bp = PRESETS[p.preset] ?? PRESETS.zhongkao;
  const rows = await getPool();
  const rnd = mulberry32(p.seed);
  let scope: Row[]; let scopeUnits: string[] = [];
  if (p.preset === "zhongkao") scope = rows;
  else {
    const gu = unitsOfGrade(p.grade).map((u) => u.name);
    scopeUnits = p.preset === "unit" && p.unit ? [p.unit] : p.preset === "mid" ? gu.slice(0, Math.ceil(gu.length / 2)) : gu;
    scope = rows.filter((r) => r.unit_name && scopeUnits.includes(r.unit_name));
  }
  const gaps: string[] = [];
  const chosen: Row[] = [];
  const used = new Set<string>();
  const sections: { slot: Slot; rows: Row[]; scores: number[] }[] = [];
  const dShare = bp.domainShare;
  const diffScore: Record<string, number> = { easy: 0, mid: 0, hard: 0 };
  const domCount: Record<string, number> = {};
  const nItems = bp.slots.reduce((a, s) => a + s.n, 0);
  for (const slot of bp.slots) {
    const picked: Row[] = []; const scores: number[] = [];
    for (let i = 0; i < slot.n; i++) {
      const sc = Math.floor(slot.total / slot.n) + (i < slot.total % slot.n ? 1 : 0);
      const base = scope.filter((r) => r.type === slot.type && !used.has(r.id) && !chosen.some((c) => ham(c.simhash, r.simhash) <= 3));
      if (!base.length) { gaps.push(`${slot.title}第${i + 1}题：范围内无可用候选(缺口)`); continue; }
      // 难度分类缺口最大者优先
      const classes = (["easy", "mid", "hard"] as const).filter((c) => base.some((r) => cls(r.difficulty) === c))
        .sort((a, b) => (DIFF_TARGET[b] * bp.total - diffScore[b]) - (DIFF_TARGET[a] * bp.total - diffScore[a]));
      let cand = base.filter((r) => cls(r.difficulty) === classes[0]);
      // 板块缺口最大者优先(仅中考蓝图)
      if (dShare) {
        const doms = [...new Set(cand.map((r) => r.domain))].filter((d) => d in dShare)
          .sort((a, b) => (dShare[b] * nItems - (domCount[b] || 0)) - (dShare[a] * nItems - (domCount[a] || 0)));
        if (doms.length) cand = cand.filter((r) => r.domain === doms[0]);
      } else {
        // 范围内专题均衡: 同一专题标签尽量不重复
        const seenT = new Set(chosen.flatMap((c) => c.topics));
        const fresh = cand.filter((r) => r.topics.some((t) => !seenT.has(t)));
        if (fresh.length) cand = fresh;
      }
      const r = cand[Math.floor(rnd() * cand.length)];
      picked.push(r); scores.push(sc); chosen.push(r); used.add(r.id);
      diffScore[cls(r.difficulty)] += sc; domCount[r.domain] = (domCount[r.domain] || 0) + 1;
    }
    sections.push({ slot, rows: picked, scores });
  }
  const ids = chosen.map((c) => c.id);
  const full = ids.length ? (await db.select({ data: questions.data }).from(questions).where(inArray(questions.id, ids))).map((r) => r.data as unknown as Q) : [];
  const byId = new Map(full.map((q) => [q.id, q]));
  let no = 0;
  const out: PaperSection[] = sections.filter((s) => s.rows.length).map((s, si) => ({
    title: `${CN[si]}、${s.slot.title}`, type: s.slot.type, each: s.scores[0] ?? 0,
    items: s.rows.map((r, i) => ({ q: byId.get(r.id)!, score: s.scores[i], no: ++no })),
  }));
  const total = out.reduce((a, s) => a + s.items.reduce((x, i) => x + i.score, 0), 0);
  const byType: Record<string, number> = {}, byDomain: Record<string, number> = {}, byLevel: Record<string, number> = {};
  chosen.forEach((c) => { byType[c.type] = (byType[c.type] || 0) + 1; byDomain[c.domain] = (byDomain[c.domain] || 0) + 1; byLevel["L" + c.difficulty] = (byLevel["L" + c.difficulty] || 0) + 1; });
  const scoreBy = (f: (c: Row) => string) => { const m: Record<string, number> = {}; sections.forEach((s) => s.rows.forEach((r, i) => { m[f(r)] = (m[f(r)] || 0) + s.scores[i]; })); return m; };
  const dm = scoreBy((r) => cls(r.difficulty));
  const gradeLabel = p.preset === "zhongkao" ? "九年级" : p.grade;
  const unitLabel = p.preset === "unit" && p.unit ? ` · ${p.unit}` : "";
  return {
    meta: { preset: p.preset, seed: p.seed, title: `${gradeLabel}物理 ${bp.title}${unitLabel}`, total, minutes: bp.minutes, grade: p.grade, units: scopeUnits },
    sections: out,
    report: {
      ok: gaps.length === 0 && total === bp.total, byType, byDomain, byLevel,
      avgDifficulty: chosen.length ? +(chosen.reduce((a, c) => a + c.difficulty, 0) / chosen.length).toFixed(2) : 0,
      duplicates: ids.length - new Set(ids).size, gaps,
      blueprint: `${bp.note}。按分值难度 易(L2):中(L3):难(L4-5) 实际 ${dm.easy ?? 0}:${dm.mid ?? 0}:${dm.hard ?? 0}（目标 6:3:1）；实际总分 ${total}/${bp.total}`,
    },
  };
}
