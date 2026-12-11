import { Chess } from "chess.js";

export interface VariationStep {
  uci: string;
  san: string;
  label: string;
  fen: string;
  from: string;
  to: string;
}

/** 从指定局面重放引擎主变例，遇到无效着法时保留之前的合法部分。 */
export function variationSteps(fen: string, pv: string[], limit = 16): VariationStep[] {
  try {
    const chess = new Chess(fen);
    const steps: VariationStep[] = [];
    for (const uci of pv.slice(0, limit)) {
      const turn = chess.turn();
      const number = chess.moveNumber();
      try {
        const move = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
        steps.push({ uci, san: move.san, label: turn === "w" ? `${number}.` : steps.length === 0 ? `${number}…` : "", fen: chess.fen(), from: move.from, to: move.to });
      } catch { break; }
    }
    return steps;
  } catch { return []; }
}
