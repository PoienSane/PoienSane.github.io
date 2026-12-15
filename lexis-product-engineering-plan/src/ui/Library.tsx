import { useEffect, useMemo, useRef, useState } from 'react';
import { WORDS, PHRASES, META, TIER_NAMES, wk, pk, isPhraseKey, keyId, getWord, getPhrase, keyLabel, PTYPE_NAMES, POS_NAMES } from '../lib/data';
import { useS, stateOf, STATE_NAMES, mutate, receipt, snap, ensure, toggleFlag, newList, addToList, rangeN, Item, DAY } from '../lib/store';
import { parseQuery, matchQuery, startSession, buildFromKeys, buildTrain, QKEYS, TRAIN_INFO } from '../lib/engine';
import { Icon, Btn, Chip, Seg, FontCard, Ring, Prog, ReceiptLine, Empty, Label, setUI, openObj, batch } from './kit';
import { ObjRow, ListsDrawer } from './obj';
import { WordDetail, PhraseDetail } from './obj';

type SortKey = 'default' | 'alpha' | 'freq' | 'diff' | 'topic' | 'pos' | 'mastery' | 'err' | 'recent' | 'next' | 'type' | 'reg';
const SORTS: Record<'w' | 'p', [SortKey, string][]> = {
  w: [['default', '单元'], ['alpha', '字母'], ['freq', '频率'], ['diff', '难度'], ['topic', '主题'], ['pos', '词性'], ['mastery', '掌握度'], ['err', '错误次数'], ['recent', '最近学习'], ['next', '下次复习']],
  p: [['default', '单元'], ['alpha', '字母'], ['diff', '难度'], ['type', '类型'], ['reg', '语域'], ['mastery', '掌握度'], ['err', '错误次数'], ['recent', '最近学习'], ['next', '下次复习']],
};
const STATES = [['new', '新词'], ['learning', '学习中'], ['review', '复习'], ['mastered', '已掌握'], ['leech', '顽固'], ['later', '稍后'], ['hid', '隐藏'], ['fav', '收藏']] as const;
type Facets = { st: string[]; tier: number[]; pos: string[]; topic: number[]; ptype: number[]; lv: number[]; cefr: string[]; anch: string[] };
const F0: Facets = { st: [], tier: [], pos: [], topic: [], ptype: [], lv: [], cefr: [], anch: [] };
const tog = <T,>(a: T[], v: T) => (a.includes(v) ? a.filter((x) => x !== v) : [...a, v]);
const mastery = (it?: Item) => (it ? it.dims.reduce((a, b) => a + b, 0) / 5 + (it.st === 'mastered' ? 1 : 0) : -1);

export function Library({ params }: { params: URLSearchParams }) {
  const s = useS(); const seg = (params.get('seg') || 'words') as 'words' | 'phrases' | 'lists' | 'map';
  const setSeg = (v: string) => { location.hash = `#/lib?seg=${v}`; };
  return (
    <div className="max-w-[1200px] mx-auto">
      <div className="flex items-center gap-2 mb-2 flex-wrap"><Seg v={seg} opts={[['words', '词'], ['phrases', '短语'], ['lists', '清单'], ['map', '地图']]} onChange={setSeg} /><span className="text-xs text-sub">{seg === 'words' ? '6000 词' : seg === 'phrases' ? '2400 短语' : seg === 'lists' ? `${s.lists.length} 个清单` : '星图'}</span></div>
      {(seg === 'words' || seg === 'phrases') && <Browser key={seg} kind={seg === 'words' ? 'w' : 'p'} q0={params.get('q') || ''} />}
      {seg === 'lists' && <Lists />}
      {seg === 'map' && <StarMap />}
    </div>
  );
}

