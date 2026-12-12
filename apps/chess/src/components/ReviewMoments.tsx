import { useEffect, useMemo, useState } from 'react';
import { PieceImg } from './Board';
import Icon from './Icon';
import { fenToPieces, idxToSq, sqToIdx } from '../lib/chessutil';
import { variationSteps } from '../lib/variation';
import type { ReviewMoment } from '../lib/coach';
import type { Color } from '../lib/types';

export default function ReviewMoments({moments, covered, total, onInspect}: {moments:ReviewMoment[]; covered:number; total:number; onInspect:(i:number)=>void}) {
  const [side, setSide] = useState<'all'|'白方'|'黑方'>('all');
  const filtered = useMemo(() => moments.filter(m => side === 'all' || m.side === side), [moments, side]);
  const [selected, setSelected] = useState<number | null>(null);
  const [stage, setStage] = useState<'before'|'played'|'alternative'>('before');
  const [orientation, setOrientation] = useState<Color>('w');
  const [showArrow, setShowArrow] = useState(true);
  const [copyStatus, setCopyStatus] = useState('');
  useEffect(() => { if (filtered.length && !filtered.some(m => m.index === selected)) setSelected(filtered[0].index); }, [filtered, selected]);
  const moment = filtered.find(m => m.index === selected) ?? filtered[0];
  useEffect(() => { setStage('before'); setCopyStatus(''); }, [moment?.index, side]);
  const index = moment ? filtered.findIndex(m => m.index === moment.index) : -1;
  const choose = (i:number) => { if (i >= 0 && i < filtered.length) setSelected(filtered[i].index); };
  const alternative = moment ? variationSteps(moment.before, [moment.bestUci], 1)[0] : undefined;
  const fen = !moment ? '' : stage === 'played' ? moment.after : stage === 'alternative' && alternative ? alternative.fen : moment.before;
  const pieces = fen ? fenToPieces(fen) : [];
  const move = moment && stage === 'before' && showArrow ? moment.bestUci : null;
  const pos = (sq:string) => {const i=sqToIdx(sq), x=i%8, y=Math.floor(i/8); return orientation === 'w' ? {x, y:7-y} : {x:7-x, y};};
  const from = move ? pos(move.slice(0,2)) : null, to = move ? pos(move.slice(2,4)) : null;
  return <section className="coach-card" aria-label="复盘要点">
    <div className="coach-heading"><b>复盘要点</b><span>已评级 {covered} / {total}</span></div>
    <div className="moment-filters" aria-label="筛选复盘方">{(['all','白方','黑方'] as const).map(v => <button type="button" key={v} className="file-action" aria-pressed={side===v} onClick={() => setSide(v)}>{v === 'all' ? '全部' : v}</button>)}</div>
    {moment ? <>
      <div className="moment-navigator"><button type="button" aria-label="上一复盘要点" disabled={index===0} onClick={() => choose(index-1)}><Icon name="prev" /></button><span>{moment.number} {moment.move} <small>· {index+1}/{filtered.length}</small></span><button type="button" aria-label="下一复盘要点" disabled={index===filtered.length-1} onClick={() => choose(index+1)}><Icon name="next" /></button></div>
      <div className="moment-content">
        <div className="mini-board moment-board" tabIndex={0} role="group" aria-label={`${moment.number} ${moment.move}，${stage === 'before' ? '走前局面' : stage === 'played' ? '实战后局面' : '候选后局面'}；左右键切换走前、实战、候选`} data-fen={fen} onKeyDown={e => {if(e.key === 'ArrowLeft' || e.key === 'ArrowRight') {e.preventDefault(); e.stopPropagation(); const stages = ['before','played','alternative'] as const; const next = Math.max(0, Math.min(2, stages.indexOf(stage) + (e.key === 'ArrowLeft' ? -1 : 1))); setStage(stages[next]);}}}>
          {Array.from({length:64}, (_,i) => {const col=i%8,row=Math.floor(i/8),file=orientation==='w'?col:7-col,rank=orientation==='w'?7-row:row; return <div key={i} className={`mini-square ${(file+rank)%2 ? 'mini-light' : 'mini-dark'}`} />;})}
          {pieces.map((piece,i) => {if(!piece)return null; const sq=idxToSq(i), p=pos(sq); return <div key={sq} className="mini-piece" style={{left:`${p.x*12.5}%`,top:`${p.y*12.5}%`}}><PieceImg piece={piece} className="h-full w-full" /></div>;})}
          {from && to && <svg className="moment-arrow" viewBox="0 0 8 8" aria-hidden="true"><defs><marker id={`review-arrow-${moment.index}`} markerWidth="3" markerHeight="3" refX="2" refY="1.5" orient="auto"><path d="M0 0 L3 1.5 L0 3 Z" fill="#168566" /></marker></defs><line x1={from.x+.5} y1={from.y+.5} x2={to.x+.5} y2={to.y+.5} stroke="#168566" strokeWidth=".12" opacity=".7" markerEnd={`url(#review-arrow-${moment.index})`} /></svg>}
        </div>
        <div className="moment-info"><strong>{moment.number} {moment.move}</strong><small>{moment.side} · 同深度 {moment.depth} 层</small><span>候选 {moment.alternative}</span><small>{moment.loss >= 20 ? "严重偏差" : moment.loss >= 10 ? "较大偏差" : "值得比较"} · 估计损失 {moment.loss.toFixed(1)} 点</small>{moment.warning && <small>{moment.warning}</small>}<small>{moment.warning ? "优先检查对方的直接威胁。" : `${moment.cue}；比较对方的应对。`}</small><button className="file-action" onClick={() => onInspect(moment.index)}>查看走前分析 ›</button></div>
      </div>
      <div className="moment-controls" aria-label="复盘局面切换">{([['before','走前'],['played','实战'],['alternative','候选']] as const).map(([v,label]) => <button key={v} className="file-action" aria-pressed={stage===v} onClick={() => setStage(v)}>{label}</button>)}</div>
      <details className="moment-more"><summary>更多操作</summary><div className="moment-controls"><button className="file-action" onClick={() => setOrientation(orientation === 'w' ? 'b' : 'w')}>翻转棋盘</button><button className="file-action" aria-pressed={showArrow} onClick={() => setShowArrow(!showArrow)}>候选箭头</button><button className="file-action" onClick={() => { if (!navigator.clipboard?.writeText) {setCopyStatus('复制不可用'); return;} void navigator.clipboard.writeText(fen).then(() => setCopyStatus('已复制')).catch(() => setCopyStatus('复制失败')); }}>复制 FEN</button><small role="status">{copyStatus}</small></div></details>
      <p>排序综合估计损失与分散度；仅供参考。将杀和不稳定搜索暂不评级。</p>
    </> : <p>{moments.length ? '此方暂无要点。' : '已评级着法暂无达到提示门槛的偏差；未评级着法不作结论。'}</p>}
  </section>;
}
