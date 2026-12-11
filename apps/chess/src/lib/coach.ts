import { Chess } from "chess.js";
import type { Ply } from "./types";
import { explainMove, type PlyReview } from "./analysis";

export interface ReviewMoment {
  index: number;
  move: string;
  side: "白方" | "黑方";
  number: string;
  alternative: string;
  loss: number;
  cue: string;
  warning?: string;
}

/** 只根据已有棋评选复盘要点，不推断引擎未证明的战术原因。 */
export function reviewMoments(plies: Ply[], reviews: (PlyReview | null)[], fens: string[]): ReviewMoment[] {
  const ranked = plies.flatMap((p, index) => {
    const r = reviews[index], before = fens[index];
    if (!r || !before || !r.bestUci || !r.bestSan || !Number.isFinite(r.loss) || r.loss < 2 || r.bestUci === p.uci) return [];
    return [{ p, index, r, before }];
  }).sort((a, b) => b.r.loss - a.r.loss || a.index - b.index).slice(0, 3);
  return ranked.map(({ p, index, r, before }) => {
    let warning: string | undefined;
    try {
      // 这是规则可直接验证的事实，而不是推测失误原因。
      const position = new Chess(p.fenAfter);
      const mate = position.isGameOver() ? undefined : position.moves().find(san => san.endsWith("#"));
      if (mate) warning = `走后对方有一步将杀：${mate}`;
    } catch { /* 无效局面不生成提示 */ }
    return { index, warning, move: p.san, side: p.color === "w" ? "白方" : "黑方",
      number: `${before.split(" ")[5]}${p.color === "w" ? "." : "…"}`,
      alternative: r.bestSan!, loss: r.loss, cue: explainMove(before, r.bestUci!)[0] ?? "比较后续变化" };
  });
}
