import { Chess } from "chess.js";
import type { Color, Piece, PieceType, Ply } from "./types";

export const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
export const fenKey = (fen: string) => fen.split(" ").slice(0, 5).join(" ");

// Legal UCI moves depend only on the normalized position. Bound cache growth for analysis sessions.
const legalMoveCache = new Map<string, ReadonlySet<string>>();
export function legalUciSet(fen: string): ReadonlySet<string> {
  const key = fenKey(fen);
  const cached = legalMoveCache.get(key);
  if (cached) { legalMoveCache.delete(key); legalMoveCache.set(key, cached); return cached; }
  let moves: ReadonlySet<string>;
  try {
    moves = new Set(new Chess(fen).moves({ verbose: true }).map(m => m.from + m.to + (m.promotion ?? "")));
  } catch { moves = new Set(); }
  legalMoveCache.set(key, moves);
  if (legalMoveCache.size > 256) legalMoveCache.delete(legalMoveCache.keys().next().value!);
  return moves;
}
export const turnOf = (fen: string): Color => (fen.split(" ")[1] === "b" ? "b" : "w");

export const FILES = "abcdefgh";
export const sqToIdx = (sq: string) => (sq.charCodeAt(1) - 49) * 8 + (sq.charCodeAt(0) - 97);
export const idxToSq = (i: number) => FILES[i % 8] + (Math.floor(i / 8) + 1);

export function fenToPieces(fen: string): (Piece | null)[] {
  const out: (Piece | null)[] = new Array(64).fill(null);
  const rows = fen.split(" ")[0].split("/");
  for (let r = 0; r < 8 && r < rows.length; r++) {
    let f = 0;
    for (const ch of rows[r]) {
      if (/\d/.test(ch)) f += +ch;
      else {
        const color: Color = ch === ch.toUpperCase() ? "w" : "b";
        if (f < 8) out[(7 - r) * 8 + f] = { type: ch.toLowerCase() as PieceType, color };
        f++;
      }
    }
  }
  return out;
}

export function piecesToFenBoard(p: (Piece | null)[]): string {
  const rows: string[] = [];
  for (let r = 7; r >= 0; r--) {
    let s = "";
    let empty = 0;
    for (let f = 0; f < 8; f++) {
      const pc = p[r * 8 + f];
      if (!pc) empty++;
      else {
        if (empty) s += empty;
        empty = 0;
        s += pc.color === "w" ? pc.type.toUpperCase() : pc.type;
      }
    }
    if (empty) s += empty;
    rows.push(s);
  }
  return rows.join("/");
}

export function replay(startFen: string, plies: Ply[]): Chess {
  const c = new Chess(startFen);
  for (const p of plies) c.move({ from: p.from, to: p.to, promotion: p.promotion });
  return c;
}

export function tryMove(fen: string, from: string, to: string, promotion?: string): Ply | null {
  try {
    const c = new Chess(fen);
    const color = c.turn();
    const m = c.move({ from, to, promotion });
    return {
      san: m.san,
      uci: m.from + m.to + (m.promotion ?? ""),
      from: m.from,
      to: m.to,
      promotion: m.promotion,
      fenAfter: c.fen(),
      color,
      piece: m.piece as PieceType,
      captured: m.captured as PieceType | undefined,
      by: "human",
    };
  } catch {
    return null;
  }
}

export function tryUci(fen: string, uci: string): Ply | null {
  return tryMove(fen, uci.slice(0, 2), uci.slice(2, 4), uci.length > 4 ? uci[4] : undefined);
}

export function sanOf(fen: string, uci: string): string {
  return tryUci(fen, uci)?.san ?? uci;
}

export function pvToSan(fen: string, pv: string[], max = 8): string {
  try {
    const c = new Chess(fen);
    const parts: string[] = [];
    let first = true;
    for (const u of pv.slice(0, max)) {
      const turn = c.turn();
      const num = c.moveNumber();
      let m;
      try {
        m = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u.length > 4 ? u[4] : undefined });
      } catch {
        break;
      }
      if (turn === "w") parts.push(`${num}.`);
      else if (first) parts.push(`${num}…`);
      parts.push(m.san);
      first = false;
    }
    return parts.join(" ");
  } catch {
    return "";
  }
}

