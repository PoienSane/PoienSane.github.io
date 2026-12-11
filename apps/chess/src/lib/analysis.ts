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

/** 查找最高的共同可比深度（相差最多四层），避免对全部历史深度做笛卡尔积。 */
export function comparableSnapshots(before: EvalRec, after: EvalRec): [Line, Line] | null {
  const snapshots = (rec: EvalRec): Line[] => {
    const byDepth = new Map<number, Line>();
    const all = [rec.lines[0], ...rec.hist.map(h => ({ multipv: 1, depth: h.d, cp: h.cp, mate: h.mate, pv: [h.best] }))];
    for (const l of all) if (l && l.depth >= 8 && Number.isFinite(l.cp) && l.pv[0] && !byDepth.has(l.depth)) byDepth.set(l.depth, l);
    return [...byDepth.values()].sort((a,b) => a.depth - b.depth);
  };
  const a = snapshots(before), b = snapshots(after);
  let j = 0, best: [Line, Line] | null = null;
  for (const x of a) {
    while (j < b.length && b[j].depth < x.depth) j++;
    for (const y of [b[j - 1], b[j]]) {
      if (!y || Math.abs(x.depth - y.depth) > 4) continue;
      if (!best || Math.min(x.depth, y.depth) > Math.min(best[0].depth, best[1].depth) ||
          (Math.min(x.depth, y.depth) === Math.min(best[0].depth, best[1].depth) && Math.abs(x.depth - y.depth) < Math.abs(best[0].depth - best[1].depth))) best = [x, y];
    }
  }
  return best;
}

export function classifyPly(
  before: EvalRec | undefined,
  after: EvalRec | undefined,
  mover: Color,
  uci: string,
  fenBefore: string
): PlyReview | null {
  // 搜索过浅时不贴棋评标签。
  if (!before || !after || !before.lines[0] || !after.lines[0] || before.depth < 8 || after.depth < 8) return null;
  // 多线搜索持续加深时，回退到两边都曾达到的相近深度快照，避免点评一直消失。
  let b = before.lines[0];
  let a = after.lines[0];
  if (!before.terminal && !after.terminal && Math.abs(b.depth - a.depth) > 4) {
    const pair = comparableSnapshots(before, after);
    if (!pair) return null;
    [b, a] = pair;
  }
  if (b.depth < 8 || a.depth < 8 || !b.pv[0] || !Number.isFinite(b.cp) || !Number.isFinite(a.cp)) return null;
  const sign = mover === "w" ? 1 : -1;
  const best = b.pv[0];
  const wpBefore = winPct(sign * b.cp);
  const wpAfter = winPct(sign * a.cp);
  let loss = Math.max(0, wpBefore - wpAfter);
  if (uci === best) loss = 0;
  else if (wpBefore >= 92 && wpAfter >= 85) loss *= 0.3; // 已经大优，不苛责
  else if (wpBefore <= 8 && wpAfter <= 15) loss *= 0.5; // 已经大劣
  let cls: Cls;
  if (uci === best) {
    const second = before.lines.find(line => line.multipv === 2);
    let legalSecond = false;
    if (second?.pv[0] && second.pv[0] !== best) {
      try {
        const u = second.pv[0];
        legalSecond = !!new Chess(fenBefore).move({from:u.slice(0,2), to:u.slice(2,4), promotion:u[4]});
      } catch { /* 不合法的次选不能用于判定强着 */ }
    }
    cls = second && legalSecond && b === before.lines[0] && second.depth >= 8 && second.depth === b.depth && Number.isFinite(second.cp) && wpBefore - winPct(sign * second.cp) >= 15 && wpBefore < 96 ? "great" : "best";
  } else if (loss < 2) cls = "good";
  else if (loss < 5) cls = "ok";
  else if (loss < 10) cls = "inacc";
  else if (loss < 20) cls = "mistake";
  else cls = "blunder";
  return { cls, loss, bestUci: best, bestSan: pvToSan(fenBefore, [best], 1).replace(/^\d+[.…]+\s*/, ""), wpBefore, wpAfter, depthBefore: b.depth, depthAfter: a.depth };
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
