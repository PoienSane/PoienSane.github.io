import type { Scheme } from "./engine.ts";

export type Move = "free" | "none" | "nmpz" | "rotate" | "zoom" | "steps" | "forward";
export type View = "full" | "peep" | "reveal" | "flash" | "blur";
export type Selection = "random" | "pilot" | "review" | "weak";
export type Rules = {
  scope: string;
  move: Move;
  view: View;
  time: number;
  decay: boolean;
  labels: number;
  scheme: Scheme;
  selection: Selection;
  rounds: number;
  survival: boolean;
  circle: boolean;
  hints: boolean;
};

export const DEFAULT_RULES: Rules = { scope: "world", move: "free", view: "full", time: 0, decay: false, labels: 3, scheme: "composite", selection: "random", rounds: 5, survival: false, circle: false, hints: true };

export const MOVES: Record<Move, string> = { free: "可移动", none: "不可移动", nmpz: "NMPZ", rotate: "仅可转向", zoom: "仅可缩放", steps: "限 3 步", forward: "单向前进" };
export const VIEWS: Record<View, string> = { full: "完整全景", peep: "窥孔 90°", reveal: "分块渐显", flash: "闪现 5 秒", blur: "低清渐清" };
export const SELECTIONS: Record<Selection, string> = { random: "随机", pilot: "自适应 Seek-Pilot", review: "遗忘复习", weak: "弱项突击" };
export const LABELS = ["L0 纯地物", "L1 国界", "L2 省界", "L3 国名省名", "L4 城市水系", "L5 道路编号", "L6 多数地名", "L7 全部细节"];
export const CONTINENTS: Record<string, string> = { Europe: "欧洲", Asia: "亚洲", "North America": "北美洲", "South America": "南美洲", Africa: "非洲", Oceania: "大洋洲" };

export type Mode = { id: string; name: string; series: string; blurb: string; rules: Partial<Rules> };

const m = (id: string, series: string, name: string, blurb: string, rules: Partial<Rules> = {}): Mode => ({ id, series, name, blurb, rules });

export const MODES: Mode[] = [
  m("classic", "探索", "世界漫游", "五轮自由观察，沿街移动并综合判断空间、层级和环境。", { rounds: 5 }),
  m("china", "精研", "中国精研", "聚焦中国省级地区，减少移动并延长观察时间，适合细化行政归属。", { scope: "cn", move: "none", time: 90, labels: 5, scheme: "strict", rounds: 5 }),
  m("blitz", "速度", "极速定位", "十秒一题、十轮连续作答；关闭提示，训练第一直觉与抗压能力。", { move: "none", time: 10, rounds: 10, scheme: "classic", hints: false }),
  m("circle", "精度", "置信圈", "显式声明置信半径，校准分奖励对不确定性的诚实估计。", { move: "none", time: 60, scheme: "confidence", circle: true, rounds: 5 }),
  m("pilot", "学习", "Seek-Pilot", "根据能力、遗忘曲线和薄弱区域自适应选题，长期训练更稳定。", { selection: "pilot", scheme: "study", rounds: 8 }),
  m("survival", "生存", "生存缩圈", "落点必须留在不断收缩的半径内，三条命；每一轮都必须精准。", { move: "none", survival: true, rounds: 15, scheme: "strict", hints: false }),
];

export type Stage = { id: string; chapter: string; name: string; rules: Partial<Rules>; stars: [number, number, number] };
const chapter = (name: string, key: string, scope: string): Stage[] => [
  { id: `${key}-1`, chapter: name, name: "初识", rules: { scope, move: "free", labels: 5 }, stars: [6000, 12000, 18000] },
  { id: `${key}-2`, chapter: name, name: "定点", rules: { scope, move: "none", labels: 3, time: 120 }, stars: [8000, 13000, 19000] },
  { id: `${key}-3`, chapter: name, name: "试炼", rules: { scope, move: "nmpz", labels: 1, time: 60 }, stars: [8000, 14000, 20000] },
];
export const CAMPAIGN: Stage[] = [
  ...chapter("地中海一周", "med", "cont:Europe"),
  ...chapter("丝路与东方", "silk", "cont:Asia"),
  ...chapter("神州行", "cn", "cn"),
  ...chapter("横穿美洲", "am", "cont:North America"),
  ...chapter("安第斯与潘帕斯", "and", "cont:South America"),
  ...chapter("非洲大陆", "af", "cont:Africa"),
  ...chapter("南半球远征", "oc", "cont:Oceania"),
  ...chapter("环游世界", "world", "world"),
];
export const starsFor = (s: Stage, total: number) => s.stars.filter((t) => total >= t).length;

const oneOf = <T,>(v: unknown, list: T[], d: T): T => (list.includes(v as T) ? (v as T) : d);
export function sanitizeRules(input: Partial<Rules> = {}): Rules {
  const r = { ...DEFAULT_RULES, ...input };
  const number = (value: unknown, fallback: number) => {
    const n = typeof value === "number" ? value : Number(value);
    return Number.isFinite(n) ? n : fallback;
  };
  const scope = typeof r.scope === "string" && /^(world|cn|overseas|cont:[A-Za-z ]{4,20}|cc:[A-Z]{2}|cnp:[\u4e00-\u9fa5]{2,8})$/.test(r.scope) ? r.scope : "world";
  const scheme = oneOf(r.scheme, ["classic", "composite", "strict", "study", "confidence", "region"] as Scheme[], "composite");
  return {
    scope,
    move: oneOf(r.move, Object.keys(MOVES) as Move[], "free"),
    view: oneOf(r.view, Object.keys(VIEWS) as View[], "full"),
    time: Math.max(0, Math.min(600, Math.round(number(r.time, 0)))),
    decay: r.decay === true,
    labels: Math.max(0, Math.min(7, Math.round(number(r.labels, 3)))),
    scheme,
    selection: oneOf(r.selection, Object.keys(SELECTIONS) as Selection[], "random"),
    rounds: Math.max(1, Math.min(50, Math.round(number(r.rounds, 5)))),
    survival: r.survival === true,
    circle: r.circle === true || scheme === "confidence",
    hints: r.hints !== false,
  };
}
export const timeForRound = (r: Rules, i: number) => (r.time && r.decay ? Math.max(12, r.time - i * 6) : r.time);
export const survivalRadiusM = (dKm: number, i: number) => Math.max(dKm * 1000 * 0.003, dKm * 1000 * 0.15 * 0.85 ** i);
