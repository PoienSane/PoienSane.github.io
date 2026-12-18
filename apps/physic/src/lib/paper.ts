/**
 * 静态题库组卷：12 单选、2 单问作图、3 填空大题、2 多问计算、2 高难度多空实验。
 * 每条大题保持完整，不拼接无关材料。选择规则和难度均为启发式，不能替代人工审题。
 * 题型或范围不足时显示缺口；不把缺题分数分摊到其他部分。固定种子可复现。
 */
import { loadBank, hydrateQuestions } from "./data";
import { experimentSignals, endingBlankSignals } from "./challenge";
import { GRADES, unitsOfGrade } from "./units";
import type { Q, PaperResult, PaperSection, PaperGroup, PaperItem } from "./types";

interface Row {
  q: Q;
  id: string;
  type: string;
  domain: string;
  difficulty: number;
  unit_name: string | null;
  grade: string;
  simhash: string | null;
  topics: string[];
  blanks: number;
  challenge: number;
  ending: number;
}

let pool: Row[] | null = null;
const contentDefects = new Set(["needs_review_image", "needs_review_physics", "needs_review_choice_structure", "needs_review_choice_answer", "needs_review_choice_transcription_stale", "needs_review_blank_count", "needs_review_missing_value", "needs_review_power_notation", "needs_review_formula_fallback", "needs_review_formula_invalid", "needs_review_formula_review_stale", "needs_review_formula_unbalanced", "needs_review_unsupported_markup", "needs_review_answer_leak", "needs_review_answer_leak_separated", "needs_review_type"]);

async function getPool(): Promise<Row[]> {
  if (!pool) {
    const all = await loadBank();
    pool = all.map((q) => ({
      q,
      id: q.id,
      type: q.type,
      domain: q.domain,
      difficulty: q.difficulty,
      unit_name: q.unit_name,
      grade: q.grade,
      simhash: q.simhash,
      topics: q.tags.topic_tags,
      blanks: (q.stem.replace(/<[^>]*>/g, "").match(/_{2,}|＿{2,}/g) ?? []).length,
      challenge: q.type === "实验探究" ? experimentSignals(q).length : 0,
      ending: q.type === "实验探究" ? endingBlankSignals(q).filter(b => b.signals.length > 0).length : 0,
    }));
  }
  return pool;
}

export function invalidatePool() {
  pool = null;
}

export function mulberry32(a: number) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export { GRADES, unitsOfGrade };

/* ---------------- 蓝图 ---------------- */

type Kind = "single" | "blankGroup" | "item";

interface SectionSpec {
  title: string;
  kind: Kind;
  types: string[];
  /** 大题数：single/item 为题目数，blankGroup 为大题数 */
  count: number;
  /** 本节总分 */
  total: number;
  /** blankGroup：每道大题目标空数 / 最少空数 */
  blanksPer?: number;
  blanksMin?: number;
  long?: boolean;
  variant?: "fillExperiment" | "hardExperiment";
}

interface BP {
  title: string;
  minutes: number;
  total: number;
  note: string;
  sections: SectionSpec[];
  domainShare?: Record<string, number>;
}

const S = (title: string, kind: Kind, types: string[], count: number, total: number, extra: Partial<SectionSpec> = {}): SectionSpec => ({
  title,
  kind,
  types,
  count,
  total,
  ...extra,
});

// 每道填空/实验大题均来自一条完整原题，不把互不相关的题拼成伪大题。
const sections = (unit = false): SectionSpec[] => [
  S("一、单项选择题", "single", ["单选"], 12, unit ? 12 : 36),
  S("二、作图题", "single", ["作图"], 2, 4),
  S("三、实验填空题", "item", ["实验探究"], 3, unit ? 6 : 12, { variant: "fillExperiment" }),
  S("四、计算题", "item", ["计算"], 2, unit ? 12 : 20, { long: true }),
  S("五、综合实验题", "item", ["实验探究"], 2, unit ? 16 : 28, { long: true, variant: "hardExperiment" }),
];
const NOTE = "名校风格练习蓝图：12 道单选（基础/中档/较难约 1:2:1）、2 道单问作图、3 道实验填空大题（每题至少 5 空）、2 道多问计算、2 道高难度多空综合实验（优先 L5 压轴，按题干任务信号排序；难度为规则估计，仍需人工复核）；不是某校原卷";
export const PRESETS: Record<string, BP> = {
  unit: { title: "单元测试", minutes: 60, total: 50, note: NOTE, sections: sections(true) },
  mid: { title: "期中考试", minutes: 90, total: 100, note: NOTE, sections: sections() },
  final: { title: "期末考试", minutes: 90, total: 100, note: NOTE, sections: sections() },
  zhongkao: { title: "中考模拟", minutes: 90, total: 100, note: NOTE, sections: sections(),
    domainShare: { 力: 0.36, 电: 0.32, 热: 0.12, 光: 0.09, 声: 0.04, 电磁: 0.07 } },
};

