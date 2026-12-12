/**
 * 静态数据层：替代原来的 PostgreSQL + API 路由。
 * 首次调用时拉取 `${BASE_PATH}/data/questions.json`，之后在内存中完成筛选、排序、分页与聚合。
 */
import type { Q } from "./types";
import { BASE_PATH } from "./base";

let bank: Q[] | null = null;
let pending: Promise<Q[]> | null = null;

export function loadBank(): Promise<Q[]> {
  if (bank) return Promise.resolve(bank);
  if (!pending) {
    pending = fetch(`${BASE_PATH}/data/questions.json`)
      .then((r) => {
        if (!r.ok) throw new Error(`题库加载失败（HTTP ${r.status}）`);
        return r.json() as Promise<Q[]>;
      })
      .then((arr) => {
        bank = arr;
        return arr;
      })
      .catch((e: unknown) => {
        pending = null;
        throw e;
      });
  }
  return pending;
}

/** 已加载时同步返回题库（供本地筛选），未加载完返回空数组。 */
export function bankSync(): Q[] {
  return bank ?? [];
}

export async function readStats(): Promise<Record<string, unknown> | null> {
  try {
    const r = await fetch(`${BASE_PATH}/data/stats.json`);
    if (!r.ok) return null;
    return (await r.json()) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export interface Filter {
  grade?: string[]; type?: string[]; level?: string[]; domain?: string[]; unit?: string[]; topic?: string[]; method?: string[]; scene?: string[];
  year?: string[]; region?: string[]; examType?: string[]; img?: string; q?: string; ids?: string[]; excludeIds?: string[]; hasSource?: string;
}
const L = (s?: string | null) => (s ? s.split(",").filter(Boolean) : undefined);

export function parseFilter(sp: URLSearchParams): Filter {
  return {
    grade: L(sp.get("grade")), type: L(sp.get("type")), level: L(sp.get("level")), domain: L(sp.get("domain")), unit: L(sp.get("unit")),
    topic: L(sp.get("topic")), method: L(sp.get("method")), scene: L(sp.get("scene")), year: L(sp.get("year")), region: L(sp.get("region")),
    examType: L(sp.get("examType")), img: sp.get("img") ?? undefined, q: sp.get("q")?.trim() || undefined, ids: L(sp.get("ids")),
    excludeIds: L(sp.get("excludeIds")), hasSource: sp.get("hasSource") ?? undefined,
  };
}

// 本地检索：Unicode 归一化、忽略标点/空白；多词同时命中，题号与完整短语优先。
const normalizeSearch = (s: string) => s.normalize("NFKC").toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, "");
const searchCache = new WeakMap<Q, string>();
function searchText(q: Q): string {
  let text = searchCache.get(q);
  if (text === undefined) {
    text = normalizeSearch([q.id, q.search, q.stem.replace(/<[^>]*>/g, " "), q.unit_name ?? "", q.grade, q.type, q.source.site, q.source.exam_name ?? "", q.source.region ?? "", String(q.source.year ?? ""), q.source.exam_type ?? "", q.tags.topic_tags.join(" "), q.tags.method_tags.join(" "), q.tags.scene_tags.join(" ")].join(" "));
    searchCache.set(q, text);
  }
  return text;
}
const SYNONYMS = [["电压表", "伏特表"], ["电流表", "安培表"], ["小灯泡", "灯泡"], ["滑动变阻器", "滑动电阻器"]];
function searchScore(query: string, q: Q): number {
  const words = query.trim().split(/\s+/).map(normalizeSearch).filter(Boolean).slice(0, 8);
  if (!words.length) return 1;
  const text = searchText(q);
  if (!words.every(w => text.includes(w) || (SYNONYMS.find(group => group.includes(w)) ?? []).some(alias => text.includes(alias)))) return 0;
  const phrase = normalizeSearch(query);
  return 1 + (text.includes(phrase) ? 10 : 0) + (normalizeSearch(q.id).includes(phrase) ? 50 : 0)
    + words.filter(w => normalizeSearch(q.tags.topic_tags.join(" ") + (q.unit_name ?? "")).includes(w)).length * 3;
}

function matches(f: Filter, q: Q): boolean {
  if (f.grade && !f.grade.includes(q.grade)) return false;
  if (f.type && !f.type.includes(q.type)) return false;
  if (f.level && !f.level.includes(String(q.difficulty))) return false;
  if (f.domain && !f.domain.includes(q.domain)) return false;
  if (f.unit && !(q.unit_name && f.unit.includes(q.unit_name))) return false;
  if (f.topic && !q.tags.topic_tags.some((t) => f.topic!.includes(t))) return false;
  if (f.method && !q.tags.method_tags.some((t) => f.method!.includes(t))) return false;
  if (f.scene && !q.tags.scene_tags.some((t) => f.scene!.includes(t))) return false;
  if (f.year && !(q.source.year !== null && f.year.includes(String(q.source.year)))) return false;
  if (f.region && !(q.source.region && f.region.includes(q.source.region))) return false;
  if (f.examType && !(q.source.exam_type && f.examType.includes(q.source.exam_type))) return false;
  if (f.img === "1" && !q.has_img) return false;
  if (f.img === "0" && q.has_img) return false;
  if (f.hasSource === "1" && q.source.year === null) return false;
  if (f.ids) {
    if (!f.ids.includes(q.id)) return false;
  }
  if (f.excludeIds?.includes(q.id)) return false;
  return true;
}

/** 确定性哈希：代替服务端的 md5(seed || id) 排序，保证同一 seed 结果可复现。 */
function hash32(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export async function listQuestions(
  f: Filter,
  opts: { limit: number; offset: number; seed?: string; stripAnswers?: boolean },
) {
  const all = await loadBank();
  // 把题目 ID 集合预处理，避免大量收藏或错题导致逐题线性查找。
  const included = f.ids && new Set(f.ids), excluded = f.excludeIds && new Set(f.excludeIds);
  const rest = { ...f, ids: undefined, excludeIds: undefined };
  const filtered = all.filter(q => (!included || included.has(q.id)) && (!excluded || !excluded.has(q.id)) && matches(rest, q));
  let searchMode: "exact" | "approximate" = "exact";
  let scored = filtered.map(q => ({ q, score: f.q ? searchScore(f.q, q) : 1 }));
  if (f.q) {
    let matched = scored.filter(x => x.score > 0);
    // 整句无结果时才尝试连续中文双字片段；不混入精确结果，明确标注近似。
    const query = normalizeSearch(f.q);
    if (!matched.length && !/\s/.test(f.q) && /^[\u4e00-\u9fff]{4,32}$/.test(query)) {
      const grams = [...new Set(Array.from({ length: query.length - 1 }, (_, i) => query.slice(i, i + 2)))];
      matched = filtered.map(q => ({ q, score: grams.reduce((n, g) => n + (searchText(q).includes(g) ? 1 : 0), 0) }))
        .filter(x => x.score >= Math.max(2, Math.ceil(grams.length * 0.75)));
      if (matched.length) searchMode = "approximate";
    }
    scored = matched;
  }
  const ordered = opts.seed
    ? scored.map(x => ({ ...x, h: hash32(opts.seed + x.q.id) }))
        .sort((a, b) => a.h - b.h || a.q.id.localeCompare(b.q.id))
    : scored.sort((a, b) => b.score - a.score || a.q.id.localeCompare(b.q.id));
  const items = ordered.slice(opts.offset, opts.offset + opts.limit).map(x => x.q);
  return { total: scored.length, items: opts.stripAnswers ? items.map(stripAns) : items, searchMode };
}

export function stripAns(q: Q): Q {
  return { ...q, answer: "", analysis: "", ans_text: "", choice_key: null, blank_answers: [], crawler_leaked_tail: null };
}

export interface KV { k: string | number; n: number }

function tally(get: (q: Q) => string | number | null | undefined): KV[] {
  const m = new Map<string | number, number>();
  for (const q of bank ?? []) {
    const v = get(q);
    if (v === null || v === undefined || v === "") continue;
    m.set(v, (m.get(v) ?? 0) + 1);
  }
  return [...m.entries()]
    .map(([k, n]) => ({ k, n }))
    .sort((a, b) => b.n - a.n || String(a.k).localeCompare(String(b.k)));
}

function tallyTags(get: (q: Q) => string[]): KV[] {
  const m = new Map<string, number>();
  for (const q of bank ?? []) {
    for (const t of get(q)) if (t) m.set(t, (m.get(t) ?? 0) + 1);
  }
  return [...m.entries()].map(([k, n]) => ({ k, n })).sort((a, b) => b.n - a.n || a.k.localeCompare(b.k));
}

export async function facets() {
  const all = await loadBank();
  return {
    total: all.length,
    withImg: all.filter((q) => q.has_img).length,
    withSourceTag: all.filter((q) => q.source.year !== null).length,
    grade: tally((q) => q.grade),
    type: tally((q) => q.type),
    level: tally((q) => q.difficulty),
    domain: tally((q) => q.domain),
    unit: tally((q) => q.unit_name),
    year: tally((q) => q.source.year ?? null),
    region: tally((q) => q.source.region),
    examType: tally((q) => q.source.exam_type),
    topic: tallyTags((q) => q.tags.topic_tags),
    method: tallyTags((q) => q.tags.method_tags),
    scene: tallyTags((q) => q.tags.scene_tags),
    unitTags: tallyTags((q) => q.tags.unit_tags),
  };
}
