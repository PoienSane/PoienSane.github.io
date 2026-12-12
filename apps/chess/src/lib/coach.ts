import { Chess } from "chess.js";
import type { Ply } from "./types";
import { explainMove, type PlyReview } from "./analysis";
import { teachingPrompts } from "./lessonLibrary";

export interface ReviewMoment {
  index: number;
  move: string;
  side: "白方" | "黑方";
  number: string;
  alternative: string;
  loss: number;
  cue: string;
  warning?: string;
  before: string;
  after: string;
  bestUci: string;
  playedUci: string;
  depth: number;
}

/** 只根据已有棋评选复盘要点，不推断引擎未证明的战术原因。 */
export function reviewMoments(plies: Ply[], reviews: (PlyReview | null)[], fens: string[]): ReviewMoment[] {
  const ranked = plies.flatMap((p, index) => {
    const r = reviews[index], before = fens[index];
    if (!r || !before || !r.bestUci || !r.bestSan || !Number.isFinite(r.loss) || r.loss < 2 || r.bestUci === p.uci) return [];
    return [{ p, index, r, before }];
  }).sort((a, b) => b.r.loss - a.r.loss || a.index - b.index);
  // Greedy diversity: keep the largest estimated loss first, then gently prefer
  // a different side and avoid clustering adjacent moves when losses are close.
  const selected: typeof ranked = [];
  while (ranked.length && selected.length < 6) {
    const weight = (x: typeof ranked[number]) => x.r.loss * (selected.some(y => y.p.color === x.p.color) ? .85 : 1) * (selected.some(y => Math.abs(y.index - x.index) <= 2) ? .7 : 1);
    ranked.sort((a, b) => weight(b) - weight(a) || b.r.loss - a.r.loss || a.index - b.index);
    selected.push(ranked.shift()!);
  }
  return selected.map(({ p, index, r, before }) => {
    let warning: string | undefined;
    try {
      // 这是规则可直接验证的事实，而不是推测失误原因。
      const position = new Chess(p.fenAfter);
      const mate = position.isGameOver() ? undefined : position.moves().find(san => san.endsWith("#"));
      if (mate) warning = `走后对方有一步将杀：${mate}`;
    } catch { /* 无效局面不生成提示 */ }
    return { index, warning, move: p.san, side: p.color === "w" ? "白方" : "黑方",
      number: `${before.split(" ")[5]}${p.color === "w" ? "." : "…"}`,
      alternative: r.bestSan!, before, after: p.fenAfter, bestUci: r.bestUci!, playedUci: p.uci, depth: r.depthBefore, loss: r.loss, cue: explainMove(before, r.bestUci!)[0] ?? "比较后续变化" };
  });
}

/** 规则事实：只列出当前行棋方真正合法的着法，不将潜在攻击断言为战术。 */
export function positionLesson(fen: string): { facts: string[]; exercise: string; checks: string[]; captures: string[]; promotions: string[] } | null {
  try {
    const c = new Chess(fen);
    if (c.isGameOver()) return null;
    const moves = c.moves({ verbose: true });
    const checks = moves.filter(m => m.san.includes('+') || m.san.includes('#'));
    const captures = moves.filter(m => !!m.captured);
    const mates = moves.filter(m => m.san.includes('#'));
    const facts = [`${c.turn() === 'w' ? '白方' : '黑方'}行棋 · ${moves.length} 个合法着法`];
    if (c.isCheck()) facts.push('王正被将军，必须先解除将军');
    if (mates.length) facts.push(`存在一步将杀：${mates.map(m => m.san).join('、')}`);
    else {
      if (checks.length) facts.push(`可将军 ${checks.length} 着，例如 ${checks[0].san}`);
      if (captures.length) facts.push(`可吃子 ${captures.length} 着，例如 ${captures[0].san}`);
    }
    return { facts, checks: checks.map(m => m.san), captures: captures.map(m => m.san), promotions: moves.filter(m => m.promotion).map(m => m.san), exercise: mates.length ? '先找出将杀，再与引擎变例核对。' : c.isCheck() ? '比较应将着法，检查走后对方的将军和吃子。' : '先检查将军与吃子，计算对方最有力的应对，再比较引擎候选。' };
  } catch { return null; }
}

/** 对走后局面的直接棋规观察，与引擎点评分开，不臆测落子意图。 */
export function moveLesson(fenBefore: string, uci: string, review: PlyReview | null): { text: string; warning?: string; tips: string[] } | null {
  try {
    const c = new Chess(fenBefore);
    const m = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    const facts = explainMove(fenBefore, uci);
    let text = `${m.san}：${facts.join('；')}。`;
    if (review) {
      if (review.bestUci === uci) text += '这步与走前局面的引擎首选一致。';
      else if (review.bestSan) text += `走前引擎首选 ${review.bestSan}；回到走前局面比较双方后续。`;
    } else text += '尚未完成同深度配对复盘，暂不判断好坏。';
    const replies = !c.isGameOver() ? c.moves({ verbose: true }) : [];
    const mate = replies.find(reply => reply.san.endsWith('#'));
    // 合法直接吃子只表明存在应对，不能断言该子无保护或对方能净得子力。
    const capture = replies.find(reply => !!reply.captured && (reply.to === m.to || (reply.flags.includes('e') && `${reply.to[0]}${reply.from[1]}` === m.to)));
    const warning = mate ? `走后对方有一步将杀 ${mate.san}。`
      : capture ? `对方可以 ${capture.san} 吃掉刚走的子；还需计算后续，不能仅凭这一点判断得失。` : undefined;
    return { text, warning, tips: teachingPrompts(m, c) };
  } catch { return null; }
}
