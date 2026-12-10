/**
 * 组卷引擎（纯前端，运行在内存题库上）
 *
 * 结构参照深圳初中物理（含深中/深实验一类学校）常见卷面：
 *   一、单项选择题      13×3  = 39
 *   二、填空题          2 道大题，每道 6 空（每空 1 分）
 *   三、作图题          2×2   = 4
 *   四、实验探究题      3 道大题（每道自带若干小问）
 *   五、计算题          2×6~8
 *   六、综合能力题      1 道大题
 *
 * 说明：来源数据没有「某校原卷」的元信息，这里的蓝图是公开卷面结构的归纳，
 * 用来约束题量、题型、分值、难度分布与知识点覆盖，不声称复刻任何一所学校的具体原卷。
 *
 * 选题策略（按优先级加权，seed 可复现）：
 *   1) 知识点覆盖缺口：单元/专题被用次数越少权重越高
 *   2) 难度缺口：按 易:L2 中:L3 难:L4-5 ≈ 6:3:1（按分值）动态补偿
 *   3) 板块缺口：中考模拟按 力/电/热/光/声/电磁 比例补偿
 *   4) 近似去重：simhash 汉明距离 ≤3 视为重复，直接跳过
 *   5) 同节内避免同一单元扎堆
 */
import { loadBank } from "./data";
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
}

let pool: Row[] | null = null;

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
      blanks: Math.max(1, q.blank_answers.length),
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

const MID_SECTIONS: SectionSpec[] = [
  S("一、单项选择题", "single", ["单选"], 13, 39),
  S("二、填空题", "blankGroup", ["填空"], 2, 12, { blanksPer: 6, blanksMin: 5 }),
  S("三、作图题", "single", ["作图"], 2, 4),
  S("四、实验探究题", "item", ["实验探究"], 3, 18, { long: true }),
  S("五、计算题", "item", ["计算"], 2, 15, { long: true }),
  S("六、综合能力题", "item", ["综合分析"], 1, 12, { long: true }),
];

export const PRESETS: Record<string, BP> = {
  unit: {
    title: "单元测试",
    minutes: 40,
    total: 50,
    note: "单元测蓝图：选择 10 题，填空 1 道大题（6 空），作图 1 题，实验 1 题，计算 1 题",
    sections: [
      S("一、单项选择题", "single", ["单选"], 10, 20),
      S("二、填空题", "blankGroup", ["填空"], 1, 8, { blanksPer: 6, blanksMin: 5 }),
      S("三、作图题", "single", ["作图"], 1, 2),
      S("四、实验探究题", "item", ["实验探究"], 1, 10, { long: true }),
      S("五、计算题", "item", ["计算"], 1, 10, { long: true }),
    ],
  },
  mid: {
    title: "期中考试",
    minutes: 90,
    total: 100,
    note: "期中蓝图（深中/深圳初中常见结构）：选择 13×3，填空 2 大题共 12 空，作图 2，实验 3，计算 2，综合 1",
    sections: MID_SECTIONS,
  },
  final: {
    title: "期末考试",
    minutes: 90,
    total: 100,
    note: "期末蓝图（深中/深圳初中常见结构）：选择 13×3，填空 2 大题共 12 空，作图 2，实验 3，计算 2，综合 1",
    sections: MID_SECTIONS,
  },
  zhongkao: {
    title: "中考模拟",
    minutes: 90,
    total: 100,
    note: "中考模拟蓝图：选择 12，填空 2 大题共 14 空，作图 2，实验 3，计算 2，综合 1；板块按 力/电/热/光/声/电磁 配比",
    domainShare: { 力: 0.36, 电: 0.32, 热: 0.12, 光: 0.09, 声: 0.04, 电磁: 0.07 },
    sections: [
      S("一、单项选择题", "single", ["单选"], 12, 36),
      S("二、填空题", "blankGroup", ["填空"], 2, 14, { blanksPer: 7, blanksMin: 5 }),
      S("三、作图题", "single", ["作图"], 2, 4),
      S("四、实验探究题", "item", ["实验探究"], 3, 20, { long: true }),
      S("五、计算题", "item", ["计算"], 2, 16, { long: true }),
      S("六、综合能力题", "item", ["综合分析"], 1, 10, { long: true }),
    ],
  },
};

const DIFF_TARGET: Record<string, number> = { easy: 0.6, mid: 0.3, hard: 0.1 };
const clsOf = (d: number) => (d <= 2 ? "easy" : d === 3 ? "mid" : "hard");