/* ---------------- 词/短语浏览(查询 + 分类筛选 + 多方面排序 + 多选) ---------------- */
function Browser({ kind, q0, fixedKeys, title }: { kind: 'w' | 'p'; q0?: string; fixedKeys?: string[]; title?: string }) {
  const s = useS(); const [q, setQ] = useState(q0 || ''); const [f, setF] = useState<Facets>(F0); const [sorts, setSorts] = useState<{ k: SortKey; d: number }[]>([{ k: 'default', d: 1 }]);
  const [view, setView] = useState<'list' | 'card' | 'rel'>('list'); const [sel, setSel] = useState(false); const [picked, setPicked] = useState<string[]>([]); const [showF, setShowF] = useState(false); const [showS, setShowS] = useState(false);
  const [prev, setPrev] = useState<string | null>(null); const [foc, setFoc] = useState(false); const [learnMenu, setLearnMenu] = useState(false); const [scroll, setScroll] = useState(0); const box = useRef<HTMLDivElement>(null);
  const rowH = ({ compact: 32, std: 36, loose: 44 } as any)[s.settings.density] + 8; const [boxH, setBoxH] = useState(560);
  const wide = typeof window !== 'undefined' && window.innerWidth >= 1100;
  useEffect(() => { const f2 = () => { if (box.current) setBoxH(box.current.clientHeight); }; f2(); window.addEventListener('resize', f2); return () => window.removeEventListener('resize', f2); }, []);
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === ' ' && prev && (e.target as HTMLElement).tagName !== 'INPUT') { /* Space 预览 */ } }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [prev]);
  const pq = useMemo(() => parseQuery(q), [q]);
  const base = useMemo(() => fixedKeys || (kind === 'w' ? WORDS.map((w) => wk(w.id)) : PHRASES.map((p) => pk(p.id))), [kind, fixedKeys]);
  const keys = useMemo(() => {
    const out = base.filter((k) => {
      const it = s.items[k]; const st = stateOf(k); const id = keyId(k);
      if (f.st.length && !f.st.some((x) => (x === 'fav' ? !!it?.fav : x === 'hid' ? !!it?.hid : x === 'later' ? !!it?.later : x === 'leech' ? !!it?.leech : (it?.st || 'new') === x && !it?.hid))) return false;
      if (!f.st.includes('hid') && it?.hid && !pq.terms.some((t) => t.k === 'is')) return false;
      if (kind === 'w') { const w = getWord(id); if ((f.tier.length && !f.tier.includes(w.tier)) || (f.pos.length && !f.pos.includes(w.p)) || (f.topic.length && !f.topic.includes(w.topic)) || (f.lv.length && !f.lv.includes(w.lv)) || (f.cefr.length && !f.cefr.includes(w.cefr))) return false; }
      else { const p = getPhrase(id); if ((f.tier.length && !f.tier.includes(p.tier)) || (f.ptype.length && !f.ptype.includes(p.t)) || (f.anch.length && !f.anch.includes(p.k))) return false; }
      void st; return matchQuery(k, pq, s);
    });
    const cmp = (a: string, b: string) => {
      for (const { k: sk, d } of sorts) {
        const ia = keyId(a), ib = keyId(b); const A = s.items[a], B = s.items[b]; let r = 0;
        if (kind === 'w') { const x = getWord(ia), y = getWord(ib); switch (sk) { case 'alpha': r = x.w.localeCompare(y.w); break; case 'freq': r = x.frq - y.frq; break; case 'diff': r = x.D - y.D; break; case 'topic': r = x.topic - y.topic; break; case 'pos': r = x.p.localeCompare(y.p); break; default: r = ia - ib; } }
        else { const x = getPhrase(ia), y = getPhrase(ib); switch (sk) { case 'alpha': r = x.p.localeCompare(y.p); break; case 'diff': r = x.D - y.D; break; case 'type': r = x.t - y.t; break; case 'reg': r = x.rg - y.rg; break; default: r = ia - ib; } }
        if (sk === 'mastery') r = mastery(A) - mastery(B); if (sk === 'err') r = (A?.err || 0) - (B?.err || 0); if (sk === 'recent') r = (A?.last || 0) - (B?.last || 0); if (sk === 'next') r = (A?.due || 9e15) - (B?.due || 9e15);
        if (r) return r * d;
      } return 0;
    };
    return out.sort(cmp);
  }, [base, s.ver, pq, f, sorts, kind]);
  const nFilters = f.st.length + f.tier.length + f.pos.length + f.topic.length + f.ptype.length + f.lv.length + f.cefr.length + f.anch.length;
  const start = Math.max(0, Math.floor(scroll / rowH) - 6); const end = Math.min(keys.length, start + Math.ceil(boxH / rowH) + 12);
  const open = (k: string) => { if (wide) setPrev(k); else location.hash = (isPhraseKey(k) ? '#/p/' : '#/w/') + keyId(k); };
  const sug = useMemo(() => { const last = q.split(/\s+/).pop() || ''; if (!foc) return []; const m = last.match(/^(-?)([a-z]*):?(.*)$/i); if (!last.includes(':')) return QKEYS.filter((x) => x.startsWith(last.toLowerCase())).slice(0, 8).map((x) => x + ':'); const key = last.split(':')[0]; const vals: Record<string, string[]> = { is: ['new', 'learning', 'review', 'mastered', 'leech', 'later'], tier: ['base', 'core', 'adv', 'ext'], pos: ['n', 'v', 'adj', 'adv'], topic: META.topics, type: META.phraseTypes, level: ['plus', 'pro'], fav: ['1'], kind: ['word', 'phrase'], reg: ['spoken', 'formal'], spell: META.spellTypes, due: ['<1', '<7'], errors: ['>0', '>2'], unit: ['1-10', '>60'] }; void m; return (vals[key] || []).filter((v) => v.startsWith(last.split(':')[1] || '')).slice(0, 8).map((v) => `${key}:${v}`); }, [q, foc]);
  const applySug = (x: string) => { const parts = q.split(/\s+/); parts[parts.length - 1] = x; setQ(parts.join(' ') + (x.endsWith(':') ? '' : ' ')); };
  const learn = (m: 'now' | 'today' | 'train', ks: string[]) => {
    setLearnMenu(false);
    if (m === 'now') startSession(buildFromKeys(ks.slice(0, 24)));
    else if (m === 'today') { const patch = snap(ks.slice(0, 60)); mutate((st) => { for (const k of ks.slice(0, 60)) { const x = ensure(st, k); if (x.st === 'new') x.later = 1; } }); receipt(`已加入今日 ${Math.min(60, ks.length)}`, { patch, scope: 'lib' }); }
    else startSession(buildTrain('recall', '弱点', Math.min(30, ks.length), '跟随设置', ks.filter((k) => s.items[k] && s.items[k].st !== 'new').length ? ks.filter((k) => s.items[k] && s.items[k].st !== 'new') : ks));
  };
  const setFlag = (flg: 'fav' | 'later' | 'hid') => { const patch = snap(picked); mutate((st) => { for (const k of picked) { const x = ensure(st, k); x[flg] = 1; if (flg === 'later') delete x.hid; if (flg === 'hid') delete x.later; } }); receipt(`已${flg === 'fav' ? '收藏' : flg === 'later' ? '稍后' : '隐藏'} ${picked.length}`, { patch, scope: 'lib' }); };
  const FacetPanel = (
    <div className="space-y-3 text-sm">
      <div><Label>状态</Label><div className="flex flex-wrap gap-1.5">{STATES.map(([id, l]) => <Chip key={id} sm on={f.st.includes(id)} onClick={() => setF({ ...f, st: tog(f.st, id) })}>{l}</Chip>)}</div></div>
      <div><Label>层级</Label><div className="flex flex-wrap gap-1.5">{TIER_NAMES.map((l, i) => <Chip key={l} sm on={f.tier.includes(i)} onClick={() => setF({ ...f, tier: tog(f.tier, i) })}>{l}</Chip>)}</div></div>
      {kind === 'w' ? <>
        <div><Label>词性</Label><div className="flex flex-wrap gap-1.5">{Object.entries(POS_NAMES).map(([id, l]) => <Chip key={id} sm on={f.pos.includes(id)} onClick={() => setF({ ...f, pos: tog(f.pos, id) })}>{l}</Chip>)}</div></div>
        <div><Label>主题</Label><div className="flex flex-wrap gap-1.5">{META.topics.map((l, i) => <Chip key={l} sm on={f.topic.includes(i)} onClick={() => setF({ ...f, topic: tog(f.topic, i) })}>{l}</Chip>)}</div></div>
        <div><Label>词级 / CEFR</Label><div className="flex flex-wrap gap-1.5">{[['基础', 0], ['增强', 1], ['精品', 2]].map(([l, i]) => <Chip key={l as string} sm on={f.lv.includes(i as number)} onClick={() => setF({ ...f, lv: tog(f.lv, i as number) })}>{l}</Chip>)}{['B2', 'C1', 'C2'].map((l) => <Chip key={l} sm on={f.cefr.includes(l)} onClick={() => setF({ ...f, cefr: tog(f.cefr, l) })}>{l}</Chip>)}</div></div>
      </> : <>
        <div><Label>类型</Label><div className="flex flex-wrap gap-1.5">{PTYPE_NAMES.map((l, i) => <Chip key={l} sm on={f.ptype.includes(i)} onClick={() => setF({ ...f, ptype: tog(f.ptype, i) })}>{l}</Chip>)}</div></div>
        <div><Label>关系</Label><div className="flex flex-wrap gap-1.5">{[['a', '锚定'], ['f', '自由']].map(([i, l]) => <Chip key={i} sm on={f.anch.includes(i)} onClick={() => setF({ ...f, anch: tog(f.anch, i) })}>{l}</Chip>)}</div></div>
      </>}
      {nFilters > 0 && <Btn v="t" onClick={() => setF(F0)}>清除筛选</Btn>}
    </div>
  );
  const header = sel ? (
    <div className="flex items-center gap-1 flex-wrap py-1 px-1 rounded-xl fade-in" style={{ background: 'var(--accsoft)' }}>
      <span className="font-semibold text-sm px-2" style={{ color: 'var(--accent)' }}>已选 {picked.length}</span>
      <Btn v="t" onClick={() => setPicked(picked.length === keys.length ? [] : [...keys])}>{picked.length === keys.length ? '全不选' : '全选'}</Btn>
      <Btn v="t" disabled={!picked.length} why="先选几项" onClick={() => setFlag('fav')}>收藏</Btn><Btn v="t" disabled={!picked.length} why="先选几项" onClick={() => setFlag('later')}>稍后</Btn>
      <Btn v="t" disabled={!picked.length} why="先选几项" onClick={() => { batch.keys = picked; setUI({ drawer: { type: 'lists', key: '__batch' } }); }}>清单</Btn><Btn v="t" disabled={!picked.length} why="先选几项" onClick={() => setFlag('hid')}>隐藏</Btn>
      <span className="relative"><Btn disabled={!picked.length} why="先选几项" onClick={() => setLearnMenu(!learnMenu)}>学这些 ▾</Btn></span>
      <Btn v="t" onClick={() => { setSel(false); setPicked([]); }}>取消</Btn>
      {learnMenu && <div className="w-full flex gap-1.5 pt-1 fade-in"><Chip on onClick={() => learn('now', picked)}>现在学</Chip><Chip on onClick={() => learn('today', picked)}>加入今日</Chip><Chip on onClick={() => learn('train', picked)}>训练</Chip></div>}
    </div>
  ) : (
    <div className="flex items-center gap-1.5 flex-wrap">
      <div className="flex-1 min-w-[180px] relative"><div className="flex items-center gap-2 h-10 rounded-[10px] px-3" style={{ background: 'var(--card)', border: `1px solid ${foc ? 'var(--accent)' : 'var(--line)'}` }}><span className="text-accent f-mono" style={{ color: 'var(--accent)' }}>›</span><input value={q} onChange={(e) => setQ(e.target.value)} onFocus={() => { setFoc(true); setUI({ input: true }); }} onBlur={() => setTimeout(() => { setFoc(false); setUI({ input: false }); }, 150)} placeholder={kind === 'w' ? '搜词或 is:new topic:环境 tier:core' : '搜短语或 type:固定搭配 anchor:mitigate'} className="flex-1 bg-transparent min-w-0 outline-none" aria-label="查询" />{q && <button className="ibtn" style={{ width: 24, height: 24 }} aria-label="清空" onClick={() => setQ('')}><Icon n="x" s={14} /></button>}<span className="kbd hidden md:inline-flex">/</span></div>
        {pq.terms.some((t) => t.bad) && <div className="flex gap-1 mt-1">{pq.terms.filter((t) => t.bad).map((t, i) => <Chip key={i} sm><span style={{ color: 'var(--bad)' }}>{t.k}: 语法不完整</span></Chip>)}</div>}
        {sug.length > 0 && <div className="flex flex-wrap gap-1 mt-1 fade-in">{sug.map((x) => <Chip key={x} sm onClick={() => applySug(x)}>{x}</Chip>)}</div>}</div>
      <Btn v="s" onClick={() => setShowF(!showF)}><Icon n="filter" s={16} />筛选{nFilters ? ` ${nFilters}` : ''}</Btn>
      <Btn v="s" onClick={() => setShowS(!showS)}><Icon n="sort" s={16} />排序{sorts.length > 1 || sorts[0].k !== 'default' ? ' ·' : ''}</Btn>
      <Btn v="s" onClick={() => setSel(true)}>选择</Btn>
    </div>
  );
  const row = (k: string) => <ObjRow key={k} k={k} h={rowH - 4} select={sel} picked={picked.includes(k)} onPick={() => setPicked(tog(picked, k))} onOpen={() => open(k)} sub={kind === 'p' ? undefined : undefined} />;
  return (
    <div className="space-y-2">
      {title && <div className="font-semibold">{title}</div>}
      {header}
      {showS && (
        <div className="card p-2.5 space-y-2 fade-in"><Label>排序(可叠加,最多 3 项,先后为优先级)</Label>
          <div className="flex flex-wrap gap-1.5">{SORTS[kind].map(([id, l]) => { const idx = sorts.findIndex((x) => x.k === id); const on = idx >= 0; return <Chip key={id} sm on={on} onClick={() => { if (on) { const cur = sorts[idx]; if (cur.d === 1) setSorts(sorts.map((x, i) => (i === idx ? { ...x, d: -1 } : x))); else setSorts(sorts.length > 1 ? sorts.filter((_, i) => i !== idx) : [{ k: 'default', d: 1 }]); } else setSorts([...sorts.filter((x) => x.k !== 'default'), { k: id, d: 1 }].slice(-3)); }}>{on ? `${idx + 1}. ` : ''}{l}{on ? (sorts[idx].d === 1 ? ' ↑' : ' ↓') : ''}</Chip>; })}</div>
          <div className="text-xs text-sub">点击加入排序 → 再点切换降序 → 再点移除</div></div>)}
      <div className={wide ? 'grid gap-4' : ''} style={wide ? { gridTemplateColumns: `${showF ? '240px ' : ''}minmax(0,1fr) ${prev ? '400px' : ''}` } : undefined}>
        {showF && (wide ? <div className="scroll pr-1" style={{ maxHeight: 'calc(100vh - 220px)' }}>{FacetPanel}</div> : <div className="card p-3 fade-in">{FacetPanel}</div>)}
        <div>
          <div className="flex items-center gap-2 py-1 text-sm text-sub flex-wrap"><span><b className="text-ink">{keys.length}</b> 项{!fixedKeys && keys.length < base.length ? ` / ${base.length}` : ''}</span><span className="flex-1" />
            <Seg v={view} opts={[['list', '列表'], ['card', '卡片'], ['rel', '关联']]} onChange={setView} cls="" />
            {keys.length > 0 && !sel && <span className="relative"><Btn v="s" onClick={() => setLearnMenu(!learnMenu)}>学这些 ▾</Btn></span>}
            {keys.length > 0 && !sel && <Btn v="t" onClick={() => { const id = newList(q.trim() || (title || '查询结果'), keys.slice(0, 600), q.trim() || undefined); receipt('已存为清单', { link: '#/lib?seg=lists', scope: 'lib' }); void id; }}>存为清单</Btn>}</div>
          {learnMenu && !sel && <div className="flex gap-1.5 pb-1 fade-in"><Chip on onClick={() => learn('now', keys)}>现在学</Chip><Chip on onClick={() => learn('today', keys)}>加入今日</Chip><Chip on onClick={() => learn('train', keys)}>训练</Chip><Chip onClick={() => setLearnMenu(false)}>收起</Chip></div>}
          <ReceiptLine scope="lib" />
          {keys.length === 0 ? <Empty icon="filter" text="没有匹配" action="按此条件存为清单" onAction={() => { newList(q.trim() || '空清单', [], q.trim() || undefined); receipt('已存为智能清单', { link: '#/lib?seg=lists', scope: 'lib' }); }} /> :
            view === 'list' ? (
              <div ref={box} className="scroll" style={{ height: 'calc(100vh - 300px)', minHeight: 320 }} onScroll={(e) => setScroll((e.target as HTMLElement).scrollTop)}>
                <div style={{ height: start * rowH }} />{keys.slice(start, end).map(row)}<div style={{ height: Math.max(0, (keys.length - end) * rowH) }} />
              </div>
            ) : view === 'card' ? (
              <div ref={box} className="scroll grid grid-cols-2 md:grid-cols-3 gap-2" style={{ maxHeight: 'calc(100vh - 300px)' }}>{keys.slice(0, 120).map((k) => <div key={k} onClick={() => open(k)}><FontCard k={k} size="card" onClick={() => open(k)} dblFav /></div>)}{keys.length > 120 && <div className="col-span-full text-center text-sm text-sub py-2">只显示前 120 项,请缩小范围</div>}</div>
            ) : (
              <div ref={box} className="scroll space-y-1.5" style={{ maxHeight: 'calc(100vh - 300px)' }}>{keys.slice(0, 60).map((k) => { const ph = isPhraseKey(k); const w = ph ? null : getWord(keyId(k)); const p = ph ? getPhrase(keyId(k)) : null; const rel = ph ? [...p!.anc, ...p!.rel].map((a) => wk(a)) : [...w!.ph.map((x) => pk(x))]; const syn = w ? w.syn.slice(0, 4) : []; return <div key={k} className="card p-2.5 space-y-1.5"><div className="flex items-center gap-2"><button className="flex-1 text-left" onClick={() => open(k)}><FontCard k={k} size="list" /></button><Ring st={stateOf(k)} s={16} /></div><div className="flex flex-wrap gap-1">{syn.map((x) => <Chip key={x} sm>≈ {x}</Chip>)}{rel.slice(0, 4).map((r) => <Chip key={r} sm onClick={() => openObj(r)}><Icon n="list" s={11} />{keyLabel(r)}</Chip>)}{!syn.length && !rel.length && <span className="text-xs text-sub">暂无关联</span>}</div></div>; })}</div>
            )}
        </div>
        {wide && prev && <div className="card p-3 scroll relative" style={{ maxHeight: 'calc(100vh - 220px)' }}><button className="ibtn absolute top-2 right-2" onClick={() => setPrev(null)} aria-label="关闭预览"><Icon n="x" s={16} /></button>{isPhraseKey(prev) ? <PhraseDetail id={keyId(prev)} embedded /> : <WordDetail id={keyId(prev)} embedded />}<Btn v="t" onClick={() => (location.hash = (isPhraseKey(prev) ? '#/p/' : '#/w/') + keyId(prev))}>完整页 ↗</Btn></div>}
      </div>
      {sel && <BatchLists keys={picked} />}
    </div>
  );
}
function BatchLists({ keys }: { keys: string[] }) {
  const ui = typeof window !== 'undefined' ? null : null; void ui; void keys; return null;
}

