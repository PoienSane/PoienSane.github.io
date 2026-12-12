import { useEffect, useMemo, useState } from "react";
import Board, { PieceImg } from "./Board";
import Icon from "./Icon";
import { Seg } from "./widgets";
import { PIECE_ZH, sqToIdx } from "../lib/chessutil";
import { draftFen, draftFromFen, moveEditorPiece, parseEditorFen, swapEditorColors, validateDraft, type EditorDraft } from "../lib/editor";
import { EDITOR_PRESETS } from "../lib/editorPresets";
import AiSideSettings from "./AiSideSettings";
import StrengthSelect from "./StrengthSelect";
import { ENGINE_STYLES } from "../lib/engineStyle";
import { PACES, FIXED_TIMES } from "../lib/config";
import type { Color, Piece, PieceType, Settings } from "../lib/types";

const TYPES: PieceType[] = ['k','q','r','b','n','p'];
type Tool = Piece | 'erase' | 'move';
export default function EditorModal({initialFen, settings, onApply, onApplySettings, onClose}: {initialFen: string; settings: Settings; onApply: (fen: string, settings: Partial<Settings>) => void; onApplySettings: (settings: Partial<Settings>) => void; onClose: () => void}) {
  const [history, setHistory] = useState(() => [draftFromFen(initialFen)]);
  const [index, setIndex] = useState(0);
  const draft = history[index];
  const [tool, setTool] = useState<Tool>('move');
  const [selected, setSelected] = useState<string | null>(null);
  const [flip, setFlip] = useState<Color>('w');
  const [params, setParams] = useState<Settings>(() => ({...settings}));
  const update = (p: Partial<Settings>) => setParams(old => ({...old, ...p}));
  const [fontSize, setFontSize] = useState(() => { try { const n = Number(localStorage.getItem('chess-editor-font')); return [12, 14, 16, 18].includes(n) ? n : 12; } catch { return 12; } });
  const changeFont = (n: number) => { setFontSize(n); try { localStorage.setItem('chess-editor-font', String(n)); } catch { /* optional */ } };
  const [input, setInput] = useState('');
  const [message, setMessage] = useState('');
  const fen = useMemo(() => draftFen(draft), [draft]);
  const error = useMemo(() => validateDraft(draft), [draft]);
  const edit = (next: EditorDraft) => {
    if (next === draft || draftFen(next) === fen) return;
    const nextHistory = [...history.slice(0, index + 1), next].slice(-100);
    setHistory(nextHistory); setIndex(nextHistory.length - 1); setMessage('');
  };
  const undo = () => { setIndex(Math.max(0, index - 1)); setSelected(null); };
  const redo = () => { setIndex(Math.min(history.length - 1, index + 1)); setSelected(null); };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); onClose(); }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
    };
    window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key);
  });
  useEffect(() => {
    const prior = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prior; };
  }, []);
  const place = (sq: string) => {
    if (tool === 'move') {
      if (selected && selected !== sq) { edit(moveEditorPiece(draft, selected, sq)); setSelected(null); }
      else setSelected(selected === sq ? null : draft.pieces[sqToIdx(sq)] ? sq : null);
      return;
    }
    const pieces = [...draft.pieces], i = sqToIdx(sq), old = pieces[i];
    pieces[i] = tool === 'erase' || (old?.color === tool.color && old.type === tool.type) ? null : {...tool};
    edit({...draft, pieces});
  };
  const clearSquare = (sq: string) => { const pieces = [...draft.pieces]; pieces[sqToIdx(sq)] = null; edit({...draft, pieces}); setSelected(null); };
  const load = () => {
    const parsed = parseEditorFen(input);
    if (!parsed) { setMessage('FEN 无效或局面不合法；请检查六个字段、王和易位权。'); return; }
    edit(parsed); setSelected(null); setMessage('已载入完整 FEN');
  };
  return <div role="dialog" aria-modal="true" aria-label="局面编辑器" className="editor-overlay fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/70 p-3 backdrop-blur-sm">
    <div style={{ "--editor-font": `${fontSize}px` } as React.CSSProperties} className="editor-card w-full max-w-5xl rounded-2xl bg-zinc-900 p-4 shadow-2xl ring-1 ring-white/10 sm:p-6">
      <header className="editor-title"><div><small>POSITION STUDIO</small><h2 className="text-lg font-bold text-white">自由摆棋 <span>· 局面编辑器</span></h2><p>构造开局、残局或实验局面，保留完整 FEN 信息。</p></div><button onClick={onClose} aria-label="关闭编辑器" className="btn"><Icon name="close" /></button></header>
      <div className="editor-font-control"><label htmlFor="editor-font">编辑器字号</label><select id="editor-font" aria-label="编辑器字号" className="setting-select" value={fontSize} onChange={e => changeFont(Number(e.target.value))}>{[12,14,16,18].map(n => <option key={n} value={n}>{n} px</option>)}</select></div>
      <div className="editor-layout">
        <div className="editor-board-column"><Board pieces={draft.pieces} orientation={flip} selected={selected} onSquareClick={place} onSquareContext={clearSquare} canDrag={sq => tool === 'move' && (!selected || selected === sq)} onPickup={setSelected} onDrop={(from,to) => { edit(moveEditorPiece(draft,from,to)); setSelected(null); }} /><p className="editor-hint">移动模式可拖动或点击两格；选子后点击摆放，再点移除。右键擦除 · 棋盘支持键盘操作。</p>
          <div className="editor-actions"><button className="btn" onClick={undo} disabled={index === 0}>撤销</button><button className="btn" onClick={redo} disabled={index === history.length-1}>重做</button><button className="btn" onClick={() => setFlip(flip === 'w' ? 'b' : 'w')}><Icon name="flip" />翻转</button><button className="btn" onClick={() => { edit(swapEditorColors(draft)); setSelected(null); }}>交换颜色</button><button className="btn" onClick={() => { edit(draftFromFen('8/8/8/8/8/8/8/8 w - - 0 1')); setSelected(null); }}>清空</button></div>
          <div className={`editor-validation ${error ? 'invalid' : 'valid'}`} role="status">{error ? `尚不能开始：${error}` : '局面通过基础合法性检查，可以开始对局'}</div>
        </div>
        <div className="editor-controls">
          <section><h3>棋子工具</h3><div className="editor-actions"><button className="btn" aria-pressed={tool === 'move'} onClick={() => { setTool('move'); setSelected(null); }}>移动棋子</button><button className="btn" aria-pressed={tool === 'erase'} onClick={() => { setTool('erase'); setSelected(null); }}>擦除</button></div>
            {(['w','b'] as Color[]).map(c => <div className="piece-tools editor-pieces" key={c}><span>{c === 'w' ? '白' : '黑'}</span>{TYPES.map(t => { const active = typeof tool === 'object' && tool.color === c && tool.type === t; return <button key={t} type="button" aria-label={`${c === 'w' ? '白' : '黑'}${PIECE_ZH[t]}`} aria-pressed={active} className={`editor-piece ${active ? 'active' : ''}`} onClick={() => { setTool({color:c,type:t}); setSelected(null); }}><PieceImg piece={{color:c,type:t}} className="h-full w-full" /></button>; })}</div>)}
          </section>
          <section><h3>快速布置</h3><select aria-label="预设局面" className="setting-select" value="" onChange={e => { if (e.target.value) { edit(draftFromFen(e.target.value)); setSelected(null); } }}><option value="">选择预设局面…</option>{EDITOR_PRESETS.map(([name,f]) => <option key={name} value={f}>{name}</option>)}</select></section>
          <section className="editor-options"><div><h3>轮到谁走</h3><Seg<Color> value={draft.turn} onChange={turn => edit({...draft,turn})} options={[{v:'w',label:'白方'},{v:'b',label:'黑方'}]} small /></div><div><h3>对局方式</h3><Seg<Settings['side']> value={params.side} onChange={side => update({side})} options={[{v:'w',label:'执白'},{v:'b',label:'执黑'},{v:'r',label:'随机'},{v:'both',label:'双人'},{v:'ai',label:'AI 对战'}]} small /></div></section>
          <section className="editor-engine"><h3>引擎与思考方式</h3>
            {params.side === 'ai' ? <div className="ai-strengths">{(['w','b'] as const).map(color => <label key={color}>{color === 'w' ? '白方' : '黑方'}棋力<StrengthSelect label={`编辑器${color === 'w' ? '白方' : '黑方'} AI 棋力`} value={color === 'w' ? params.aiWhiteLevel : params.aiBlackLevel} onChange={n => update(color === 'w' ? {aiWhiteLevel:n} : {aiBlackLevel:n})} /></label>)}</div> : params.side !== 'both' && <label>对手棋力<StrengthSelect label="编辑器对手棋力" value={params.level} onChange={n => update({level:n})} /></label>}
            {params.side === "ai" ? <AiSideSettings s={params} set={update} editor /> : <>
            <label>棋风<select className="setting-select" aria-label="编辑器引擎棋风" value={params.engineStyle} onChange={e => update({engineStyle:e.target.value as Settings['engineStyle']})}>{ENGINE_STYLES.map(x => <option key={x.value} value={x.value}>{x.label}</option>)}</select></label>
            <label>思考方式<select className="setting-select" aria-label="编辑器思考方式" value={params.humanLike ? 'human' : 'fixed'} onChange={e => update({humanLike:e.target.value === 'human'})}><option value="human">拟人节奏</option><option value="fixed">固定时间</option></select></label>
            {params.humanLike ? <label>棋手节奏<select className="setting-select" aria-label="编辑器棋手节奏" value={params.pace} onChange={e => update({pace:Number(e.target.value)})}>{PACES.map((p,i) => <option value={i} key={i}>{p}</option>)}</select></label> : <label>每步时间<select className="setting-select" aria-label="编辑器每步时间" value={params.fixedMs} onChange={e => update({fixedMs:Number(e.target.value)})}>{FIXED_TIMES.map(t => <option key={t.ms} value={t.ms}>{t.label}</option>)}</select></label>}
            </>}
            <p className="editor-hint">参数可应用到当前对局，不改变棋盘或棋谱；正在思考时会按新参数重新搜索。棋力仅为引擎参数。</p>
            <button className="btn" onClick={() => onApplySettings(params)}>将参数应用到当前对局</button>
          </section>
          <details className="editor-details"><summary>高级规则 · 易位、吃过路兵与回合数</summary><div className="editor-advanced"><div><h3>保留易位权</h3><div className="editor-actions">{([['K','白短'],['Q','白长'],['k','黑短'],['q','黑长']] as const).map(([k,l]) => <label key={k}><input type="checkbox" checked={draft.castle.includes(k)} onChange={e => edit({...draft,castle:e.target.checked ? draft.castle+k : draft.castle.replace(k,'')})} /> {l}</label>)}</div><small>移动王或车后需手动调整；不自动丢弃已有权利。</small></div><label>吃过路兵目标格<select aria-label="吃过路兵目标格" className="setting-select" value={draft.ep} onChange={e => edit({...draft,ep:e.target.value})}><option value="-">无</option>{'abcdefgh'.split('').flatMap(f => [3,6].map(r => <option key={f+r} value={f+r}>{f+r}</option>))}</select></label><label>半回合计数<input aria-label="半回合计数" className="setting-select" type="number" min="0" value={draft.halfmove} onChange={e => edit({...draft,halfmove:e.target.value})} /></label><label>全回合数<input aria-label="全回合数" className="setting-select" type="number" min="1" value={draft.fullmove} onChange={e => edit({...draft,fullmove:e.target.value})} /></label></div></details>
          <section><h3>FEN 导入与导出</h3><div className="editor-fen"><input aria-label="输入 FEN" className="setting-select" placeholder="粘贴完整 FEN（六个字段）" value={input} onChange={e => setInput(e.target.value)} /><button className="btn" onClick={load}>载入</button></div><textarea aria-label="当前 FEN" className="setting-select editor-fen-output" value={fen} readOnly rows={2} /><button className="file-action" onClick={() => { if (!navigator.clipboard?.writeText) { setMessage('无法复制，请手动选中 FEN'); return; } void navigator.clipboard.writeText(fen).then(() => setMessage('FEN 已复制')).catch(() => setMessage('无法复制，请手动选中 FEN')); }}>复制 FEN</button>{message && <p role="status" className="editor-hint">{message}</p>}</section>
          <div className="editor-actions"><button className="editor-apply" disabled={!!error} onClick={() => !error && onApply(fen,params)}><Icon name="play" />从此局面开始</button><button className="btn" onClick={onClose}>取消</button></div>
        </div>
      </div>
    </div>
  </div>;
}
