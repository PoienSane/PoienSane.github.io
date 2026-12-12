import type { PlyReview } from "./analysis";

/** view 是局面索引，返回下一处被标为不精确或失误的着法之后的局面；不循环，也不把未分析当成好棋。 */
export function nextIssue(reviews: (PlyReview | null)[], view: number, direction: -1 | 1): number | null {
  const matches = reviews.flatMap((r, i) => r && (r.cls === "inacc" || r.cls === "mistake" || r.cls === "blunder") ? [i + 1] : []);
  return direction === 1 ? matches.find(i => i > view) ?? null : matches.reverse().find(i => i < view) ?? null;
}
