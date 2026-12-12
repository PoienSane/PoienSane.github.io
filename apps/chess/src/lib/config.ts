import type { Settings } from "./types";

export interface Level {
  name: string;
  elo: string;
  opts: Record<string, string | number | boolean>;
  blurb: string;
}

function eloLevel(elo: number): Level {
  return { name: `参数 ${elo}`, elo: `UCI ${elo}`, opts: { UCI_LimitStrength: true, UCI_Elo: elo }, blurb: "UCI_Elo 参数，不代表实测等级分" };
}

/** 基于参数的相对档位，仅用于拟人节奏，不是实测段位。 */
export function levelProfile(level: Level): number {
  if (level.opts.UCI_LimitStrength === true) return Math.max(0, Math.min(1, 0.16 + 0.79 * (Number(level.opts.UCI_Elo) - 1320) / (3190 - 1320)));
  return Math.max(0, Math.min(1, Number(level.opts["Skill Level"]) === 20 ? 1 : Number(level.opts["Skill Level"]) / 30));
}
export const LEVELS: Level[] = [
  { name: "入门", elo: "技能 0", opts: { UCI_LimitStrength: false, "Skill Level": 0 }, blurb: "较低技能参数，适合入门练习" },
  { name: "初级", elo: "技能 3", opts: { UCI_LimitStrength: false, "Skill Level": 3 }, blurb: "较低技能参数" },
  { name: "中级", elo: "UCI 1400", opts: { UCI_LimitStrength: true, UCI_Elo: 1400 }, blurb: "限制引擎等级参数" },
  { name: "中高级", elo: "UCI 1700", opts: { UCI_LimitStrength: true, UCI_Elo: 1700 }, blurb: "限制引擎等级参数" },
  { name: "业余强手", elo: "UCI 2000", opts: { UCI_LimitStrength: true, UCI_Elo: 2000 }, blurb: "限制引擎等级参数" },
  { name: "专家", elo: "UCI 2300", opts: { UCI_LimitStrength: true, UCI_Elo: 2300 }, blurb: "限制引擎等级参数" },
  { name: "高级 2600", elo: "UCI 2600", opts: { UCI_LimitStrength: true, UCI_Elo: 2600 }, blurb: "限制引擎等级参数" },
  { name: "高级 2900", elo: "UCI 2900", opts: { UCI_LimitStrength: true, UCI_Elo: 2900 }, blurb: "限制引擎等级参数" },
  { name: "Lite 全力", elo: "最高设置", opts: { UCI_LimitStrength: false, "Skill Level": 20 }, blurb: "单线程轻量网络，实际棋力取决于硬件与思考时间" },
  ...[1350, 1550, 1850, 2150, 2450, 2750, 3100, 3190].map(eloLevel),
  ...[1320, 1450, 1500, 1600, 1650, 1750, 1800, 1900, 1950, 2050, 2100, 2200, 2250, 2350, 2400, 2500, 2550, 2650, 2700, 2800, 2850, 2950, 3000, 3050, 3150].map(eloLevel),
  ...Array.from({length: 37}, (_, i) => 1320 + i * 50).filter(elo => ![1320, 1350, 1400, 1450, 1500, 1550, 1600, 1650, 1700, 1750, 1800, 1850, 1900, 1950, 2000, 2050, 2100, 2150, 2200, 2250, 2300, 2350, 2400, 2450, 2500, 2550, 2600, 2650, 2700, 2750, 2800, 2850, 2900, 2950, 3000, 3050, 3100, 3150, 3190].includes(elo)).map(eloLevel),
  ...Array.from({length: 19}, (_, i) => i + 1).filter(skill => skill !== 3).map(skill => ({ name: `技能 ${skill}`, elo: `技能 ${skill}`, opts: { UCI_LimitStrength: false, "Skill Level": skill }, blurb: "Stockfish Skill Level 参数，不代表实测等级分" })),
];

export const FIXED_TIMES = [
  { ms: 300, label: "0.3 秒" },
  { ms: 1000, label: "1 秒" },
  { ms: 3000, label: "3 秒" },
  { ms: 6000, label: "6 秒" },
  { ms: 12000, label: "12 秒" },
  { ms: 30000, label: "30 秒" },
];

export const PACES = ["快棋手", "正常", "慢棋手"];
export const PACE_MUL = [0.55, 1, 1.7];

export const ANALYSIS_LEVELS = [
  { name: "关闭", desc: "不显示任何分析（后台仍可用于「提示」）", multipv: 1 },
  { name: "简洁", desc: "评估条 + 最佳着法", multipv: 1 },
  { name: "标准", desc: "前 3 条变例 + 箭头 + 上一步点评", multipv: 3 },
  { name: "详细", desc: "前 5 条变例、胜/和/负概率、着法解读、搜索数据、评估曲线", multipv: 5 },
  { name: "专家", desc: "前 6 条长变例、每条变例胜势估计、历史深度稳定性、全部技术数据", multipv: 6 },
];

export const DEPTH_CAPS = [14, 18, 22, 26, 32, 99];

export const DEFAULT_SETTINGS: Settings = {
  level: 8,
  engineStyle: "balanced",
  aiWhiteStyle: "balanced",
  aiBlackStyle: "balanced",
  aiWhiteHumanLike: true,
  aiBlackHumanLike: true,
  aiWhitePace: 1,
  aiBlackPace: 1,
  aiWhiteFixedMs: 1000,
  aiBlackFixedMs: 1000,
  aiWhiteLevel: 2,
  aiBlackLevel: 8,
  humanLike: true,
  pace: 1,
  fixedMs: 1000,
  analysisLevel: 3,
  depthCap: 22,
  reviewDepth: 12,
  arrows: true,
  arrowCount: 1,
  legal: true,
  sound: true,
  coords: true,
  userOnTop: false,
  side: "w",
  autoQueen: false,
  hashMb: 32,
  previewMs: 850,
  moveAnimation: true,
};