function hamming(a: string | null, b: string | null) {
  if (!a || !b) return 99;
  let h = 0;
  for (let i = 0; i < 16; i += 8) {
    let x = (parseInt(a.slice(i, i + 8), 16) ^ parseInt(b.slice(i, i + 8), 16)) >>> 0;
    while (x) {
      h += x & 1;
      x >>>= 1;
    }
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

export async function buildPaper(p: { preset: string; grade: string; unit?: string; seed: number }): Promise<PaperResult> {
  const bp = PRESETS[p.preset] ?? PRESETS.zhongkao;
  const rows = await getPool();
  const rnd = mulberry32(p.seed >>> 0);

  // 范围
  let scope: Row[];
  let scopeUnits: string[] = [];
  if (p.preset === "zhongkao") {
    scope = rows;
  } else {
    const gu = unitsOfGrade(p.grade).map((u) => u.name);
    scopeUnits = p.preset === "unit" && p.unit ? [p.unit] : p.preset === "mid" ? gu.slice(0, Math.ceil(gu.length / 2)) : gu;
    scope = rows.filter((r) => r.unit_name && scopeUnits.includes(r.unit_name));
    if (!scope.length) scope = rows.filter((r) => r.grade === p.grade);
  }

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

  // 候选：优先在范围内取；某题型在范围内没有题时，退到同年级、再退到全库，
  // 避免「单元卷缺作图题」这类整节缺失（会直接导致总分不足）。
  const SUBJECTIVE = new Set(["实验探究", "计算", "综合分析"]);
  const isObj = (types: string[]) => !types.some((t) => SUBJECTIVE.has(t));

  const candCache = new Map<string, Row[]>();
  function candsOf(types: string[]): Row[] {
    const key = types.join("|");
    const hit = candCache.get(key);
    if (hit) return hit;
    // 选择题要求完整的四个选项与可判定答案；解析疑似吞入小问时宁缺毋滥。
    const eligible = (r: Row) => types.includes(r.type) && (r.type !== "单选" || (
      r.q.options.length === 4 && /^[A-D]$/.test(r.q.choice_key ?? "") &&
      !r.q.options.some(o => /[（(][2-9][）)]/.test(o.html))
    ));
    let list = scope.filter(eligible);
    if (!list.length && p.preset !== "zhongkao") {
      list = rows.filter((r) => eligible(r) && r.grade === p.grade);
    }
    if (!list.length) list = rows.filter(eligible);
    candCache.set(key, list);
    return list;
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
    // 难度配额
    s *= objective ? diffBonus(r) : subjectiveBonus(r);
    // 板块缺口（仅中考）
    if (dShare && r.domain in dShare) {
      const target = dShare[r.domain] / Object.values(dShare).reduce((a, b) => a + b, 0);
      const cur = (domainHits.get(r.domain) ?? 0) / Math.max(1, chosen.length);
      s += 6 * Math.max(0, target - cur);
    }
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

    const inScopeTypes = scope.filter((r) => spec.types.includes(r.type)).length;
    if (!inScopeTypes && candsOf(spec.types).length) {
      localGaps.push(`${spec.title}：本范围内无此题型，已从同年级其他单元调取`);
    }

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
          const all = candsOf(spec.types).filter((r) => !blocked(r));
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
      const cands = candsOf(spec.types).filter((r) => !blocked(r));
      if (!cands.length) {
        localGaps.push(`${spec.title}第${i + 1}题：题库内无可用候选`);
        continue;
      }
      const scored = cands
        .map((r) => ({ r, w: scoreRow(r, sectionUnits, isObj(spec.types)) }))
        .sort((a, b) => b.w - a.w)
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

  const present = built.filter((b) => b.rows.length);
  const specSum = present.reduce((a, b) => a + b.spec.total, 0) || 1;
  const targetOf = new Map<Built, number>();
  {
    let acc = 0;
    present.forEach((b, i) => {
      const t = i === present.length - 1 ? Math.max(1, bp.total - acc) : Math.max(1, Math.round((b.spec.total / specSum) * bp.total));
      acc += t;
      targetOf.set(b, t);
    });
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
    const items: PaperItem[] = b.rows.map((r, i) => ({ q: r.q, score: scores[i], no: ++no }));
    sections.push({ title: b.spec.title, type: b.spec.types[0], each, unit: "item", items });
  }

  /* ---------------- 报告 ---------------- */

  for (const b of built) gaps.push(...b.gaps);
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
    .map((s) => (s.groups ? `${s.title.replace(/^[一二三四五六七八九十]、/, "")}${s.groups.length}大题/${s.blanks}空` : `${s.title.replace(/^[一二三四五六七八九十]、/, "")}${s.items.length}题`))
    .join(" · ");

  const gradeLabel = p.preset === "zhongkao" ? "九年级" : p.grade;
  const unitLabel = p.preset === "unit" && p.unit ? ` · ${p.unit}` : "";

  return {
    meta: {
      preset: p.preset,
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
      blueprint: `${bp.note}。客观题（选择/填空/作图）按题量难度 易:中:难 = ${objPct(0)}:${objPct(1)}:${objPct(2)}（目标 60:30:10）；全卷按题量 ${cntPct(0)}:${cntPct(1)}:${cntPct(2)}，按分值 ${scoreByCls.easy}:${scoreByCls.mid}:${scoreByCls.hard}；总分 ${total}/${bp.total}`,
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
