import type { Chess, Move } from "chess.js";

/** 每条建议只在可验证的走法事实成立时启用；它是练习问题而非战术定论。 */
export function teachingPrompts(move: Move, after: Chess): string[] {
  if (after.isCheckmate()) return ["确认对方无法解除将军，局面已将杀。"];
  if (after.isStalemate()) return ["行棋方没有合法着法且未被将军，局面形成逼和。"];
  const tips: string[] = [];
  if (after.isCheck()) tips.push("对方必须应将；逐一检查可行的逃王、吃子或挡将。");
  if (move.promotion) tips.push("比较不同升变选择及对方应对，不要只看升变后的子力。");
  if (move.flags.includes("k") || move.flags.includes("q")) tips.push("易位同时移动了王和车；检查王周围的兵以及新车线。");
  if (move.captured) tips.push("吃子后先检查对方是否能够吃回，再计算后续交换。");
  if (!tips.length) {
    const quiet: Record<string, string> = {
      p: "兵无法后退；检查推进后留下的格子，以及对方可能的吃子。",
      n: "检查马的新落点能攻击哪些格子，也要留意下一步能否被驱赶。",
      b: "沿象的斜线检查双方棋子，再比较这些线路是否被阻挡。",
      r: "沿车的横线和竖线检查双方棋子与阻挡关系。",
      q: "检查后沿直线与斜线的作用范围，同时留意对方的先手攻击。",
      k: "检查王走到的新位置及对方后续可造成的将军。",
    };
    if (quiet[move.piece]) tips.push(quiet[move.piece]);
  }
  return tips.slice(0, 2);
}
