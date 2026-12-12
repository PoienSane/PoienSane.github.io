import { Chess } from "chess.js";
import type { Color, EvalRec, Line, PieceType } from "./types";
import { PIECE_ZH, pvToSan, COLOR_ZH } from "./chessutil";

/** FEN 可直接确认的终局；重复局面需要完整走法历史。 */
export function terminalRec(fen: string): EvalRec | null {
  try {
    const c = new Chess(fen);
    let text = ""; let cp = 0; let mate: number | undefined;
    if (c.isCheckmate()) {
      const winner = c.turn() === "w" ? "b" : "w";
      cp = winner === "w" ? 10000 : -10000; mate = 0;
      text = `将杀，${COLOR_ZH[winner]}获胜`;
    } else if (c.isStalemate()) text = "逼和：行棋方无子可动，和棋";
    else if (c.isInsufficientMaterial()) text = "子力不足，无法将杀，和棋";
    else if (c.isDrawByFiftyMoves()) text = "五十回合无吃子或动兵，和棋";
    else return null;
    return { fen, depth: 99, seldepth: 0, nodes: 0, nps: 0, time: 0, lines: [{ multipv: 1, cp, mate, pv: [], depth: 99 }], hist: [], terminal: text };
  } catch { return null; }
}

/** 每条所需变例都必须确实达到目标深度，缺失的 MultiPV 序号不能当作已完成。 */
export function hasSearchDepth(rec: EvalRec | undefined, lines: number, depth: number): boolean {
  if (!rec || lines < 1) return false;
  return Array.from({ length: lines }, (_, i) => rec.lines.find(line => line.multipv === i + 1)).every(line => !!line && line.depth >= depth);
}

/** UCI WDL 以行棋方为视角，界面统一转为白方视角。 */
export function wdlForWhite(wdl: [number, number, number] | undefined, turn: Color): [number, number, number] | undefined {
  return wdl ? (turn === "w" ? [...wdl] : [wdl[2], wdl[1], wdl[0]]) : undefined;
}

/** UCI WDL 以千分比输出，只有完整有效的数据才展示。 */
export function wdlPercent(wdl: [number, number, number] | undefined): [number, number, number] | null {
  if (!wdl || wdl.some(v => !Number.isInteger(v) || v < 0 || v > 1000)) return null;
  const total = wdl[0] + wdl[1] + wdl[2];
  if (total !== 1000) return null;
  return [wdl[0] * 100 / total, wdl[1] * 100 / total, wdl[2] * 100 / total];
}

/** 基于厘兵的胜势转换估计，非实际胜率或引擎 WDL。 */
export const winPct = (cp: number) => 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);

export function scoreStr(l: Pick<Line, "cp" | "mate">): string {
  if (l.mate !== undefined) return l.mate === 0 ? "将杀" : `${l.mate > 0 ? "" : "-"}#${Math.abs(l.mate)}`;
  const v = l.cp / 100;
  return (v > 0 ? "+" : "") + v.toFixed(2);
}

export function evalWords(l: Pick<Line, "cp" | "mate"> | undefined): { text: string; tone: "w" | "b" | "even" } {
  if (!l) return { text: "—", tone: "even" };
  if (l.mate !== undefined) {
    if (l.mate === 0) return { text: l.cp > 0 ? "白方已将杀" : "黑方已将杀", tone: l.cp > 0 ? "w" : "b" };
    return l.mate > 0
      ? { text: `白方 ${l.mate} 步杀`, tone: "w" }
      : { text: `黑方 ${-l.mate} 步杀`, tone: "b" };
  }
  const a = Math.abs(l.cp);
  const side = l.cp > 0 ? "白方" : "黑方";
  const tone = l.cp > 0 ? "w" : "b";
  if (a < 25) return { text: "双方均势", tone: "even" };
  if (a < 70) return { text: `${side}略占先手`, tone };
  if (a < 150) return { text: `${side}稍优`, tone };
  if (a < 300) return { text: `${side}明显优势`, tone };
  if (a < 600) return { text: `${side}大优`, tone };
  return { text: `${side}胜势`, tone };
}