// 名校月考/中考模拟的难度重心偏中上：基础题少、中档为主、压轴占比更高。
const DIFF_TARGET: Record<string, number> = { easy: 0.25, mid: 0.45, hard: 0.3 };
const clsOf = (d: number) => (d <= 2 ? "easy" : d === 3 ? "mid" : "hard");

const POPCOUNT8 = Array.from({ length: 256 }, (_, n) => {
  let x = n, count = 0
  while (x) { count += x & 1; x >>>= 1 }
  return count
})
function hamming(a: string | null, b: string | null) {
  if (!a || !b || !/^[0-9a-f]{16}$/i.test(a) || !/^[0-9a-f]{16}$/i.test(b)) return 99;
  let h = 0;
  for (let i = 0; i < 16; i += 2) {
    const x = parseInt(a.slice(i, i + 2), 16) ^ parseInt(b.slice(i, i + 2), 16)
    h += POPCOUNT8[x]
  }
  return h;
}

function weightedPick<T>(list: T[], weight: (t: T) => number, rnd: () => number): T | null {
  if (!list.length) return null;
  const w = list.map((x) => Math.max(0.0001, weight(x)));
  const sum = w.reduce((a, b) => a + b, 0);
  let r = rnd() * sum;
  for (let i = 0; i < list.length; i++) {
    r -= w[i];
    if (r <= 0) return list[i];
  }
  return list[list.length - 1];
}

/** 把 total 按权重切成整数，和恰好等于 total；total ≥ 项数时每项至少 1 分 */
function distribute(total: number, weights: number[]): number[] {
  const n = weights.length;
  if (!n) return [];
  const t = Math.max(n, Math.round(total));
  const sum = weights.reduce((a, b) => a + b, 0) || n;
  const raw = weights.map((w) => (t * w) / sum);
  const out = raw.map((x) => Math.max(0, Math.floor(x)));
  let left = t - out.reduce((a, b) => a + b, 0);
  const order = raw.map((x, i) => ({ i, f: x - Math.floor(x) })).sort((a, b) => b.f - a.f);
  let k = 0;
  while (left > 0) {
    out[order[k % n].i] += 1;
    left -= 1;
    k += 1;
  }
  // 保底 1 分
  for (let i = 0; i < n; i++) {
    if (out[i] >= 1) continue;
    let maxI = 0;
    for (let j = 1; j < n; j++) if (out[j] > out[maxI]) maxI = j;
    if (out[maxI] <= 1) break;
    out[maxI] -= 1;
    out[i] += 1;
  }
  return out;
}

/* ---------------- 组卷 ---------------- */

