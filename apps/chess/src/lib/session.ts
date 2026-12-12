import { Chess } from 'chess.js';
import { START_FEN, tryUci, validateFenStrict } from './chessutil';
import type { Color, Ply } from './types';
import { readAnalysis, type SavedAnalysis } from './sessionAnalysis';

export const SESSION_KEY = 'chess-game-v1';
export type HumanSide = Color | 'both' | 'ai';
export type SavedGame = { startFen:string; plies:Ply[]; redo:Ply[]; humanColor:HumanSide; forced:{text:string;winner:Color|'draw'}|null; view:number|null; analysis:SavedAnalysis };
/** Treat local storage as untrusted; reconstruct every board state from legal UCI moves. */
export function parseSavedGame(raw: string): SavedGame | null {
  try {
    if (raw.length > 1_000_000) return null;
    const x = JSON.parse(raw);
    if (x?.version !== 1 || typeof x.startFen !== 'string' || validateFenStrict(x.startFen) || !Array.isArray(x.plies) || !Array.isArray(x.redo) || x.plies.length + x.redo.length > 2000 || !['w','b','both','ai'].includes(x.humanColor)) return null;
    let fen = new Chess(x.startFen).fen();
    const rebuild = (rows: unknown[]):Ply[] => rows.map(value => {
      if (!value || typeof value !== 'object') throw Error('bad move');
      const row = value as Partial<Ply>;
      if (typeof row.uci !== 'string' || !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(row.uci)) throw Error('bad move');
      const p = tryUci(fen, row.uci); if (!p) throw Error('illegal move');
      fen = p.fenAfter;
      p.by = row.by === 'engine' || row.by === 'imported' ? row.by : 'human';
      if (typeof row.ms === 'number' && Number.isFinite(row.ms) && row.ms >= 0 && row.ms < 86400000) p.ms = row.ms;
      if (typeof row.note === 'string') p.note = row.note.slice(0,300);
      return p;
    });
    const plies = rebuild(x.plies), redo = rebuild(x.redo);
    let forced:SavedGame['forced'] = null;
    if (x.forced !== null && x.forced !== undefined) {
      if (typeof x.forced.text !== 'string' || x.forced.text.length > 100 || !['w','b','draw'].includes(x.forced.winner)) return null;
      forced = {text:x.forced.text, winner:x.forced.winner};
    }
    if (!plies.length && !redo.length && x.startFen === START_FEN && !forced) return null;
    const startFen = new Chess(x.startFen).fen();
    const view = Number.isInteger(x.view) && x.view >= 0 && x.view < plies.length ? x.view : null;
    return {startFen, plies, redo, humanColor:x.humanColor, forced, view, analysis:readAnalysis(x.analysis, startFen, plies, redo)};
  } catch { return null; }
}