/* ---------------- 清单 ---------------- */
function Lists() {
  const s = useS(); const [open, setOpen] = useState<string>(''); const [name, setName] = useState('');
  const l = s.lists.find((x) => x.id === open);
  if (l) {
    const keys = l.smart ? [...WORDS.map((w) => wk(w.id)), ...PHRASES.map((p) => pk(p.id))].filter((k) => matchQuery(k, parseQuery(l.smart!), s)).slice(0, 500) : l.keys;
    return (
      <div className="space-y-2">
        <div className="flex items-center gap-2"><Btn v="t" onClick={() => setOpen('')}><Icon n="back" s={16} />清单</Btn><div className="font-semibold flex-1">{l.name} · {keys.length}</div>
          {!l.sys && <Btn v="t" onClick={() => { if (confirm('删除这个清单?(清单内的词不受影响)')) { const patch = snap([]); mutate((st) => { st.lists = st.lists.filter((x) => x.id !== l.id); }); setOpen(''); receipt('已删除清单', { patch, scope: 'lib' }); } }}>删除</Btn>}</div>
        <div className="card p-2.5 flex items-center gap-2 flex-wrap"><span className="text-sm text-sub">现在学 ▾</span><Chip on sm onClick={() => startSession(buildFromKeys(keys.slice(0, 24), l.name))}>现在学</Chip><Chip sm onClick={() => { const patch = snap(keys); mutate((st) => { for (const k of keys.slice(0, 60)) { const x = ensure(st, k); if (x.st === 'new') x.later = 1; } }); receipt('已加入今日', { patch, scope: 'lib' }); }}>加入今日</Chip>
          {!l.smart && <><span className="text-sm text-sub ml-2">每日带</span>{[0, 5, 10, 20].map((n) => <Chip key={n} sm on={(l.daily || 0) === n} onClick={() => { mutate((st) => { const x = st.lists.find((z) => z.id === l.id); if (x) x.daily = n; }); receipt(n ? `每日带 ${n} 个入计划` : '已取消每日带入', { scope: 'lib' }); }}>{n || '关'}</Chip>)}</>}</div>
        <ReceiptLine scope="lib" />
        {keys.length ? <div>{keys.slice(0, 300).map((k) => <ObjRow key={k} k={k} h={42} onOpen={() => (location.hash = (isPhraseKey(k) ? '#/p/' : '#/w/') + keyId(k))} />)}</div> : <Empty icon="list" text="清单还是空的" action="去词库挑词" onAction={() => (location.hash = '#/lib?seg=words')} />}
      </div>
    );
  }
  return (
    <div className="space-y-3 max-w-[720px]">
      <div className="card px-3 hair">{s.lists.map((x) => <button key={x.id} className="row hv" style={{ minHeight: 48 }} onClick={() => setOpen(x.id)}><Icon n={x.sys ? 'later' : 'list'} c="var(--sub)" /><div className="flex-1"><div className="font-medium">{x.name}</div><div className="text-xs text-sub">{x.sys ? (x.smart ? '智能清单 · 自动更新' : '系统清单') : x.smart ? '智能清单 · ' + x.smart : '手动清单'}</div></div><span className="text-sm text-sub">{x.smart ? '' : x.keys.length}</span><Icon n="chev" s={16} c="var(--sub)" /></button>)}</div>
      <div className="flex gap-2"><input value={name} onChange={(e) => setName(e.target.value)} placeholder="新清单名称" maxLength={12} className="flex-1 h-10 rounded-[10px] px-3" style={{ background: 'var(--card)', border: '1px solid var(--line)' }} /><Btn disabled={!name.trim()} why="先输入名称" onClick={() => { newList(name.trim()); setName(''); }}>新建</Btn></div>
    </div>
  );
}