export async function buildPaper(p: { preset: string; grade: string; unit?: string; seed: number; allowExpansion?: boolean }): Promise<PaperResult> {
  const preset = Object.hasOwn(PRESETS, p.preset) ? p.preset : "zhongkao";
  const bp = PRESETS[preset];
  const rows = await getPool();
  const rnd = mulberry32(p.seed >>> 0);

  // 范围
  let scope: Row[];
  let scopeUnits: string[] = [];
  if (preset === "zhongkao") {
    scope = rows;
  } else {
    const gu = unitsOfGrade(p.grade).map((u) => u.name);
    scopeUnits = preset === "unit" && p.unit ? [p.unit] : preset === "mid" ? gu.slice(0, Math.ceil(gu.length / 2)) : gu;
    scope = rows.filter((r) => r.grade === p.grade && r.unit_name && scopeUnits.includes(r.unit_name));
  }

  const scopeSet = new Set(scope);
  const used = new Set<string>();
  const chosen: Row[] = [];
  const unitHits = new Map<string, number>();
  const topicHits = new Map<string, number>();
  const domainHits = new Map<string, number>();
  const diffCount: Record<string, number> = { easy: 0, mid: 0, hard: 0 };
  const gaps: string[] = [];
  let dupSkipped = 0;

  const unitTotal = new Set(scope.map((r) => r.unit_name).filter(Boolean)).size;
  const topicTotal = new Set(scope.flatMap((r) => r.topics)).size;
  const dShare = bp.domainShare;

  const blocked = (r: Row) => used.has(r.id) || chosen.some((c) => hamming(c.simhash, r.simhash) <= 3);

  // 候选：优先在范围内取；仅经用户允许时才退到同年级、再退到全库；默认保留缺口。
  const SUBJECTIVE = new Set(["实验探究", "计算", "综合分析"]);
  const isObj = (types: string[]) => !types.some((t) => SUBJECTIVE.has(t));

  const candCache = new Map<string, Row[]>();
  function eligible(r: Row, spec: SectionSpec): boolean {
    if (!spec.types.includes(r.type)) return false;
    // A known content defect cannot become a usable paper question merely by
    // receiving a lower weight; report a shortage instead of leaking or guessing.
    if (r.q.quality_flags.some(f => contentDefects.has(f))) return false;
    // Legacy banks may contain missing-image placeholders without quality flags.
    // Exclude them in all printed fields, including answer and analysis.
    if ([r.q.stem, r.q.answer, r.q.analysis, ...r.q.options.map(o => o.html)].some(h => /class\s*=\s*["'][^"']*\bimg-ph\b/i.test(h) || /题图(?:暂未导入|待核对)/.test(h))) return false;
    const text = r.q.stem.replace(/<[^>]*>/g, "");
    if (r.type === "单选") return r.q.options.length === 4 && /^[A-D]$/.test(r.q.choice_key ?? "") && !r.q.options.some(o => /[（(][2-9][）)]/.test(o.html));
    if (r.type === "作图") return r.q.subs <= 1 && text.length < 300 && /画|作图|连接/.test(text) && !/[①②③④⑤⑴⑵⑶]|[（(][1-9][）)]/.test(text) && !/解释|计算|求出|实验步骤|实验现象|写出|证明/.test(text);
    if (r.type === "填空") return r.blanks >= 2 && r.q.options.length === 0;
    const numbered = new Set(Array.from(text.matchAll(/[（(]([1-9])[）)]|([⑴⑵⑶⑷⑸])|([①②③④⑤])/g), m => m[1] || m[2] || m[3]));
    if (r.type === "计算") return r.q.subs >= 2 && numbered.size >= 2 && r.q.options.length === 0;
    if (spec.variant === "fillExperiment") return r.type === "实验探究" && r.difficulty < 5 && r.q.subs >= 2 && numbered.size >= 2 && r.blanks >= 5 && r.q.options.length === 0;
    if (spec.variant === "hardExperiment") return r.type === "实验探究" && r.difficulty >= 5 && r.q.subs >= 3 && numbered.size >= 3 && r.blanks >= 5 && r.challenge >= 2 && r.ending >= 1 && r.q.options.length === 0;
    return true;
  }
  function candsOf(spec: SectionSpec): Row[] {
    const key = spec.variant ?? spec.types.join("|");
    if (!candCache.has(key)) candCache.set(key, rows.filter(r => eligible(r, spec)));
    return candCache.get(key)!;
  }
  // 优先使用指定范围；仅在用户允许时扩大，并逐节报告。
  function candidates(spec: SectionSpec, localGaps: string[], section: string): Row[] {
    const all = candsOf(spec).filter(r => !blocked(r));
    const inScope = all.filter(r => scopeSet.has(r));
    if (inScope.length) return inScope;
    if (!p.allowExpansion) return [];
    const grade = all.filter(r => r.grade === p.grade);
    if (grade.length) {
      if (!localGaps.includes(`${section}：范围内候选不足，已扩大到同年级`)) localGaps.push(`${section}：范围内候选不足，已扩大到同年级`);
      return grade;
    }
    if (all.length && preset !== "zhongkao") {
      if (!localGaps.includes(`${section}：同年级候选不足，已扩大到全题库`)) localGaps.push(`${section}：同年级候选不足，已扩大到全题库`);
    }
    return all;
  }

  /** 难度配额：客观题按已选题量算「应得」比例，欠配的难度整体系数上调 */
  function diffBonus(r: Row) {
    const c = clsOf(r.difficulty);
    const n = diffCount.easy + diffCount.mid + diffCount.hard;
    const deficit = DIFF_TARGET[c] * (n + 1) - diffCount[c];
    return Math.max(0.12, 1 + 2.2 * deficit);
  }

  /** 主观题（实验/计算/综合）难度由题型自然分布决定，只轻推「中」 */
  function subjectiveBonus(r: Row) {
    const c = clsOf(r.difficulty);
    return c === "mid" ? 1.05 : c === "easy" ? 0.95 : 0.9;
  }

  function scoreRow(r: Row, sectionUnitHits: Map<string, number>, objective = true) {
    let s = 1;
    // 单元覆盖：冷门单元加权
    s += 2.4 / (1 + (unitHits.get(r.unit_name ?? "") ?? 0) * 1.6);
    // 专题覆盖：该题所有专题都冷门时收益更大
    if (r.topics.length) {
      const fresh = r.topics.reduce((a, t) => a + 1 / (1 + (topicHits.get(t) ?? 0)), 0) / r.topics.length;
      s += 1.5 * fresh;
    }
    // 难度配额；同条件下更难的题略有加成（压轴位仍然单独要求 L5）。
    s *= objective ? diffBonus(r) : subjectiveBonus(r);
    s *= 1 + 0.16 * Math.max(0, r.difficulty - 3);
    // 板块缺口（仅中考）
    if (dShare && r.domain in dShare) {
      const target = dShare[r.domain] / Object.values(dShare).reduce((a, b) => a + b, 0);
      const cur = (domainHits.get(r.domain) ?? 0) / Math.max(1, chosen.length);
      s += 6 * Math.max(0, target - cur);
    }
    // 同等条件下优先可阅读、低复核风险的题；缺图不会被冒充成完整题。
    if (r.q.quality_flags.some(f => f.startsWith("needs_review"))) s *= 0.6;
    if ([r.q.stem, ...r.q.options.map(o => o.html)].some(h => h.includes("img-ph"))) s *= 0.75;
    // 同一大题内别扎堆同一单元
    s -= 0.9 * (sectionUnitHits.get(r.unit_name ?? "") ?? 0);
    return Math.max(0.05, s);
  }

  function take(r: Row, objective = true) {
    used.add(r.id);
    chosen.push(r);
    unitHits.set(r.unit_name ?? "", (unitHits.get(r.unit_name ?? "") ?? 0) + 1);
    for (const t of r.topics) topicHits.set(t, (topicHits.get(t) ?? 0) + 1);
    domainHits.set(r.domain, (domainHits.get(r.domain) ?? 0) + 1);
    if (objective) diffCount[clsOf(r.difficulty)] += 1;
  }

  interface Built { spec: SectionSpec; rows: Row[]; groups?: Row[][]; gaps: string[] }
  const built: Built[] = [];

  for (const spec of bp.sections) {
    const localGaps: string[] = [];


    if (spec.kind === "blankGroup") {
      const groups: Row[][] = [];
      for (let g = 0; g < spec.count; g++) {
        const targetBlanks = spec.blanksPer ?? 6;
        const minBlanks = spec.blanksMin ?? Math.max(4, targetBlanks - 1);
        const inGroup: Row[] = [];
        const inGroupUnits = new Map<string, number>();
        let blanks = 0;
        let guard = 0;
        while (blanks < targetBlanks && guard++ < 40) {
          const all = candsOf(spec).filter((r) => !blocked(r));
          if (!all.length) break;
          // 只补不超过剩余空数的题，才能把大题空数压到目标值
          const fit = all.filter((r) => r.blanks <= targetBlanks - blanks);
          // 没有刚好合适的题时，只取空数最少的一档，避免把大题撑得太长
          const minB = all.reduce((a, r) => Math.min(a, r.blanks), 99);
          const cands = fit.length ? fit : all.filter((r) => r.blanks === minB);
          const scored = cands
            .map((r) => {
              let w = scoreRow(r, inGroupUnits, isObj(spec.types));
              // 优先与已选小问同单元，形成连贯的填空大题
              if (inGroup.length && r.unit_name === inGroup[0].unit_name) w *= 1.35;
              // 空数过多会撑爆大题
              if (inGroup.length && blanks + r.blanks > targetBlanks + 1) w *= 0.25;
              return { r, w };
            })
            .sort((a, b) => b.w - a.w)
            .slice(0, 8);
          const next = weightedPick(scored, (x) => x.w, rnd);
          if (!next) break;
          inGroup.push(next.r);
          blanks += next.r.blanks;
          inGroupUnits.set(next.r.unit_name ?? "", (inGroupUnits.get(next.r.unit_name ?? "") ?? 0) + 1);
          take(next.r, isObj(spec.types));
          if (blanks >= targetBlanks) break;
          if (blanks >= minBlanks && inGroup.length >= 3 && !fit.length) break;
        }
        if (inGroup.length) groups.push(inGroup);
        else localGaps.push(`填空题第${g + 1}大题：范围内可用题目不足`);
      }
      built.push({ spec, rows: groups.flat(), groups, gaps: localGaps });
      continue;
    }

    const picked: Row[] = [];
    const sectionUnits = new Map<string, number>();
    for (let i = 0; i < spec.count; i++) {
      const cands = candidates(spec, localGaps, spec.title);
      if (!cands.length) {
        localGaps.push(`${spec.title}第${i + 1}题：题库内无可用候选${spec.variant === "hardExperiment" ? "（需规则 L5、至少 5 空、3 小问、2 类实验任务信号和末两空至少 1 个进阶线索）" : ""}`);
        continue;
      }
      const scored = cands
        .map((r) => ({ r, w: scoreRow(r, sectionUnits, isObj(spec.types)) }))
        // 压轴实验优先按最后两空的进阶线索排序，再按整题任务信号排序，再按覆盖度、质量和随机种子择题；不靠篇幅判难。
        .sort((a, b) => (spec.variant === "hardExperiment" ? (b.r.ending - a.r.ending || b.r.challenge - a.r.challenge) : 0) || b.w - a.w || a.r.id.localeCompare(b.r.id))
        .slice(0, 10);
      const next = weightedPick(scored, (x) => x.w, rnd);
      if (!next) continue;
      picked.push(next.r);
      sectionUnits.set(next.r.unit_name ?? "", (sectionUnits.get(next.r.unit_name ?? "") ?? 0) + 1);
      take(next.r, isObj(spec.types));
    }
    built.push({ spec, rows: picked, gaps: localGaps });
  }

  // 统计被近似去重挡掉的候选数量（用于报告）
  dupSkipped = scope.filter((r) => chosen.some((c) => hamming(c.simhash, r.simhash) <= 3) && !used.has(r.id)).length;

  /* ---------------- 编排分值 / 编号 ---------------- */

  const sections: PaperSection[] = [];
  let no = 0;

  // 缺题不把缺失分数悄悄挪给其他题；实际满分随完成度下降。
  const targetOf = new Map<Built, number>();
  for (const b of built) {
    const count = b.spec.kind === "blankGroup" ? (b.groups?.length ?? 0) : b.rows.length;
    targetOf.set(b, Math.round(b.spec.total * count / b.spec.count));
  }

  for (const b of built) {
    if (!b.rows.length) continue;
    const secTotal = targetOf.get(b) ?? b.spec.total;

    if (b.spec.kind === "blankGroup" && b.groups?.length) {
      const blanksAll = b.groups.reduce((a, g) => a + g.reduce((x, r) => x + r.blanks, 0), 0);
      const perBlank = blanksAll ? secTotal / blanksAll : 0;
      const groups: PaperGroup[] = [];
      const groupScores = distribute(secTotal, b.groups.map((g) => g.reduce((a, r) => a + r.blanks, 0)));
      b.groups.forEach((g, gi) => {
        const groupNo = ++no;
        const gBlanks = g.reduce((a, r) => a + r.blanks, 0);
        const groupScore = groupScores[gi];
        const scores = distribute(groupScore, g.map((r) => r.blanks));
        const items: PaperItem[] = g.map((r, i) => ({ q: r.q, score: scores[i], no: groupNo, sub: i + 1, blanks: r.blanks }));
        groups.push({ no: groupNo, items, score: groupScore, blanks: gBlanks });
      });
      sections.push({
        title: b.spec.title,
        type: b.spec.types[0],
        each: Math.round(perBlank * 100) / 100,
        unit: "blank",
        blanks: blanksAll,
        items: groups.flatMap((g) => g.items),
        groups,
      });
      continue;
    }

    const n = b.rows.length;
    const scores = distribute(secTotal, b.rows.map(() => 1));
    const each = Math.min(...scores);
    const items: PaperItem[] = b.rows.map((r, i) => ({ q: r.q, score: scores[i], no: ++no, ...(b.spec.variant ? { blanks: r.blanks } : {}) }));
    sections.push({ title: b.spec.title, type: b.spec.variant === "fillExperiment" ? "实验填空" : b.spec.types[0], each, unit: "item", items,
      ...(b.spec.variant ? { blanks: b.rows.reduce((sum, r) => sum + r.blanks, 0) } : {}) });
  }

  // Only selected questions need the full answer and analysis payload.
  const hydrated = new Map((await hydrateQuestions(chosen.map(r => r.q))).map(q => [q.id, q]));
  for (const section of sections) for (const item of section.items) item.q = hydrated.get(item.q.id) ?? item.q;

  /* ---------------- 报告 ---------------- */

  for (const b of built) gaps.push(...b.gaps);
  const missingFigures = chosen.filter(r => [r.q.stem, ...r.q.options.map(o => o.html)].some(h => h.includes("img-ph"))).length;
  if (missingFigures) gaps.push(`${missingFigures} 题的题干或选项缺图，请补齐并人工检查后再使用试卷`);
  const total = sections.reduce((a, s) => a + s.items.reduce((x, i) => x + i.score, 0), 0);

  const byType: Record<string, number> = {};
  const byDomain: Record<string, number> = {};
  const byLevel: Record<string, number> = {};
  chosen.forEach((c) => {
    byType[c.type] = (byType[c.type] || 0) + 1;
    byDomain[c.domain] = (byDomain[c.domain] || 0) + 1;
    byLevel["L" + c.difficulty] = (byLevel["L" + c.difficulty] || 0) + 1;
  });

  const scoreByCls: Record<string, number> = { easy: 0, mid: 0, hard: 0 };
  sections.forEach((s) =>
    s.items.forEach((it) => {
      scoreByCls[clsOf(it.q.difficulty)] += it.score;
    }),
  );

  const coveredUnits = new Set(chosen.map((c) => c.unit_name).filter(Boolean) as string[]);
  const coveredTopics = new Set(chosen.flatMap((c) => c.topics));
  const scopeUnitsSorted = [...new Set(scope.map((r) => r.unit_name).filter(Boolean) as string[])];
  const missingUnits = scopeUnitsSorted.filter((u) => !coveredUnits.has(u));

  const cntByCls: Record<string, number> = { easy: 0, mid: 0, hard: 0 };
  chosen.forEach((c) => (cntByCls[clsOf(c.difficulty)] += 1));
  const objTotal = diffCount.easy + diffCount.mid + diffCount.hard;
  const pct = (v: number, t: number) => (t ? Math.round((v / t) * 100) : 0);
  const objPct = (i: number) => pct([diffCount.easy, diffCount.mid, diffCount.hard][i], objTotal);
  const cntPct = (i: number) => pct([cntByCls.easy, cntByCls.mid, cntByCls.hard][i], chosen.length);

  const structure = sections
    .map((s) => (s.groups ? `${s.title.replace(/^[一二三四五六七八九十]、/, "")}${s.groups.length}大题/${s.blanks}空` : `${s.title.replace(/^[一二三四五六七八九十]、/, "")}${s.items.length}题${s.blanks ? `/${s.blanks}空` : ""}`))
    .join(" · ");

  const gradeLabel = preset === "zhongkao" ? "九年级" : p.grade;
  const unitLabel = preset === "unit" && p.unit ? ` · ${p.unit}` : "";

  return {
    meta: {
      preset,
      seed: p.seed >>> 0,
      title: `${gradeLabel}物理 ${bp.title}${unitLabel}`,
      total,
      minutes: bp.minutes,
      grade: p.grade,
      units: scopeUnits,
    },
    sections,
    report: {
      ok: gaps.length === 0 && total === bp.total,
      byType,
      byDomain,
      byLevel,
      avgDifficulty: chosen.length ? +(chosen.reduce((a, c) => a + c.difficulty, 0) / chosen.length).toFixed(2) : 0,
      duplicates: dupSkipped,
      gaps,
      blueprint: `${bp.note}。选择/作图按题量难度 易:中:难 = ${objPct(0)}:${objPct(1)}:${objPct(2)}（目标 60:30:10）；全卷按题量 ${cntPct(0)}:${cntPct(1)}:${cntPct(2)}，按分值 ${scoreByCls.easy}:${scoreByCls.mid}:${scoreByCls.hard}；总分 ${total}/${bp.total}`,
      structure,
      coverage: {
        units: coveredUnits.size,
        unitTotal,
        topics: coveredTopics.size,
        topicTotal,
        missing: missingUnits.slice(0, 6),
      },
    },
  };
}
