import { Chess } from 'chess.js';
import type { InfoLine } from '../engine/uci';

export type EngineStyle = 'balanced' | 'active' | 'exchange' | 'quiet' | 'knight' | 'pawn' | 'develop' | 'castle' | 'center';
export const ENGINE_STYLES: { value: EngineStyle; label: string; hint: string }[] = [
  {value:'balanced', label:'均衡', hint:'直接采用引擎返回的着法。'},
  {value:'active', label:'进取', hint:'在分数接近的候选中优先将军；不保证攻击有效。'},
  {value:'exchange', label:'交换', hint:'在分数接近的候选中优先吃子；不保证能安全交换。'},
  {value:'quiet', label:'安静', hint:'在分数接近的候选中优先非将军、非吃子。'},
  {value:'knight', label:'骑士巡游', hint:'候选分数接近时偏爱走马。'},
  {value:'pawn', label:'兵锋', hint:'候选分数接近时偏爱走兵。'},
  {value:'develop', label:'轻子出动', hint:'候选分数接近时偏爱从底线发展马象。'},
  {value:'castle', label:'城堡守卫', hint:'候选分数接近时优先易位。'},
  {value:'center', label:'中心探险', hint:'候选分数接近时优先走向中心四格。'},
];

/** Only compare complete same-depth root scores; otherwise preserve the engine bestmove. */
export function styledMove(fen: string, best: string | null, infos: InfoLine[], style: EngineStyle): string | null {
  if (!best || style === 'balanced') return best;
  const first = infos.find(i => i.multipv === 1);
  if (!first || first.pv[0] !== best || first.mate !== undefined || first.cp === undefined || !Number.isFinite(first.cp)) return best;
  const candidates = infos.filter(i => i.depth === first.depth && i.mate === undefined && i.cp !== undefined && Number.isFinite(i.cp) && i.cp >= first.cp! - 40 && i.cp <= first.cp! + 30 && i.pv[0]);
  try {
    const c = new Chess(fen);
    const scored = candidates.flatMap(i => {
      try {
        const uci = i.pv[0];
        const m = c.move({from:uci.slice(0,2),to:uci.slice(2,4),promotion:uci[4]});
        c.undo();
        const preference = style === 'active' ? m.san.includes('+') || m.san.includes('#') : style === 'exchange' ? !!m.captured : style === 'quiet' ? !m.captured && !m.san.includes('+') && !m.san.includes('#') : style === 'knight' ? m.piece === 'n' : style === 'pawn' ? m.piece === 'p' : style === 'develop' ? (m.piece === 'n' || m.piece === 'b') && m.from[1] === (m.color === 'w' ? '1' : '8') : style === 'castle' ? m.san.startsWith('O-O') : ['d4','e4','d5','e5'].includes(m.to);
        return preference ? [uci] : [];
      } catch { return []; }
    });
    return scored[0] ?? best;
  } catch { return best; }
}