/* ---------------- 地图(星图):词 / 短语 / 单元 ---------------- */
const SC: Record<string, string> = { new: '#5d6877', learning: '#4C8DFF', review: '#D29922', mastered: '#A371F7', leech: '#F85149', hid: '#3a414c', later: '#2BC4D9' };
function StarMap() {
  const s = useS(); const mob = typeof window !== 'undefined' && window.innerWidth < 768;
  const [mode, setMode] = useState<'w' | 'p' | 'u'>(mob ? 'u' : 'w'); const [zoom, setZoom] = useState(1); const [topic, setTopic] = useState(-1);
  const [selK, setSelK] = useState<string[]>([]); const [menu, setMenu] = useState(false);
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 flex-wrap"><Seg v={mode} opts={[['w', '词 6000'], ['p', '短语 2400'], ['u', '单元 120']]} onChange={(m) => { setMode(m); setSelK([]); }} />
        {mode !== 'u' && <Seg v={String(zoom) as any} opts={[['0', '小'], ['1', '中'], ['2', '大']]} onChange={(z) => setZoom(+z)} />}
        <span className="flex-1" />{selK.length > 0 && <><span className="text-sm text-sub">框选 {selK.length}</span><span className="relative"><Btn onClick={() => setMenu(!menu)}>学这些 ▾</Btn></span></>}</div>
      {menu && selK.length > 0 && <div className="flex gap-1.5 fade-in"><Chip on onClick={() => startSession(buildFromKeys(selK.slice(0, 24)))}>现在学</Chip><Chip on onClick={() => { const patch = snap(selK); mutate((st) => { for (const k of selK.slice(0, 80)) { const x = ensure(st, k); if (x.st === 'new') x.later = 1; } }); receipt('已加入今日', { patch, scope: 'map' }); setMenu(false); }}>加入今日</Chip><Chip on onClick={() => startSession(buildTrain('recall', '弱点', 20, '跟随设置', selK.filter((k) => s.items[k]?.st && s.items[k].st !== 'new').length ? selK.filter((k) => s.items[k] && s.items[k].st !== 'new') : selK))}>训练</Chip><Chip onClick={() => { newList('地图选区', selK); receipt('已存为清单', { scope: 'map' }); }}>存为清单</Chip></div>}
      <ReceiptLine scope="map" />
      {mode === 'w' && <div className="flex flex-wrap gap-1"><Chip sm on={topic < 0} onClick={() => setTopic(-1)}>全部主题</Chip>{META.topics.map((t, i) => <Chip key={t} sm on={topic === i} onClick={() => setTopic(topic === i ? -1 : i)}>{t}</Chip>)}</div>}
      {mode === 'u' ? <UnitView /> : <MapCanvas mode={mode} zoom={zoom} topic={topic} onSel={setSelK} />}
      <div className="flex flex-wrap gap-3 text-xs text-sub">{(['new', 'learning', 'review', 'mastered', 'leech', 'later'] as const).map((k) => <span key={k} className="inline-flex items-center gap-1"><i className="dot" style={{ background: SC[k] }} />{STATE_NAMES[k]}</span>)}<span>虚线 = 目标 {s.plan.target} 边界</span></div>
    </div>
  );
}
function UnitView() {
  const s = useS(); const rn = rangeN(s.plan);
  const rows = Array.from({ length: 120 }, (_, i) => { const u = i + 1; const w0 = (u - 1) * 50 + 1; let lw = 0; for (let id = w0; id < w0 + 50; id++) if (s.items[wk(id)] && s.items[wk(id)].st !== 'new') lw++; let lp = 0, np = 0; for (const p of PHRASES) if (p.unit === u) { np++; if (s.items[pk(p.id)] && s.items[pk(p.id)].st !== 'new') lp++; } return { u, lw, lp, np, tier: WORDS[w0 - 1].tier, out: w0 > rn.w }; });
  return <div className="card px-2 py-1 scroll" style={{ maxHeight: 'calc(100vh - 280px)' }}>{rows.map((r, i) => <div key={r.u}>{(i === 0 || rows[i - 1].tier !== r.tier) && <div className="text-xs font-semibold text-sub pt-2 pb-1">{TIER_NAMES[r.tier]}层</div>}<button className="row hv" style={{ minHeight: 36, opacity: r.out ? 0.5 : 1 }} onClick={() => { location.hash = `#/lib?seg=words&q=unit:${r.u}`; }}><span className="w-10 text-sm font-mono text-sub">U{r.u}</span><div className="flex-1 space-y-1"><Prog v={r.lw / 50} h={3} /><Prog v={r.np ? r.lp / r.np : 0} h={3} c="var(--pos-v)" /></div><span className="text-xs text-sub w-20 text-right">{r.lw}/50 · {r.lp}/{r.np}</span></button></div>)}</div>;
}
function MapCanvas({ mode, zoom, topic, onSel }: { mode: 'w' | 'p'; zoom: number; topic: number; onSel: (k: string[]) => void }) {
  const s = useS(); const ref = useRef<HTMLCanvasElement>(null); const wrap = useRef<HTMLDivElement>(null); const [W, setW] = useState(800);
  const ds = [4, 6, 8][zoom]; const rn = rangeN(s.plan); const drag = useRef<{ x: number; y: number; x2: number; y2: number } | null>(null); const [, force] = useState(0);
  useEffect(() => { const f = () => wrap.current && setW(wrap.current.clientWidth); f(); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f); }, []);
  // 布局
  const lay = useMemo(() => {
    const out: { x: number; y: number; k: string }[] = []; const bw = 10 * ds + 12; const perRow = Math.max(1, Math.floor((W - 4) / bw)); let H2 = 0; const heads: { y: number; t: string }[] = [];
    if (mode === 'w') { const bh = 5 * ds + 12; for (let u = 0; u < 120; u++) { const r = Math.floor(u / perRow), c = u % perRow; if (u % perRow === 0 || true) { } for (let j = 0; j < 50; j++) { const id = u * 50 + j + 1; out.push({ x: c * bw + (j % 10) * ds + 2, y: r * bh + Math.floor(j / 10) * ds + 16, k: wk(id) }); } H2 = (r + 1) * bh + 16; } for (let t = 0; t < 4; t++) { const u0 = [0, 30, 70, 104][t]; heads.push({ y: Math.floor(u0 / perRow) * bh + 11, t: TIER_NAMES[t] + '层' }); } }
    else { const types = [0, 1, 2, 3, 4, 5]; let y = 16; const cols = Math.max(1, Math.floor((W - 4) / (ds + 2))); for (const t of types) { const ps = PHRASES.filter((p) => p.t === t); heads.push({ y: y - 4, t: PTYPE_NAMES[t] }); ps.forEach((p, i) => out.push({ x: (i % cols) * (ds + 2) + 2, y: y + Math.floor(i / cols) * (ds + 2) + 6, k: pk(p.id) })); y += Math.ceil(ps.length / cols) * (ds + 2) + 26; } H2 = y; }
    return { out, H: H2, heads, perRow, bw };
  }, [mode, ds, W]);
  const pos = useMemo(() => { const m = new Map<string, { x: number; y: number }>(); lay.out.forEach((d) => m.set(d.k, d)); return m; }, [lay]);
  const [selSet, setSelSet] = useState<Set<string>>(new Set());
  useEffect(() => {
    const cv = ref.current; if (!cv) return; const dpr = window.devicePixelRatio || 1; cv.width = W * dpr; cv.height = lay.H * dpr; cv.style.width = W + 'px'; cv.style.height = lay.H + 'px';
    const g = cv.getContext('2d'); if (!g) return; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, lay.H);
    g.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--sub') || '#888'; g.font = '600 11px Inter, sans-serif'; lay.heads.forEach((h) => g.fillText(h.t, 2, h.y));
    // 学过短语在锚词点之间连线
    if (mode === 'w') { g.strokeStyle = 'rgba(76,141,255,.35)'; g.lineWidth = 0.7; for (const p of PHRASES) { if (p.anc.length < 2) continue; const it = s.items[pk(p.id)]; if (!it || it.st === 'new') continue; const a = pos.get(wk(p.anc[0])), b = pos.get(wk(p.anc[1])); if (a && b) { g.beginPath(); g.moveTo(a.x + ds / 2, a.y + ds / 2); g.lineTo(b.x + ds / 2, b.y + ds / 2); g.stroke(); } } }
    const r = mode === 'w' ? rn.w : rn.p;
    for (const d of lay.out) {
      const id = keyId(d.k); const st = stateOf(d.k); const out = id > r; let dim = out ? 0.35 : 1;
      if (mode === 'w' && topic >= 0 && getWord(id).topic !== topic) dim = 0.12;
      g.globalAlpha = dim; g.fillStyle = SC[st] || SC.new; const sz = ds - (zoom === 0 ? 1 : 2);
      if (mode === 'w') { g.beginPath(); g.arc(d.x + ds / 2, d.y + ds / 2, sz / 2, 0, 7); g.fill(); } else { g.beginPath(); (g as any).roundRect ? (g as any).roundRect(d.x, d.y, sz, sz, 2) : g.rect(d.x, d.y, sz, sz); g.fill(); }
      if (selSet.has(d.k)) { g.globalAlpha = 1; g.strokeStyle = '#fff'; g.lineWidth = 1; g.strokeRect(d.x - 1, d.y - 1, ds, ds); }
    }
    g.globalAlpha = 1;
    // 目标边界虚线
    const first = lay.out.find((d) => keyId(d.k) > r); if (first && mode === 'w') { g.setLineDash([4, 3]); g.strokeStyle = '#D29922'; g.beginPath(); g.moveTo(first.x - 3, first.y - 4); g.lineTo(first.x - 3, first.y + 5 * ds + 2); g.stroke(); g.setLineDash([]); }
    // 暂存组强调色虚线环
    const ses = s.session; if (ses) { const ks = ses.tasks.filter((t) => t.kind === 'card').map((t) => t.key); g.setLineDash([2, 2]); g.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue('--accent'); ks.forEach((k) => { const d = pos.get(k); if (d) { g.beginPath(); g.arc(d.x + ds / 2, d.y + ds / 2, ds, 0, 7); g.stroke(); } }); g.setLineDash([]); }
    if (drag.current) { const { x, y, x2, y2 } = drag.current; g.strokeStyle = '#4C8DFF'; g.fillStyle = 'rgba(76,141,255,.12)'; g.fillRect(Math.min(x, x2), Math.min(y, y2), Math.abs(x2 - x), Math.abs(y2 - y)); g.strokeRect(Math.min(x, x2), Math.min(y, y2), Math.abs(x2 - x), Math.abs(y2 - y)); }
  });
  const at = (e: React.PointerEvent) => { const r = ref.current!.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const down = (e: React.PointerEvent) => { const p = at(e); drag.current = { x: p.x, y: p.y, x2: p.x, y2: p.y }; (e.target as any).setPointerCapture?.(e.pointerId); };
  const move = (e: React.PointerEvent) => { if (!drag.current) return; const p = at(e); drag.current.x2 = p.x; drag.current.y2 = p.y; force((n) => n + 1); };
  const up = () => {
    const d = drag.current; drag.current = null; if (!d) return;
    if (Math.abs(d.x2 - d.x) < 5 && Math.abs(d.y2 - d.y) < 5) { const hit = lay.out.find((o) => d.x >= o.x - 1 && d.x <= o.x + ds + 1 && d.y >= o.y - 1 && d.y <= o.y + ds + 1); if (hit) openObj(hit.k); setSelSet(new Set()); onSel([]); force((n) => n + 1); return; }
    const x1 = Math.min(d.x, d.x2), x2 = Math.max(d.x, d.x2), y1 = Math.min(d.y, d.y2), y2 = Math.max(d.y, d.y2);
    const ks = lay.out.filter((o) => o.x >= x1 - ds && o.x <= x2 && o.y >= y1 - ds && o.y <= y2 && (mode !== 'w' || topic < 0 || getWord(keyId(o.k)).topic === topic)).map((o) => o.k);
    setSelSet(new Set(ks)); onSel(ks.slice(0, 600));
  };
  return <div ref={wrap} className="card p-2 scroll" style={{ maxHeight: 'calc(100vh - 300px)' }}><canvas ref={ref} onPointerDown={down} onPointerMove={move} onPointerUp={up} style={{ touchAction: 'none', cursor: 'crosshair', display: 'block' }} aria-label="星图" /></div>;
}
export { ListsDrawer, addToList, toggleFlag, DAY, TRAIN_INFO };
