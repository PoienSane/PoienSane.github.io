import { ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { WORDS, PHRASES, Word, getWord, getPhrase, isPhraseKey, keyId, META, POS_COLOR, POS_SHORT, TIER_NAMES, PTYPE_NAMES, wk, pk, keyLabel, keyGloss } from '../lib/data';
import { useS, toggleFlag, stateOf, STATE_NAMES, relearn, setNote, addToList, newList, receipt, snap, mutate, item, DIM_NAMES, PDIM_NAMES, DAY, haptic, ensure, Session } from '../lib/store';
import { buildMini, buildSpell, startSession, speak, buildFromKeys } from '../lib/engine';
import { Icon, Ring, Btn, Chip, DiffDots, DimDots, FontCard, SpeakBtn, Sent, ReceiptLine, DrawerShell, setUI, openObj, Freq, Hair, Empty, PhraseHead, WordHead, RegLine, MiniCard, batch } from './kit';
import { SessionRunner } from './Session';

/* ---------------- 动作条:收藏 · 稍后 · 清单 · 笔记 · 小练 · ⋯ ---------------- */
export function ObjActions({ k }: { k: string }) {
  const s = useS(); const it = s.items[k] || ({} as any); const [more, setMore] = useState(false); const left = s.settings.hand === 'left';
  const B = ({ n, t, on, f }: { n: string; t: string; on?: boolean; f: () => void }) => <button className={`flex-1 flex flex-col items-center gap-0.5 py-1.5 rounded-xl tap hv ${on ? '' : 'text-sub'}`} style={on ? { color: n.includes('star') ? 'var(--warn)' : 'var(--accent)' } : undefined} onClick={() => { haptic(10); f(); }} aria-label={t} aria-pressed={on}><Icon n={n} s={21} /><span className="text-[11px]">{t}</span></button>;
  return (
    <div className="my-2" style={{ paddingLeft: left ? 0 : 0 }}>
      <div className="flex items-stretch gap-1" style={{ flexDirection: left ? 'row-reverse' : 'row' }}>
        <B n={it.fav ? 'starOn' : 'star'} t="收藏" on={!!it.fav} f={() => toggleFlag(k, 'fav')} />
        <B n={it.later ? 'laterOn' : 'later'} t="稍后" on={!!it.later} f={() => toggleFlag(k, 'later')} />
        <B n="list" t="清单" f={() => setUI({ drawer: { type: 'lists', key: k } })} />
        <B n="note" t="笔记" on={!!it.note} f={() => setUI({ drawer: { type: 'notes', key: k } })} />
        <B n="drill" t="小练" f={() => setUI({ drawer: { type: 'mini', key: k } })} />
        <B n="more" t="更多" on={more} f={() => setMore(!more)} />
      </div>
      {more && (
        <div className="flex flex-wrap gap-1 mt-1 fade-in">
          <Chip onClick={() => setUI({ drawer: { type: 'master', key: k } })}><Icon n="master" s={14} />已掌握</Chip>
          <Chip onClick={() => relearn(k)}><Icon n="relearn" s={14} />重学</Chip>
          <Chip onClick={() => toggleFlag(k, 'hid')}><Icon n="hide" s={14} />{it.hid ? '取消隐藏' : '隐藏'}</Chip>
          <Chip onClick={() => { const patch = snap([k]); mutate((st) => { const x = ensure(st, k); x.later = 1; delete x.hid; }); receipt('已加入今日', { patch, scope: 'act' }); }}><Icon n="plus" s={14} />加入今日</Chip>
          <Chip onClick={() => { navigator.clipboard?.writeText(keyLabel(k)); receipt('已复制', { scope: 'act' }); }}><Icon n="copy" s={14} />复制</Chip>
        </div>
      )}
      <ReceiptLine scope="act" />
    </div>
  );
}
export function mainAction(k: string): { label: string; run: () => void } | null {
  const it = item(k); const st = stateOf(k);
  if (st === 'mastered') return null;
  if (it.sp >= 2 && it.spRecent > 0) return { label: '默写一下', run: () => setUI({ drawer: { type: 'sess', key: k } }) };
  if (st === 'new' || st === 'later') return { label: '加入学习', run: () => { const patch = snap([k]); mutate((s) => { const x = ensure(s, k); x.later = 1; delete x.hid; }); receipt('已加入今日', { patch, scope: 'act' }); } };
  if (it.due <= Date.now()) return { label: '复习它', run: () => setUI({ drawer: { type: 'mini', key: k } }) };
  return { label: '小练', run: () => setUI({ drawer: { type: 'mini', key: k } }) };
}

/* ---------------- 列表行:整行可点 / 行内滑动 / 长按动作带 ---------------- */
export function ObjRow({ k, onOpen, select, picked, onPick, sub, h }: { k: string; onOpen: () => void; select?: boolean; picked?: boolean; onPick?: () => void; sub?: string; h?: number }) {
  const s = useS(); const st = stateOf(k); const ph = isPhraseKey(k); const it = s.items[k];
  const x0 = useRef<number | null>(null); const y0 = useRef(0); const [dx, setDx] = useState(0); const lp = useRef<any>(null); const [band, setBand] = useState(false); const moved = useRef(false); const long = useRef(false);
  const w = ph ? null : getWord(keyId(k));
  const down = (e: React.PointerEvent) => { x0.current = e.clientX; y0.current = e.clientY; moved.current = false; long.current = false; lp.current = setTimeout(() => { long.current = true; setBand(true); haptic(15); }, 300); };
  const move = (e: React.PointerEvent) => { if (x0.current == null) return; const d = e.clientX - x0.current; if (Math.abs(e.clientY - y0.current) > 14 && Math.abs(d) < 14) { clearTimeout(lp.current); x0.current = null; setDx(0); return; } if (Math.abs(d) > 8) { moved.current = true; clearTimeout(lp.current); setDx(Math.max(-140, Math.min(140, d))); } };
  const up = () => {
    clearTimeout(lp.current); const d = dx; x0.current = null; setDx(0);
    if (Math.abs(d) > 100 * 0.4) { const fav = (d > 0) === (s.settings.swipeR === 'fav'); toggleFlag(k, fav ? 'fav' : 'later'); return; }
    if (moved.current || long.current) return;
    if (select) onPick?.(); else onOpen();
  };
  const gloss = ph ? getPhrase(keyId(k)).g : w!.zh;
  return (
    <div style={{ height: band ? undefined : h }}>
      <div className="relative overflow-hidden rounded-[10px]" style={{ height: h }}>
        <div className="absolute inset-0 flex items-center justify-between px-4 text-sm font-semibold" style={{ background: dx > 0 ? 'color-mix(in srgb, var(--warn) 25%, var(--canvas))' : 'color-mix(in srgb, var(--accent) 22%, var(--canvas))' }}><span>{dx > 0 ? '收藏' : ''}</span><span>{dx < 0 ? '稍后' : ''}</span></div>
        <div className="row hv relative select-none" style={{ transform: `translateX(${dx}px)`, transition: dx ? 'none' : 'transform 180ms var(--ease)', background: 'var(--canvas)', height: h, touchAction: 'pan-y', cursor: 'pointer' }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { clearTimeout(lp.current); setDx(0); x0.current = null; }} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter') (select ? onPick?.() : onOpen()); }} aria-label={`${keyLabel(k)} ${gloss}`}>
          {select && <span className="flex-none" style={{ width: 20, height: 20, borderRadius: 6, border: '1.5px solid ' + (picked ? 'var(--accent)' : 'var(--sub)'), background: picked ? 'var(--accent)' : 'transparent', color: 'var(--acc-ink)' }}>{picked && <Icon n="check" s={17} sw={2.4} />}</span>}
          <div className="flex-1 min-w-0"><FontCard k={k} size="list" /></div>
          <div className="text-sub text-[13px] truncate max-w-[42%] f-zh" style={{ fontWeight: 500 }}>{(sub || gloss).slice(0, 10)}</div>
          {it?.fav ? <Icon n="starOn" s={13} c="var(--warn)" /> : null}
          <Ring st={st} s={17} />
          <span className="text-sub opacity-50 text-sm md:hidden">‹</span>
        </div>
      </div>
      {band && (
        <div className="flex flex-wrap gap-1 py-1.5 px-1 fade-in" style={{ background: 'var(--surface)', borderRadius: 10 }}>
          <Chip onClick={() => toggleFlag(k, 'fav')}>收藏</Chip><Chip onClick={() => toggleFlag(k, 'later')}>稍后</Chip><Chip onClick={() => setUI({ drawer: { type: 'lists', key: k } })}>清单</Chip>
          <Chip onClick={() => setUI({ drawer: { type: 'notes', key: k } })}>笔记</Chip><Chip onClick={() => setUI({ drawer: { type: 'mini', key: k } })}>小练</Chip><Chip onClick={() => setUI({ drawer: { type: 'sess', key: k } })}>默写</Chip>
          <Chip onClick={() => { const patch = snap([k]); mutate((st2) => { const x = ensure(st2, k); x.later = 1; }); receipt('已加入今日', { patch, scope: 'act' }); }}>加入今日</Chip>
          <Chip onClick={() => setBand(false)}><Icon n="x" s={12} /></Chip><div className="w-full"><ReceiptLine scope="act" /></div>
        </div>
      )}
    </div>
  );
}

/* ---------------- 折叠行 ---------------- */
function Fold({ id, icon, title, pre, open, onToggle, children, pinned }: { id: string; icon: string; title: string; pre: string; open: boolean; onToggle: () => void; children: ReactNode; pinned?: boolean }) {
  const [menu, setMenu] = useState(false); const lp = useRef<any>(null); const s = useS();
  const hide = () => { mutate((st) => { st.settings.hidden = [...st.settings.hidden, id]; }); receipt('已隐藏此行·设置可恢复', { scope: 'fold' }); };
  const pin = () => { mutate((st) => { st.settings.pinned = pinned ? st.settings.pinned.filter((x) => x !== id) : [...st.settings.pinned, id]; }); receipt(pinned ? '已取消置顶' : '已置顶', { scope: 'fold' }); setMenu(false); };
  void s;
  return (
    <div>
      <button className="row hv" style={{ minHeight: 44 }} aria-expanded={open} onClick={onToggle} onPointerDown={() => { lp.current = setTimeout(() => setMenu(true), 400); }} onPointerUp={() => clearTimeout(lp.current)} onPointerLeave={() => clearTimeout(lp.current)}>
        <Icon n={icon} s={18} c="var(--sub)" /><span className="font-semibold w-12">{title}</span><span className="flex-1 text-sub text-[13px] truncate">{pre}</span>{pinned && <span className="inkdot" />}<Icon n={open ? 'down' : 'chev'} s={16} c="var(--sub)" />
      </button>
      {menu && <div className="flex gap-1 pb-1 fade-in"><Chip onClick={pin}>{pinned ? '取消置顶' : '置顶'}</Chip><Chip onClick={hide}>隐藏</Chip><Chip onClick={() => setMenu(false)}>取消</Chip></div>}
      {open && <div className="pb-3 pl-1 fade-in up">{children}</div>}
      <ReceiptLine scope="fold" />
    </div>
  );
}
function Curve({ S: St }: { S: number }) { const pts = Array.from({ length: 31 }, (_, i) => { const t = i; const r = Math.pow(0.9, t / Math.max(0.3, St || 1)); return `${i * 7},${40 - r * 36}`; }).join(' '); return <svg width="210" height="44" className="block"><polyline points={pts} fill="none" stroke="var(--accent)" strokeWidth="1.8" /><line x1="0" y1="40" x2="210" y2="40" stroke="var(--line)" /></svg>; }
function Stars({ w }: { w: Word }) {
  const near = WORDS.filter((x) => x.id !== w.id && (x.seg.length && w.seg.length && x.seg.some((a) => w.seg.some((b) => a[0] === b[0] && a[1] === 'r' && a[0].length > 2)) || x.w.slice(0, 5) === w.w.slice(0, 5))).slice(0, 8);
  if (!near.length) return null;
  return <svg viewBox="0 0 220 100" width="100%" height="100" role="img" aria-label="关联星座"><g stroke="var(--line)">{near.map((n, i) => { const a = (i / near.length) * Math.PI * 2; return <line key={n.id} x1="110" y1="50" x2={110 + Math.cos(a) * 84} y2={50 + Math.sin(a) * 38} />; })}</g>{near.map((n, i) => { const a = (i / near.length) * Math.PI * 2; const x = 110 + Math.cos(a) * 84, y = 50 + Math.sin(a) * 38; return <g key={n.id} onClick={() => openObj(wk(n.id))} style={{ cursor: 'pointer' }}><circle cx={x} cy={y} r="4" fill={POS_COLOR[n.p]} /><text x={x} y={y + 14} fontSize="9" textAnchor="middle" fill="var(--sub)">{n.w}</text></g>; })}<circle cx="110" cy="50" r="6" fill="var(--accent)" /></svg>;
}

/* ---------------- 词条 ---------------- */
export function WordDetail({ id, embedded }: { id: number; embedded?: boolean }) {
  const s = useS(); const w = getWord(id); const k = wk(id); const it = s.items[k]; const st = stateOf(k);
  const [exi, setExi] = useState(0); const [more, setMore] = useState(true); const [openSet, setOpenSet] = useState<Set<string> | null>(null);
  const [cmini, setCmini] = useState<string | null>(null);
  useEffect(() => { setExi(0); setMore(true); setOpenSet(null); setCmini(null); }, [id]);
  const spErr = (it?.sp || 0) > 0 && (it?.spRecent || 0) > 0;
  const ctx = useMemo(() => {
    let order = ['syn', 'fam', 'write', 'mn', 'spell', 'mem', 'note'];
    if (st === 'new' || st === 'learning') { order = ['spell', ...order.filter((x) => x !== 'spell')]; }
    if (spErr) { order = ['spell', ...order.filter((x) => x !== 'spell')]; }
    else if (it && it.due <= Date.now() && st !== 'new') { order = ['mem', ...order.filter((x) => x !== 'mem')]; }
    if (s.settings.focus === 'writing') order = ['write', ...order.filter((x) => x !== 'write')];
    if (it?.leech) { order = ['mn', ...order.filter((x) => x !== 'mn')]; }
    return { order };
  }, [id, st, spErr, it?.due, it?.leech, s.settings.focus]);
  const exs = w.ex; const ex = exs[exi % exs.length];
  const phr = w.ph.map(getPhrase);
  const nearW = WORDS.filter((x) => x.id !== w.id && x.p === w.p && Math.abs(x.tier - w.tier) <= 1 && x.w[0] === w.w[0] && x.w.length === w.w.length).slice(0, 1);
  const conf = s.confuse.filter((c) => c[0] === id || c[1] === id).map((c) => getWord(c[0] === id ? c[1] : c[0])).slice(0, 2);
  const synW = w.syn.map((x) => WORDS.find((y) => y.w === x)).filter(Boolean) as Word[];
  const folds: Record<string, { icon: string; title: string; pre: string; body: ReactNode }> = {
    syn: { icon: 'list', title: '辨析', pre: `近义 ${w.syn.length} · 易混 ${conf.length + nearW.length}`, body: (
      <div className="space-y-2">
        <div className="flex flex-wrap gap-1.5">{w.syn.map((x) => <Chip key={x} sm onClick={() => { const t = WORDS.find((y) => y.w === x); setCmini(t ? wk(t.id) : null); }}>{x}</Chip>)}{!w.syn.length && <span className="text-sub text-sm">暂无近义词</span>}{w.ant.map((x) => <Chip key={x} sm>≠ {x}</Chip>)}</div>
        {cmini && <MiniCard k={cmini} onClose={() => setCmini(null)} />}
        {synW.length > 0 && <div><div className="text-xs text-sub mb-1">强度谱</div><div className="flex items-center gap-1 text-sm">{[...synW, w].sort((a, b) => a.D - b.D).map((x, i, a) => <span key={x.id} className="flex items-center gap-1"><span className={x.id === w.id ? 'font-semibold uline' : 'text-sub'}>{x.w}</span>{i < a.length - 1 && <span className="text-sub">→</span>}</span>)}</div></div>}
        {(conf.length > 0 || nearW.length > 0) && <div className="grid grid-cols-2 gap-2">{[w, ...(conf.length ? conf : nearW)].slice(0, 2).map((x) => <div key={x.id} className="card p-2"><div className="f-head text-xl">{x.w}</div><div className="f-zh text-sm text-sub">{x.zh}</div></div>)}</div>}
      </div>) },
    fam: { icon: 'map', title: '词族', pre: w.seg.length > 1 ? `词根 ${w.seg.map((x) => x[0]).join('·')}` : '同簇词', body: (
      <div className="space-y-2">{w.seg.length > 1 && <div className="flex items-center gap-1 f-head text-2xl">{w.seg.map((x, i) => <span key={i} style={{ color: x[1] === 'p' ? 'var(--accent)' : x[1] === 'r' ? 'var(--pos-v)' : 'var(--sub)' }}>{x[0]}{i < w.seg.length - 1 && <span className="text-sub text-lg"> + </span>}</span>)}</div>}
        {w.mn && <div className="text-sm text-sub">{w.mn}</div>}<Stars w={w} /></div>) },
    write: { icon: 'write', title: '写作', pre: '弱表达 → 本词', body: <div className="space-y-1.5 text-sm"><div className="f-body">{w.syn[0] ? <><span className="text-sub line-through">{w.syn.find((x) => x.length < w.w.length) || 'good'}</span> → <span className="font-semibold">{w.w}</span></> : <span className="font-semibold">{w.w}</span>}</div><div className="f-body text-sub">{w.p === 'v' ? `Governments should ${w.w} the problem by …` : w.p === 'n' ? `The ${w.w} of X has a direct bearing on Y.` : w.p === 'a' ? `It would be ${w.w} to assume that …` : `${w.w[0].toUpperCase() + w.w.slice(1)}, this trend continues to …`}</div><div className="text-xs text-sub">句型模板</div></div> },
    mn: { icon: 'star', title: '助记', pre: w.mn ? '词源 · 助记' : '构词与联想', body: <div className="space-y-1.5 text-sm"><div>{w.mn || `拆成音节:${w.sy.join(' · ')}`}</div><div className="text-sub">音节与重音:{w.sy.map((x, i) => (i === w.st ? `【${x}】` : x)).join('·')}</div><div className="text-sub">自编助记可写进「笔记」。</div></div> },
    spell: { icon: 'write', title: '拼写', pre: w.sp[0] ? `注意${w.sp[0][3]}` : '无特别易错点', body: (
      <div className="space-y-2"><div className="font-mono text-2xl tracking-wider">{[...w.w].map((c, i) => { const m = w.sp.find((x) => i >= x[0] && i < x[1]); return <span key={i} style={m ? { borderBottom: '2px solid var(--bad)', color: 'var(--bad)' } : undefined}>{c}</span>; })}</div>
        <div className="flex flex-wrap gap-1">{w.sp.map((x, i) => <Chip key={i} sm>{META.spellTypes[x[2]]} · {x[3]}</Chip>)}{it?.sp ? <Chip sm>我写错 {it.sp} 次</Chip> : null}</div>
        <Btn v="s" onClick={() => setUI({ drawer: { type: 'sess', key: k } })}>默写一下</Btn></div>) },
    mem: { icon: 'plan', title: '我的记忆', pre: it && st !== 'new' ? `${STATE_NAMES[st]} · ${it.due > Date.now() ? Math.max(0, Math.round((it.due - Date.now()) / DAY)) + ' 天后' : '已到期'}` : '尚未学习', body: it ? (
      <div className="space-y-2 text-sm"><div className="flex items-center gap-2"><Ring st={st} /> {STATE_NAMES[st]}<span className="text-sub">稳定度 {it.S.toFixed(1)} 天</span></div><div className="flex items-center gap-3"><DimDots dims={it.dims} names={DIM_NAMES} /><span className="text-xs text-sub">{DIM_NAMES.join(' ')}</span></div><Curve S={it.S} /><div className="flex gap-1">{[...(it.h || '')].map((c, i) => <i key={i} className="dot" style={{ width: 9, height: 9, background: c === 'y' ? 'var(--ok)' : 'var(--bad)' }} />)}</div></div>) : <div className="text-sub text-sm">学习后这里显示五维度与遗忘曲线</div> },
    note: { icon: 'note', title: '笔记', pre: `${it?.note ? 1 : 0} 条笔记 · ${s.lists.filter((l) => l.keys.includes(k)).length} 个清单`, body: <div className="space-y-2 text-sm">{it?.note ? <div className="card p-2">{it.note}</div> : <div className="text-sub">还没有笔记</div>}<div className="flex flex-wrap gap-1">{s.lists.filter((l) => l.keys.includes(k)).map((l) => <Chip key={l.id} sm>{l.name}</Chip>)}</div><div className="text-xs text-sub">位置:单元 {w.unit} · {TIER_NAMES[w.tier]}层 · {META.topics[w.topic]}</div><Btn v="s" onClick={() => setUI({ drawer: { type: 'notes', key: k } })}>{it?.note ? '编辑笔记' : '写笔记'}</Btn></div> },
  };
  const foldIsOpen = (id: string) => openSet ? openSet.has(id) : !s.settings.collapse;
  const toggleFold = (id: string) => setOpenSet((current) => {
    const next = current ? new Set(current) : new Set(Object.keys(folds).filter(() => !s.settings.collapse));
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const hiddenIds = s.settings.hidden; const pinned = s.settings.pinned;
  const order = [...ctx.order.filter((x) => pinned.includes(x)), ...ctx.order.filter((x) => !pinned.includes(x))].filter((x) => !hiddenIds.includes(x));
  const top = (
    <>
      <div className="mt-2"><div className="flex items-baseline gap-2"><span className="italic text-[13px] font-semibold" style={{ color: POS_COLOR[w.p], fontFamily: 'var(--f-body)' }}>{POS_SHORT[w.p]}</span><span className="f-zh text-[20px]">{w.zh}</span></div>
        {w.en && <div className="f-body text-sub text-[15px] mt-0.5">{w.en}</div>}
        {w.zhAll.length > 0 && <button className="text-sm text-sub mt-1" onClick={() => setMore(!more)}>{more ? '收起义项' : `另 ${w.zhAll.length} 个义项 ›`}</button>}
        {more && <div className="mt-1 space-y-0.5 fade-in">{w.zhAll.map((z, i) => <div key={i} className="text-sm"><span className="text-sub mr-1.5">{z.p}</span>{z.t}</div>)}</div>}</div>
      <Spell key={w.w} answer={w.w}/>
      <div className="mt-3"><Sent key={exi} en={ex.en} zh={ex.zh} target={w.w} forms={w.forms} g={ex.g} />{exs.length > 1 && <button className="text-sm mt-1 font-medium" style={{ color: 'var(--accent)' }} onClick={() => setExi(exi + 1)}>再看一句</button>}</div>
      <div className="mt-3"><div className="text-xs text-sub mb-1">常搭配</div>
        <div className="flex flex-wrap gap-1.5">{phr.slice(0, 3).map((p) => <button key={p.id} className="chip" style={{ height: 30 }} onClick={() => openObj(pk(p.id))}><Icon n="list" s={13} /><span className="f-body text-ink">{p.p}</span><Ring st={stateOf(pk(p.id))} s={13} /></button>)}
          {!phr.length && <span className="text-sm text-sub f-body">{w.p === 'v' ? `to ${w.w} sth` : w.p === 'n' ? `the ${w.w} of …` : w.p === 'a' ? `a ${w.w} + noun` : `${w.w}, …`}</span>}
          {phr.length > 3 && <Chip onClick={() => { location.hash = `#/lib?seg=phrases&q=anchor:${w.w}`; }}>全部 {phr.length} 条 ›</Chip>}</div></div>
    </>
  );
  const bottom = <div className="hair">{order.map((id2) => <Fold key={id2} id={id2} {...folds[id2]} open={foldIsOpen(id2)} onToggle={() => toggleFold(id2)} pinned={pinned.includes(id2)}>{folds[id2].body}</Fold>)}</div>;
  const act = mainAction(k);
  const core = (
    <>
      <FontCard k={k} size="hero" />
      <div className="mt-1.5"><Freq w={w} /></div>
      <div className="flex items-center gap-1 mt-1 flex-wrap text-sm">
        <span className="text-sub">英</span><span className="f-ipa">/{w.ipa}/</span><SpeakBtn text={w.w} lang="en-GB" label="英音" />
        <span className="text-sub ml-1">美</span><span className="f-ipa">/{w.ipaUS}/</span><SpeakBtn text={w.w} lang="en-US" label="美音" />
        <SpeakBtn text={w.w} slow label="慢速" /><button className="ibtn" aria-label="跟读" onClick={() => followRead(w.w)}><Icon n="mic" s={18} /></button>
      </div>
    </>
  );
  const btn = act && <Btn lg className="w-full" onClick={act.run}>{act.label}</Btn>;
  if (embedded) return <div>{core}{top}<ObjActions k={k} />{bottom}<div className="sticky bottom-0 pt-2 pb-1" style={{ background: 'var(--pop)' }}>{btn}</div></div>;
  return (
    <div className="lg:grid lg:grid-cols-[320px_minmax(0,640px)] lg:gap-10 lg:items-start">
      <div className="lg:sticky lg:top-4">{core}<div className="hidden lg:block mt-3"><ObjActions k={k} />{btn}</div></div>
      <div className="mt-2 lg:mt-0 max-w-[640px]">{top}<div className="lg:hidden"><ObjActions k={k} /></div>{bottom}<div className="lg:hidden pb-24" />
        <div className="lg:hidden fixed left-0 right-0 bottom-0 p-3 safe-b z-20" style={{ background: 'var(--canvas)', borderTop: '1px solid var(--line)' }}><div className="max-w-[720px] mx-auto" style={{ display: 'flex', justifyContent: s.settings.hand === 'left' ? 'flex-start' : 'flex-end' }}>{btn}</div></div></div>
    </div>
  );
}
function followRead(text: string) {
  const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
  speak(text);
  if (!SR) { receipt('此浏览器不支持跟读评分', { scope: 'act' }); return; }
  setTimeout(() => { try { const r = new SR(); r.lang = 'en-GB'; r.onresult = (e: any) => { const t = e.results[0][0].transcript.toLowerCase().trim(); receipt(t.includes(text.toLowerCase()) ? '读得很准' : `听成:${t.slice(0, 8)}`, { scope: 'act' }); }; r.onerror = () => receipt('没听清,再试一次', { scope: 'act' }); r.start(); } catch { /* */ } }, 900);
}

/* ---------------- 短语页(与词条同构) ---------------- */
export function PhraseDetail({ id, embedded }: { id: number; embedded?: boolean }) {
  const s = useS(); const p = getPhrase(id); const k = pk(id); const it = s.items[k]; const st = stateOf(k);
  const [tab, setTab] = useState<'w' | 's'>(p.t === 4 ? 's' : 'w'); const [openSet, setOpenSet] = useState<Set<string> | null>(null);
  useEffect(() => { setTab(p.t === 4 ? 's' : 'w'); setOpenSet(null); }, [id]);
  const anchors = p.anc.concat(p.rel).map(getWord);
  const sim = PHRASES.filter((x) => x.id !== p.id && x.t === p.t && x.tk[0] === p.tk[0] && x.tk.length > 1).slice(0, 3);
  const ex = p.ex[tab === 'w' ? 0 : 1] || p.ex[0];
  const act = mainAction(k);
  const verbForms = p.rl[0] === 'v' ? (() => { const b = p.tk[0]; const w = WORDS.find((x) => x.w === b); return w ? [b, ...w.forms.slice(0, 3)] : [b, b + 's', b + 'ed', b + 'ing']; })() : [];
  const frame = p.t <= 2 ? (p.rl[0] === 'v' ? `Subject + ${p.p.replace(/\bsth\b/, '〔对象〕')}` : `…${p.p}…`) : p.p;
  const folds: Record<string, { icon: string; title: string; pre: string; body: ReactNode }> = {
    up: { icon: 'plan', title: '升级', pre: '弱表达 → 本表达', body: <div className="space-y-1 text-sm f-body"><div><span className="text-sub">✗ </span><span className="line-through text-sub">{p.t === 1 ? 'a lot of / very big' : p.t === 0 ? 'do / make' : 'I think'}</span></div><div><span style={{ color: 'var(--ok)' }}>✓ </span><b className="font-semibold">{p.p}</b></div></div> },
    form: { icon: 'list', title: '变形', pre: verbForms.length ? verbForms.join(' / ') : '固定形式', body: <div className="text-sm f-body">{verbForms.length ? verbForms.join(' · ') : '此表达为固定形式,无需变形。'}</div> },
    mem: { icon: 'plan', title: '我的记忆', pre: it && st !== 'new' ? STATE_NAMES[st] : '尚未学习', body: it ? <div className="space-y-2 text-sm"><div className="flex items-center gap-2"><DimDots dims={it.dims} names={PDIM_NAMES} /><span className="text-xs text-sub">{PDIM_NAMES.join(' ')}</span></div><Curve S={it.S} /></div> : <div className="text-sub text-sm">学习后显示三维点阵</div> },
    note: { icon: 'note', title: '笔记', pre: it?.note ? '1 条笔记' : '无笔记', body: <div className="space-y-2 text-sm">{it?.note ? <div className="card p-2">{it.note}</div> : <div className="text-sub">还没有笔记</div>}<Btn v="s" onClick={() => setUI({ drawer: { type: 'notes', key: k } })}>写笔记</Btn></div> },
  };
  const foldIsOpen = (id: string) => openSet ? openSet.has(id) : !s.settings.collapse;
  const toggleFold = (id: string) => setOpenSet((current) => {
    const next = current ? new Set(current) : new Set(Object.keys(folds).filter(() => !s.settings.collapse));
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const core = <FontCard k={k} size="hero" />;
  const body = (
    <>
      <div className="mt-2 flex items-baseline gap-2"><span className="f-zh text-[20px]">{p.g}</span></div><Spell key={p.p} answer={p.p}/>
      <div className="text-sm text-sub mt-0.5">{PTYPE_NAMES[p.t]} · {TIER_NAMES[p.tier]}层 · 单元 {p.unit}{p.k === 'a' ? ' · 锚定' : ' · 自由'}</div>
      <div className="mt-3"><div className="seg mb-2"><button className={tab === 'w' ? 'on' : ''} onClick={() => setTab('w')}>写作</button><button className={tab === 's' ? 'on' : ''} onClick={() => setTab('s')}>口语</button></div>
        {ex ? <Sent en={ex.en} zh={ex.zh} target={p.tk[0]} forms={p.tk} /> : <div className="text-sm"><div className="f-body">{frame}</div><div className="text-[11px] text-sub mt-0.5">结构示意 · 暂无语料例句</div><SpeakBtn text={p.p} /></div>}</div>
      <div className="mt-3"><div className="text-xs text-sub mb-1">锚词与近义</div><div className="flex flex-wrap gap-1.5">{anchors.map((a) => <Chip key={a.id} onClick={() => openObj(wk(a.id))}><Ring st={stateOf(wk(a.id))} s={12} />{a.w}</Chip>)}{sim.map((x) => <Chip key={x.id} onClick={() => openObj(pk(x.id))}>{x.p}</Chip>)}{!anchors.length && !sim.length && <span className="text-sm text-sub">自由短语,无锚词</span>}</div></div>
      <ObjActions k={k} />
      <div className="hair">{Object.entries(folds).map(([id2, f]) => <Fold key={id2} id={'p' + id2} {...f} open={foldIsOpen(id2)} onToggle={() => toggleFold(id2)}>{f.body}</Fold>)}</div>
    </>
  );
  const btn = act && <Btn lg className="w-full" onClick={act.run}>{act.label}</Btn>;
  if (embedded) return <div>{core}{body}<div className="sticky bottom-0 pt-2" style={{ background: 'var(--pop)' }}>{btn}</div></div>;
  return <div className="lg:grid lg:grid-cols-[320px_minmax(0,640px)] lg:gap-10 lg:items-start"><div className="lg:sticky lg:top-4">{core}<div className="hidden lg:block mt-3">{btn}</div></div><div className="max-w-[640px]">{body}<div className="lg:hidden pb-24" /><div className="lg:hidden fixed left-0 right-0 bottom-0 p-3 safe-b z-20" style={{ background: 'var(--canvas)', borderTop: '1px solid var(--line)' }}><div className="max-w-[720px] mx-auto flex justify-end">{btn}</div></div></div></div>;
}

/* ---------------- L1 抽屉内容 ---------------- */
export function Drawers({ d, onClose }: { d: { type: string; key?: string }; onClose: () => void }) {
  const k = d.key || '';
  if (d.type === 'obj') return <DrawerShell title={<span className="text-sm text-sub">快速详情</span>} onClose={onClose}>{isPhraseKey(k) ? <PhraseDetail id={keyId(k)} embedded /> : <WordDetail id={keyId(k)} embedded />}<Btn v="t" onClick={() => { onClose(); location.hash = (isPhraseKey(k) ? '#/p/' : '#/w/') + keyId(k); }}>完整页 ↗</Btn></DrawerShell>;
  if (d.type === 'notes') return <NotesDrawer k={k} onClose={onClose} />;
  if (d.type === 'lists') return <ListsDrawer keys={k === '__batch' ? batch.keys : [k]} onClose={onClose} />;
  if (d.type === 'mini') return <MiniDrawer k={k} onClose={onClose} />;
  if (d.type === 'sess') return <MiniDrawer k={k} onClose={onClose} spell />;
  if (d.type === 'master') return <MasterDrawer k={k} onClose={onClose} />;
  return null;
}
function NotesDrawer({ k, onClose }: { k: string; onClose: () => void }) {
  const [t, setT] = useState(item(k).note || '');
  return <DrawerShell title={`笔记 · ${keyLabel(k)}`} onClose={onClose}><textarea autoFocus value={t} onChange={(e) => setT(e.target.value)} onFocus={() => setUI({ input: true })} onBlur={() => setUI({ input: false })} placeholder="写下助记、易错点、你的造句…" rows={6} className="w-full rounded-xl p-3 f-body" style={{ background: 'var(--card)', border: '1px solid var(--line)', fontSize: 16 }} /><div className="flex justify-end gap-2 mt-2"><Btn v="s" onClick={onClose}>取消</Btn><Btn onClick={() => { setNote(k, t); receipt(t.trim() ? '笔记已保存·复习时显示' : '笔记已清除', { scope: 'act' }); onClose(); }}>保存</Btn></div></DrawerShell>;
}
export function ListsDrawer({ keys, onClose }: { keys: string[]; onClose: () => void }) {
  const s = useS(); const [name, setName] = useState('');
  return (
    <DrawerShell title="加入清单" onClose={onClose}>
      <div className="hair">{s.lists.filter((l) => !l.sys).map((l) => <button key={l.id} className="row hv" onClick={() => { addToList(l.id, keys); onClose(); }}><Icon n="list" s={18} c="var(--sub)" /><span className="flex-1">{l.name}</span><span className="text-sub text-sm">{l.keys.length}</span></button>)}</div>
      {!s.lists.some((l) => !l.sys) && <p className="text-sub text-sm py-2">还没有手动清单</p>}
      <div className="flex gap-2 mt-3"><input value={name} onChange={(e) => setName(e.target.value)} onFocus={() => setUI({ input: true })} onBlur={() => setUI({ input: false })} placeholder="新清单名称" className="flex-1 rounded-[10px] px-3 h-10" style={{ background: 'var(--card)', border: '1px solid var(--line)' }} maxLength={12} /><Btn disabled={!name.trim()} why="先输入名称" onClick={() => { const id = newList(name.trim(), []); addToList(id, keys); onClose(); }}>新建</Btn></div>
    </DrawerShell>
  );
}
function MiniDrawer({ k, onClose, spell }: { k: string; onClose: () => void; spell?: boolean }) {
  const [ses, setSes] = useState<Session>(() => (spell ? buildSpell(k) : buildMini(k)));
  return <DrawerShell title={`${spell ? '默写' : '小练'} · ${keyLabel(k)}`} onClose={onClose}><SessionRunner ses={ses} setSes={(f: (x: Session) => Session) => setSes((x) => f(x))} embedded onExit={onClose} /></DrawerShell>;
}
function MasterDrawer({ k, onClose }: { k: string; onClose: () => void }) {
  const [ses] = useState<Session>(() => { const b = buildSpell(k); b.tasks[0] = { ...b.tasks[0], qt: isPhraseKey(k) ? 'upgrade' : 'zh2en', hint: 9 }; b.title = '掌握验证'; return b; });
  const [st, setSes] = useState<Session>(ses);
  return <DrawerShell title="一道验证题" onClose={onClose}><p className="text-sm text-sub mb-2">无提示答对,才会进入已掌握。</p><SessionRunner ses={st} setSes={(f: (x: Session) => Session) => setSes((x) => f(x))} embedded onExit={onClose} onDone={(ok: boolean) => { if (ok) { mutate((s) => { const x = ensure(s, k); x.st = 'mastered'; x.S = Math.max(x.S, 30); x.due = Date.now() + 30 * DAY; x.chk = x.due; delete x.leech; }); receipt('已掌握·30天后抽检', { scope: 'act' }); } else receipt('没通过·继续复习', { scope: 'act' }); }} /></DrawerShell>;
}
export { buildFromKeys, startSession, Empty, DiffDots, WordHead, PhraseHead, RegLine, keyGloss, Hair };

function Spell({answer}:{answer:string}){
 const [draft,change]=useState(''),[result,set]=useState('');
 function check(){const norm=(s:string)=>s.trim().toLowerCase().replace(/[‘’]/g,"'").replace(/\s+/g,' ');const x=norm(draft),y=norm(answer);let i=0;while(i<x.length&&x[i]===y[i])i++;set(x===y?'拼写正确！':`从第 ${i+1} 个字符开始不同 · ${i===y.length?'末尾多了内容':i===x.length?'还没写完':'再想想'}`)}
 return <details className="mt-3 card p-3 text-sm"><summary className="cursor-pointer">拼写自测 · 不计入学习进度</summary><div className="flex gap-2 mt-2"><input className="min-w-0 flex-1 rounded-lg px-2" style={{background:'var(--bg)'}} placeholder="试着拼写…" autoComplete="off" spellCheck={false} value={draft} onChange={e=>{change(e.target.value);set('')}} onKeyDown={e=>{e.stopPropagation();if(e.key==='Enter'&&!e.nativeEvent.isComposing)check()}}/><button className="p-2" style={{color:'var(--accent)'}} onClick={check}>检查</button><button onClick={()=>{change('');set('')}}>重来</button></div><div role="status">{result}</div></details>
}