export function isPromotionMove(fen: string, from: string, to: string): boolean {
  const pcs = fenToPieces(fen);
  const p = pcs[sqToIdx(from)];
  if (!p || p.type !== "p") return false;
  const rank = to[1];
  if (!((p.color === "w" && rank === "8") || (p.color === "b" && rank === "1"))) return false;
  try {
    const c = new Chess(fen);
    return c.moves({ square: from as never, verbose: true }).some((m) => m.to === to);
  } catch {
    return false;
  }
}

export const PIECE_VALUE: Record<PieceType, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

export function materialInfo(pcs: (Piece | null)[]) {
  const cnt = { w: { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 }, b: { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 } };
  for (const p of pcs) if (p) cnt[p.color][p.type]++;
  const val = (c: Color) => (Object.keys(cnt[c]) as PieceType[]).reduce((s, t) => s + cnt[c][t] * PIECE_VALUE[t], 0);
  const init: Record<PieceType, number> = { p: 8, n: 2, b: 2, r: 2, q: 1, k: 1 };
  // 被吃掉的棋子（相对初始，升变会使其不精确，但足够展示）
  const lost = (c: Color) => {
    const out: PieceType[] = [];
    (["q", "r", "b", "n", "p"] as PieceType[]).forEach((t) => {
      for (let i = 0; i < init[t] - cnt[c][t]; i++) out.push(t);
    });
    return out;
  };
  const total = pcs.filter(Boolean).length;
  return { cnt, wVal: val("w"), bVal: val("b"), lostW: lost("w"), lostB: lost("b"), total };
}

export const PIECE_ZH: Record<PieceType, string> = { p: "兵", n: "马", b: "象", r: "车", q: "后", k: "王" };
export const COLOR_ZH: Record<Color, string> = { w: "白方", b: "黑方" };

export function gameStatus(c: Chess): { over: boolean; text: string; winner?: Color | "draw" } {
  if (c.isCheckmate()) {
    const winner: Color = c.turn() === "w" ? "b" : "w";
    return { over: true, text: `将杀！${COLOR_ZH[winner]}获胜`, winner };
  }
  if (c.isStalemate()) return { over: true, text: "逼和（无子可动）— 和棋", winner: "draw" };
  if (c.isInsufficientMaterial()) return { over: true, text: "子力不足以将杀 — 和棋", winner: "draw" };
  if (c.isThreefoldRepetition()) return { over: true, text: "三次重复局面 — 和棋", winner: "draw" };
  if (c.isDraw()) return { over: true, text: "五十回合无吃子/动兵 — 和棋", winner: "draw" };
  return { over: false, text: "" };
}

export function validateFenStrict(fen: string): string | null {
  try {
    const parts = fen.trim().split(/\s+/);
    if (parts.length < 4) return "FEN 格式不完整";
    const pcs = fenToPieces(fen);
    let wk = 0,
      bk = 0;
    for (let i = 0; i < 64; i++) {
      const p = pcs[i];
      if (!p) continue;
      if (p.type === "k") p.color === "w" ? wk++ : bk++;
      if (p.type === "p" && (i < 8 || i >= 56)) return "兵不能在第 1 或第 8 横线";
    }
    if (wk !== 1 || bk !== 1) return "双方必须各有且仅有一个王";
    const c = new Chess(fen);
    // 对方不能正被将军（否则轮到谁走都不合法）
    const flipped = fen.trim().split(/\s+/);
    flipped[1] = flipped[1] === "w" ? "b" : "w";
    flipped[3] = "-";
    try {
      const c2 = new Chess(flipped.join(" "), { skipValidation: true });
      if (c2.isCheck()) return "非行棋方的王正在被将军，局面不合法";
    } catch {
      /* ignore */
    }
    void c;
    return null;
  } catch {
    return "无效的 FEN";
  }
}
