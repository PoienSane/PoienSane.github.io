import { classifyPly, type PlyReview } from "./analysis";
import type { EvalRec, Ply } from "./types";

interface CacheEntry { before: EvalRec | undefined; after: EvalRec | undefined; fen: string; uci: string; color: Ply["color"]; result: PlyReview | null }
/** 缓存引用不变的棋评；引擎缓存采用不可变快照，局面或前后搜索更新时自动重算。 */
export class PlyReviewCache {
  private entries: CacheEntry[] = [];
  compute(plies: Ply[], fens: string[], getRec: (fen: string) => EvalRec | undefined): (PlyReview | null)[] {
    const next = plies.map((p, i) => {
      const fen = fens[i], before = getRec(fen), after = getRec(fens[i + 1]);
      const old = this.entries[i];
      if (old && old.before === before && old.after === after && old.fen === fen && old.uci === p.uci && old.color === p.color) return old;
      return { before, after, fen, uci:p.uci, color:p.color, result:classifyPly(before, after, p.color, p.uci, fen) };
    });
    this.entries = next;
    return next.map(e => e.result);
  }
}

/** view 是局面索引，返回下一处被标为不精确或失误的着法之后的局面；不循环，也不把未分析当成好棋。 */
export function nextIssue(reviews: (PlyReview | null)[], view: number, direction: -1 | 1): number | null {
  const matches = reviews.flatMap((r, i) => r && (r.cls === "inacc" || r.cls === "mistake" || r.cls === "blunder") ? [i + 1] : []);
  return direction === 1 ? matches.find(i => i > view) ?? null : matches.reverse().find(i => i < view) ?? null;
}
