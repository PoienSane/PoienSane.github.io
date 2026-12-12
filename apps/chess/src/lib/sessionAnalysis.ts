import { Chess } from 'chess.js';
import { fenKey } from './chessutil';
import { terminalRec, type PlyReview } from './analysis';
import type { EvalRec, Line, Ply } from './types';

export type SavedAnalysis = { evaluations: EvalRec[]; reviews: [string, PlyReview][] };
const validNum = (n: unknown, min: number, max: number): n is number => typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max;
const move = /^[a-h][1-8][a-h][1-8][qrbn]?$/;
const classes = ['great','best','good','ok','inacc','mistake','blunder'];
export const reviewKey = (root: string, path: string[], depth: number, hash: number) => JSON.stringify([root, path, depth, hash]);

/** Storage is untrusted. Bad analysis is discarded independently of the legal game. */
export function readAnalysis(value: unknown, startFen: string, plies: Ply[], redo: Ply[]): SavedAnalysis {
  const empty: SavedAnalysis = {evaluations:[], reviews:[]};
  if (!value || typeof value !== 'object') return empty;
  const raw = value as Partial<SavedAnalysis>;
  const fens = [startFen, ...plies.map(p=>p.fenAfter), ...redo.map(p=>p.fenAfter)];
  const positions = new Map(fens.map(f=>[fenKey(f), f]));
  const prefix = [...plies, ...redo].map(p=>p.uci);
  const evaluations: EvalRec[] = [], seen = new Set<string>();
  for (const r of Array.isArray(raw.evaluations) ? raw.evaluations.slice(0, 300) : []) {
    try {
      if (!r || typeof r.fen !== 'string' || !positions.has(fenKey(r.fen)) || seen.has(fenKey(r.fen))) continue;
      const fen = positions.get(fenKey(r.fen))!;
      if (r.terminal) { const terminal = terminalRec(fen); if (terminal) {evaluations.push(terminal); seen.add(fenKey(fen));} continue; }
      if (![r.depth,r.seldepth,r.nodes,r.nps,r.time].every(n=>validNum(n,0,1e12)) || !Array.isArray(r.lines) || r.lines.length < 1 || r.lines.length > 6 || !Array.isArray(r.hist)) continue;
      const lines: Line[] = []; const nums = new Set<number>();
      for (const line of r.lines) {
        if (!Number.isInteger(line.multipv) || line.multipv < 1 || line.multipv > 6 || nums.has(line.multipv) || !Number.isInteger(line.depth) || !validNum(line.depth,1,256) || !validNum(line.cp,-100000,100000) || (line.mate !== undefined && !validNum(line.mate,-1000,1000)) || !Array.isArray(line.pv) || !line.pv.length || line.pv.length > 64) throw Error('bad line');
        const chess = new Chess(fen);
        for (const u of line.pv) { if (typeof u !== 'string' || !move.test(u)) throw Error('bad pv'); chess.move({from:u.slice(0,2),to:u.slice(2,4),promotion:u[4]}); }
        if (line.wdl && (line.wdl.length !== 3 || line.wdl.some(n=>!Number.isInteger(n) || !validNum(n,0,1000)) || line.wdl.reduce((a,b)=>a+b,0)!==1000)) throw Error('bad wdl');
        nums.add(line.multipv); lines.push({multipv:line.multipv, cp:line.cp, depth:line.depth, pv:[...line.pv], ...(line.mate !== undefined ? {mate:line.mate} : {}), ...(line.wdl ? {wdl:line.wdl} : {})});
      }
      lines.sort((a,b)=>a.multipv-b.multipv);
      const hist = r.hist.slice(-32).filter(h=>h && Number.isInteger(h.d) && validNum(h.d,1,256) && typeof h.best === 'string' && move.test(h.best) && validNum(h.cp,-100000,100000) && (h.mate === undefined || validNum(h.mate,-1000,1000))).map(h=>({d:h.d,best:h.best,cp:h.cp,...(h.mate !== undefined ? {mate:h.mate}: {})}));
      evaluations.push({fen,depth:lines.find(l=>l.multipv===1)?.depth ?? 0,seldepth:r.seldepth,nodes:r.nodes,nps:r.nps,time:r.time,lines,hist,...(validNum(r.hashfull,0,1000)?{hashfull:r.hashfull}:{})});
      seen.add(fenKey(fen));
    } catch { /* Ignore corrupt or illegal variations, never the game. */ }
  }
  const reviews: [string,PlyReview][] = [], used = new Set<string>();
  for (const pair of Array.isArray(raw.reviews) ? raw.reviews.slice(0,300) : []) {
    try {
      if (!Array.isArray(pair) || pair.length !== 2 || typeof pair[0] !== 'string' || used.has(pair[0])) continue;
      const [root, path, depth, hash] = JSON.parse(pair[0]);
      if (root !== startFen || !Array.isArray(path) || !path.length || path.length > prefix.length || path.some((u,i)=>u!==prefix[i]) || ![10,12,14,16,18,20,22,24,28,32].includes(depth) || ![32,64,128].includes(hash)) continue;
      const r = pair[1] as PlyReview;
      if (!r || !classes.includes(r.cls) || !validNum(r.loss,0,100) || !validNum(r.wpBefore,0,100) || !validNum(r.wpAfter,0,100) || r.depthBefore !== depth || r.depthAfter !== depth || (r.bestSan !== undefined && (typeof r.bestSan !== 'string' || r.bestSan.length > 32))) continue;
      if (r.bestUci !== undefined) { if (typeof r.bestUci !== 'string' || !move.test(r.bestUci)) continue; const c=new Chess(fens[path.length-1]); c.move({from:r.bestUci.slice(0,2),to:r.bestUci.slice(2,4),promotion:r.bestUci[4]}); }
      const key=reviewKey(startFen,path,depth,hash); if (key !== pair[0]) continue;
      reviews.push([key,{cls:r.cls,loss:r.loss,wpBefore:r.wpBefore,wpAfter:r.wpAfter,depthBefore:depth,depthAfter:depth,...(r.bestUci ? {bestUci:r.bestUci}:{}),...(r.bestSan ? {bestSan:r.bestSan}:{})}]); used.add(key);
    } catch { /* Ignore corrupt analysis only. */ }
  }
  return {evaluations,reviews};
}

export function snapshotAnalysis(evaluations: Map<string, EvalRec>, reviews: Map<string, PlyReview>, startFen: string, plies: Ply[], redo: Ply[]): SavedAnalysis {
  // Persist only this game's most recent positions and bounded principal variations.
  const fens = [startFen,...plies.map(p=>p.fenAfter),...redo.map(p=>p.fenAfter)].slice(-200);
  const records = fens.flatMap(f => { const r=evaluations.get(fenKey(f)); return r ? [{...r, lines:r.lines.map(l=>({...l,pv:l.pv.slice(0,32)})), hist:r.hist.slice(-32)}] : []; });
  return { evaluations: records, reviews: [...reviews.entries()].slice(-200) };
}