export type Cls = "great" | "best" | "good" | "ok" | "inacc" | "mistake" | "blunder";
export const CLS_META: Record<Cls, { zh: string; sym: string; color: string; bg: string }> = {
  great: { zh: "强着（估计）", sym: "!", color: "text-sky-300", bg: "bg-sky-500/20" },
  best: { zh: "引擎首选（估计）", sym: "", color: "text-emerald-300", bg: "bg-emerald-500/20" },
  good: { zh: "好棋", sym: "", color: "text-emerald-200", bg: "bg-emerald-500/10" },
  ok: { zh: "尚可", sym: "", color: "text-slate-300", bg: "bg-slate-500/10" },
  inacc: { zh: "不精确", sym: "?!", color: "text-yellow-300", bg: "bg-yellow-500/20" },
  mistake: { zh: "失误", sym: "?", color: "text-orange-400", bg: "bg-orange-500/20" },
  blunder: { zh: "严重失误", sym: "??", color: "text-red-400", bg: "bg-red-500/20" },
};

export interface PlyReview {
  cls: Cls;
  loss: number; // 胜势估计损失（百分点，经过局面修正）
  bestUci?: string;
  bestSan?: string;
  wpBefore: number;
  wpAfter: number;
  depthBefore: number;
  depthAfter: number;
}

/** Two completed single-PV searches from the same root, one unrestricted and one restricted to the played move.
 * Scores are in the root side-to-move perspective. Mate values are deliberately left ungraded. */
export function classifyRootPair(
  best: import("../engine/uci").InfoLine | undefined,
  played: import("../engine/uci").InfoLine | undefined,
  bestMove: string | null, playedMove: string, fenBefore: string, targetDepth: number,
): PlyReview | null {
  if (!best || !played || !bestMove || best.multipv !== 1 || played.multipv !== 1 ||
      !Number.isInteger(targetDepth) || targetDepth < 10 || best.depth !== targetDepth || played.depth !== targetDepth ||
      best.mate !== undefined || played.mate !== undefined || best.cp === undefined || played.cp === undefined ||
      !Number.isFinite(best.cp) || !Number.isFinite(played.cp) || best.pv[0] !== bestMove || played.pv[0] !== playedMove) return null;
  try {
    const c = new Chess(fenBefore);
    const legal = new Set(c.moves({ verbose: true }).map(m => m.from + m.to + (m.promotion ?? "")));
    if (!legal.has(bestMove) || !legal.has(playedMove)) return null;
  } catch { return null; }
  // Large inversions expose search instability; never silently clamp a contradiction to "good".
  if (played.cp > best.cp + 30) return null;
  const wpBefore = winPct(best.cp), wpAfter = winPct(played.cp);
  let loss = Math.max(0, wpBefore - wpAfter);
  if (playedMove === bestMove) loss = 0;
  else if (wpBefore >= 92 && wpAfter >= 85) loss *= 0.3;
  else if (wpBefore <= 8 && wpAfter <= 15) loss *= 0.5;
  const cls: Cls = playedMove === bestMove ? "best" : loss < 2 ? "good" : loss < 5 ? "ok" : loss < 10 ? "inacc" : loss < 20 ? "mistake" : "blunder";
  return { cls, loss, bestUci: bestMove, bestSan: pvToSan(fenBefore, [bestMove], 1).replace(/^\d+[.…]+\s*/, ""), wpBefore, wpAfter, depthBefore: best.depth, depthAfter: played.depth };
}

export const moveAccuracy = (loss: number) => Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * loss) - 3.1669));

export function explainMove(fen: string, uci: string): string[] {
  const out: string[] = [];
  try {
    const c = new Chess(fen);
    const m = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci.length > 4 ? uci[4] : undefined });
    if (m.flags.includes("k")) out.push("短易位（王翼）");
    else if (m.flags.includes("q")) out.push("长易位（后翼）");
    if (m.captured) {
      out.push(`${m.flags.includes("e") ? "吃过路兵，" : ""}吃掉对方的${PIECE_ZH[m.captured as PieceType]}`);
    }
    if (m.promotion) out.push(`兵升变为${PIECE_ZH[m.promotion as PieceType]}`);
    if (c.isCheckmate()) out.push("直接将杀！");
    else if (c.isCheck()) out.push("将军，迫使对方应将");
    if (!out.length) {
      const pc = PIECE_ZH[m.piece as PieceType];
      const ply = parseInt(fen.split(" ")[5] || "1");
      if (m.piece === "p") out.push(ply <= 10 ? `兵走到 ${m.to}` : `推进兵到 ${m.to}`);
      else if (ply <= 10) out.push(`${pc}走到 ${m.to}`);
      else out.push(`${pc}走到 ${m.to}`);
    }
    if (!c.isGameOver() && c.moves().length === 0) out.push("");
  } catch {
    /* ignore */
  }
  return out.filter(Boolean);
}

export function accuracyOf(losses: number[]): number | null {
  if (!losses.length) return null;
  return losses.reduce((s, l) => s + moveAccuracy(l), 0) / losses.length;
}
