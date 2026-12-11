import { Chess } from "chess.js";
import type { EvalRec, Ply } from "./types";
import { openingName } from "./openings";
import { fenKey } from "./chessutil";

export interface ThinkPlan {
  ms: number; // 本步预期总用时（实际受设备、搜索队列影响）
  searchMs: number; // 实际搜索预算
  reason: string;
  tags: string[];
  crit: number;
}

/** 判断两条候选是否处于同一搜索深度，避免把增量输出的半成品当成可比较快照。 */
export function hasPairedDepth(rec: EvalRec | undefined, minDepth = 12, expectedFen?: string): boolean {
  const a = rec?.lines.find(l => l.multipv === 1), b = rec?.lines.find(l => l.multipv === 2);
  if (!rec || (expectedFen && fenKey(rec.fen) !== fenKey(expectedFen)) || !a || !b || a.depth < minDepth || a.depth !== b.depth ||
      !Number.isFinite(a.cp) || !Number.isFinite(b.cp) || !a.pv[0] || !b.pv[0] || a.pv[0] === b.pv[0]) return false;
  try {
    const board = new Chess(expectedFen ?? rec.fen);
    const moves = new Set(board.moves({verbose:true}).map(m => m.from + m.to + (m.promotion ?? "")));
    return moves.has(a.pv[0]) && moves.has(b.pv[0]);
  } catch { return false; }
}

/** 已经开始的搜索缩短预算时留出缓冲，避免临近截止突然落子。 */
export function smoothSearchBudget(current: number, target: number, elapsed: number): number {
  if (target >= current) return target;
  return Math.max(target, current * 0.7, elapsed + 200);
}

/**
 * 使用规则事实和可比较的引擎快照估算节奏；不替引擎选择着法，也不模拟未经校准的失误率。
 * random 可注入，使同一步在后续分析到来时复用同一组随机波动。
 */
export function planThink(
  chess: Chess, plies: Ply[], rec: EvalRec | undefined, prevRec: EvalRec | undefined,
  paceMul: number, startIsStandard: boolean, profile = 0.5, random: () => number = Math.random,
): ThinkPlan {
  const moves = chess.moves({ verbose: true });
  const legalUci = new Set(moves.map(m => m.from + m.to + (m.promotion ?? "")));
  const forcing = moves.filter(m => m.captured || m.promotion || m.san.includes("+") || m.san.includes("#")).length;
  const sign = chess.turn() === "w" ? 1 : -1;
  const first = rec?.lines.find(l => l.multipv === 1);
  const second = rec?.lines.find(l => l.multipv === 2);
  // MultiPV 不同深度、旧局面、非法变例、将杀分数均不能用于候选差距比较。
  const samePosition = !!rec && fenKey(rec.fen) === fenKey(chess.fen());
  const valid = (l: typeof first) => !!l && l.depth >= 8 && Number.isFinite(l.cp) && !!l.pv[0] && legalUci.has(l.pv[0]);
  const comparable = samePosition && valid(first) && valid(second) && first!.depth === second!.depth &&
    first!.mate === undefined && second!.mate === undefined && first!.pv[0] !== second!.pv[0];
  const rawGap = comparable ? sign * (first!.cp - second!.cp) : undefined;
  const gap = rawGap !== undefined && rawGap >= 0 ? rawGap : undefined;
  const hist = samePosition ? (rec?.hist ?? []).filter(h => h.d >= 8 && legalUci.has(h.best)).slice(-5) : [];
  let switches = 0;
  for (let i = 1; i < hist.length; i++) if (hist[i].best !== hist[i - 1].best) switches++;
  const tags: string[] = [];
  const reasons: string[] = [];
  const phasePace = Math.max(0.1, paceMul) * (0.85 + 0.3 * Math.max(0, Math.min(1, profile)));
  // 同一步使用相同的随机样本；下一步重新取样。
  const variation = Math.exp((random() + random() + random() - 1.5) * 0.48);
  const finish = (base: number, crit: number, reason: string): ThinkPlan => {
    const ms = Math.max(400, Math.min(22000 * phasePace, base * phasePace * variation));
    return { ms, searchMs: Math.max(350, ms * 0.9), crit, tags, reason };
  };
  if (moves.length === 1) {
    tags.push("唯一着法");
    return finish(700, 0, "只有一个合法着法，通常较快应对");
  }
  let complexity = 0.18;
  if (chess.inCheck()) {
    complexity += 0.22;
    tags.push("应将"); reasons.push("需要比较应将方式");
  }
  if (forcing >= 2) {
    complexity += Math.min(0.16, forcing * 0.025);
    tags.push("强制着法"); reasons.push(`有 ${forcing} 个将军、吃子或升变着法`);
  }
  if (moves.length >= 30) complexity += 0.06;
  if (switches) {
    complexity += Math.min(0.24, switches * 0.12);
    tags.push("候选变化"); reasons.push("引擎首选随深度变化");
  }
  if (gap !== undefined) {
    if (gap <= 30) {
      complexity += 0.18;
      tags.push("候选接近"); reasons.push("前两条候选评估接近");
    } else if (gap >= 150 && switches < 2) {
      complexity -= 0.20;
      tags.push("首选差距较大"); reasons.push("引擎首选与次选分差较大");
    }
  }
  const previous = prevRec?.lines.find(l => l.multipv === 1);
  if (samePosition && valid(first) && previous && previous.depth >= 8 && Math.abs(first!.depth - previous.depth) <= 4 &&
      Number.isFinite(previous.cp) && sign * (previous.cp - first!.cp) > 90) {
    complexity += 0.1; tags.push("评估变化"); reasons.push("前后局面评估变化较大");
  }
  const inBook = startIsStandard && plies.length <= 14 && openingName(plies.map(p => p.san)) !== null;
  if (startIsStandard && (plies.length < 6 || inBook) && !chess.inCheck() && forcing < 2 && switches === 0) {
    complexity -= 0.12; tags.push("开局阶段"); reasons.push("开局阶段");
  }
  complexity = Math.max(0.04, Math.min(1, complexity));
  const base = 700 + 10500 * Math.pow(complexity, 1.55);
  const reason = (complexity >= 0.42 ? "模拟多想一会" : complexity <= 0.16 ? "模拟较快应对" : "模拟常规思考") +
    (reasons.length ? `：${reasons.slice(0, 2).join("；")}` : "");
  return finish(base, complexity, reason);
}

/** 只记录当前搜索的首条合法 PV，且每个深度最多记一次；不是对真人心理的判断。 */
export class SearchHesitation {
  private depth = 7;
  private recent: string[] = [];
  constructor(private legalMoves: Set<string>) {}
  observe(depth: number, multipv: number, best: string | undefined): boolean {
    if (multipv !== 1 || !Number.isInteger(depth) || depth <= this.depth || !best || !this.legalMoves.has(best)) return false;
    this.depth = depth;
    this.recent.push(best);
    if (this.recent.length > 5) this.recent.shift();
    let changes = 0;
    for (let i = 1; i < this.recent.length; i++) if (this.recent[i] !== this.recent[i - 1]) changes++;
    return changes >= 2;
  }
}
