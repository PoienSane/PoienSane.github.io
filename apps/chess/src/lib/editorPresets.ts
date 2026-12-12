import { Chess } from "chess.js";
import { START_FEN } from "./chessutil";

function opening(moves: string): string {
  const c = new Chess();
  for (const move of moves.split(' ')) c.move(move);
  return c.fen();
}
/** Practice positions, not a claim that either side has a forced win. */
export const EDITOR_PRESETS: readonly (readonly [string, string])[] = [
  ['标准开局', START_FEN],
  ['白方让后', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNB1KBNR w KQkq - 0 1'],
  ['白方让马', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/R1BQKBNR w KQkq - 0 1'],
  ['白方让车', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBN1 w Qkq - 0 1'],
  ['王后对单王', '8/8/8/8/4k3/8/8/Q3K3 w - - 0 1'],
  ['王车对单王', '8/8/8/4k3/8/8/8/R3K3 w - - 0 1'],
  ['王兵对王', '8/8/8/4k3/8/4K3/4P3/8 w - - 0 1'],
  ['卢塞纳局面', '1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1'],
  ['意大利开局', opening('e4 e5 Nf3 Nc6 Bc4 Bc5 d3 Nf6 Nc3')],
  ['学者杀练习', opening('e4 e5 Bc4 Nc6 Qh5')],
  ['西班牙开局', opening('e4 e5 Nf3 Nc6 Bb5')],
  ['苏格兰开局', opening('e4 e5 Nf3 Nc6 d4')],
  ['西西里防御', opening('e4 c5 Nf3 d6 d4 cxd4 Nxd4')],
  ['法兰西防御', opening('e4 e6 d4 d5 Nc3')],
  ['卡罗康防御', opening('e4 c6 d4 d5 Nc3')],
  ['后翼弃兵', opening('d4 d5 c4')],
  ['伦敦体系', opening('d4 d5 Nf3 Nf6 Bf4')],
  ['王翼印度防御', opening('d4 Nf6 c4 g6 Nc3 Bg7 e4 d6')],
  ['英国式开局', opening('c4 e5 Nc3 Nf6')],
  ['残局 · 对王', '8/8/4k3/8/4K3/8/4P3/8 w - - 0 1'],
  ['残局 · 兵升变', '8/P7/4k3/8/8/8/4K3/8 w - - 0 1'],
] as const;
