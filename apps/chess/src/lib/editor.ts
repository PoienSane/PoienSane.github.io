import { validateFen } from "chess.js";
import { fenToPieces, piecesToFenBoard, sqToIdx, validateFenStrict } from "./chessutil";
import type { Color, Piece } from "./types";

export interface EditorDraft { pieces: (Piece | null)[]; turn: Color; castle: string; ep: string; halfmove: string; fullmove: string }
export function draftFromFen(fen: string): EditorDraft {
  const p = fen.trim().split(/\s+/);
  return { pieces: fenToPieces(fen), turn: p[1] === 'b' ? 'b' : 'w', castle: p[2] === '-' ? '' : p[2], ep: p[3] || '-', halfmove: p[4] || '0', fullmove: p[5] || '1' };
}
export function draftFen(d: EditorDraft): string {
  const rights = 'KQkq'.split('').filter(x => d.castle.includes(x)).join('');
  return `${piecesToFenBoard(d.pieces)} ${d.turn} ${rights || '-'} ${d.ep || '-'} ${d.halfmove} ${d.fullmove}`;
}
export function validateDraft(d: EditorDraft): string | null {
  const fen = draftFen(d);
  const result = validateFen(fen);
  if (!result.ok) return `FEN 格式或棋子不合法：${result.error}`;
  if (!/^\d+$/.test(d.halfmove) || !/^\d+$/.test(d.fullmove) || !Number.isSafeInteger(Number(d.halfmove)) || !Number.isSafeInteger(Number(d.fullmove)) || Number(d.fullmove) < 1) return '回合数必须为有效整数，全回合从 1 开始';
  const at = (sq: string, type: Piece['type'], color: Color) => { const p = d.pieces[sqToIdx(sq)]; return p?.type === type && p.color === color; };
  for (const [right, king, rook, color] of [['K','e1','h1','w'],['Q','e1','a1','w'],['k','e8','h8','b'],['q','e8','a8','b']] as const) {
    if (d.castle.includes(right) && (!at(king, 'k', color) || !at(rook, 'r', color))) return `易位权 ${right} 与王、车位置不符，请取消该权利`;
  }
  if (d.ep !== '-') {
    if (!/^[a-h][36]$/.test(d.ep) || (d.turn === 'w' ? d.ep[1] !== '6' : d.ep[1] !== '3')) return '吃过路兵目标格与行棋方不符';
    const file = d.ep[0], black = d.turn === 'w';
    if (d.pieces[sqToIdx(d.ep)] || !at(file + (black ? '5' : '4'), 'p', black ? 'b' : 'w') || d.pieces[sqToIdx(file + (black ? '7' : '2'))]) return '吃过路兵目标格需要对方刚推进两格的兵及空路径';
  }
  for (const color of ['w','b'] as const) {
    const ps = d.pieces.filter(p => p?.color === color);
    if (ps.length > 16 || ps.filter(p => p?.type === 'p').length > 8) return `${color === 'w' ? '白' : '黑'}方棋子超过规则数量（最多 16 子、8 兵）`;
  }
  return validateFenStrict(fen);
}
export function parseEditorFen(fen: string): EditorDraft | null {
  const parts = fen.trim().split(/\s+/);
  if (parts.length !== 6 || !validateFen(fen.trim()).ok) return null;
  const d = draftFromFen(fen.trim());
  return validateDraft(d) ? null : d;
}
export function moveEditorPiece(d: EditorDraft, from: string, to: string): EditorDraft {
  const pieces = [...d.pieces];
  if (from === to || !pieces[sqToIdx(from)]) return d;
  pieces[sqToIdx(to)] = pieces[sqToIdx(from)]; pieces[sqToIdx(from)] = null;
  return { ...d, pieces };
}
/** Reflect ranks and swap colors; files remain unchanged so castling wings stay the same. */
export function swapEditorColors(d: EditorDraft): EditorDraft {
  const pieces: (Piece | null)[] = Array(64).fill(null);
  d.pieces.forEach((p, i) => { if (p) pieces[i ^ 56] = { ...p, color: p.color === 'w' ? 'b' : 'w' }; });
  return { ...d, pieces, turn: d.turn === 'w' ? 'b' : 'w', castle: d.castle.split('').map(c => c === c.toUpperCase() ? c.toLowerCase() : c.toUpperCase()).join(''), ep: d.ep === '-' ? '-' : d.ep[0] + (d.ep[1] === '3' ? '6' : '3') };
}
