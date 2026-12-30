export type Rec = { score: number; distance: number; cc: string; continent: string; country: string; province: string; day: string; countryHit: boolean; rulesMove: string };
type A = { name: string; desc: string; goal: number; value: (r: Rec[]) => number };
const uniq = (l: string[]) => new Set(l.filter(Boolean)).size;
const streak = (r: Rec[], ok: (x: Rec) => boolean) => r.reduce((s, x) => { const cur = ok(x) ? s.cur + 1 : 0; return { cur, best: Math.max(s.best, cur) }; }, { cur: 0, best: 0 }).best;
const count = (goal: number, name: string, desc: string, ok: (x: Rec) => boolean): A => ({ name, desc, goal, value: (r) => r.filter(ok).length });

export const ACHIEVEMENTS: A[] = [
  count(1, "启程", "完成第一题", () => true),
  count(100, "百题行者", "累计 100 题", () => true),
  count(1000, "千里之目", "累计 1000 题", () => true),
  count(1, "一公里", "单题误差 ≤ 1 公里", (x) => x.distance <= 1000),
  count(1, "五十米", "单题误差 ≤ 50 米", (x) => x.distance <= 50),
  count(10, "近在咫尺", "10 次误差 ≤ 25 公里", (x) => x.distance <= 25_000),
  count(1, "高分时刻", "单题 ≥ 4500 分", (x) => x.score >= 4500),
  count(25, "稳定输出", "25 题 ≥ 3500 分", (x) => x.score >= 3500),
  { name: "国界雷达", desc: "连续 5 题猜对国家", goal: 5, value: (r) => streak(r, (x) => x.countryHit) },
  { name: "国界大师", desc: "连续 15 题猜对国家", goal: 15, value: (r) => streak(r, (x) => x.countryHit) },
  { name: "NMPZ 之眼", desc: "NMPZ 连续 5 题猜对国家", goal: 5, value: (r) => streak(r.filter((x) => x.rulesMove === "nmpz"), (x) => x.countryHit) },
  { name: "十国图鉴", desc: "命中 10 个不同国家", goal: 10, value: (r) => uniq(r.filter((x) => x.countryHit).map((x) => x.cc)) },
  { name: "五十国图鉴", desc: "命中 50 个不同国家", goal: 50, value: (r) => uniq(r.filter((x) => x.countryHit).map((x) => x.cc)) },
  { name: "六大洲", desc: "六大洲都有命中", goal: 6, value: (r) => uniq(r.filter((x) => x.countryHit).map((x) => x.continent)) },
  { name: "神州足迹", desc: "遇到 10 个中国省级地区", goal: 10, value: (r) => uniq(r.filter((x) => x.cc === "CN").map((x) => x.province)) },
  { name: "七日之约", desc: "累计练习 7 天", goal: 7, value: (r) => uniq(r.map((x) => x.day)) },
  { name: "月度制图师", desc: "累计练习 30 天", goal: 30, value: (r) => uniq(r.map((x) => x.day)) },
];
