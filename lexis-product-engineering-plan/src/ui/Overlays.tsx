import { useEffect, useMemo, useRef, useState } from 'react';
import { WORDS, PHRASES, META, wk, pk, getWord, getPhrase, keyId, isPhraseKey, TIER_NAMES } from '../lib/data';
import { useS, mutate, receipt, snap, ensure, toggleFlag, stateOf, STATE_NAMES, getS, DAY, Plan, applyPatch, flag } from '../lib/store';
import { nextAction, planCalc, startSession, buildFromKeys, buildTrain, buildReview, buildLearn, buildPlacement, examDays, weakSpots, scopeKeys, parseQuery, matchQuery, estMinutes } from '../lib/engine';
import { runAction } from './pages1';
import { Icon, Btn, Chip, Seg, FontCard, Ring, Label, setUI, useUI, openObj, ReceiptLine, BigRing } from './kit';

type Res = { id: string; kind: string; label: string; sub?: string; k?: string; run: () => void; preview?: string; alt?: { l: string; run: () => void }[] };
const PAGES: [string, string, string][] = [['今日', '#/', 'today'], ['词库', '#/lib?seg=words', 'lib'], ['短语', '#/lib?seg=phrases', 'lib'], ['地图', '#/lib?seg=map', 'map'], ['清单', '#/lib?seg=lists', 'list'], ['训练', '#/train', 'train'], ['计划', '#/plan', 'plan'], ['设置', '#/settings', 'settings']];
const SETS: [string, string][] = [['主题', 'theme'], ['强调色', 'accent'], ['字体包', 'font'], ['每日新词', 'daily'], ['保持率', 'retention'], ['学习内默写', 'spell'], ['单手模式', 'hand'], ['导入导出', 'data']];
const PARAM_GUIDE: [string, string][] = [['每日新词 25', '调整每日新词量'], ['考试 6月15日', '设置考试日期并查看倒计时'], ['学 is:new topic:环境', '按筛选条件开始学习'], ['默写 错题', '默写近 7 天错词'], ['侧重 写作', '可选：写作、口语、均衡']];
const QUERY_GUIDE: [string, string][] = [
  ['is:new', '状态：new / learning / review / mastered / leech / later / hidden'], ['kind:phrase', '对象类型：phrase 或 word'],
  ['pos:n', '词性：n / v / adj / adv'], ['topic:环境', '按主题筛选'], ['tier:adv', '词库层级：base / core / adv / ext'],
  ['unit:1-5', '单元编号或范围'], ['level:pro', '词条级别：pro / plus'], ['freq:<1000', '词频比较：<、>、<=、>='],
  ['due:<=3', '到期时间（天）'], ['errors:>=2', '错题次数'], ['stability:<2', '记忆稳定度'], ['cause:拼写', '按记录的错因筛选'],
  ['list:清单名', '指定清单'], ['fav:1', '收藏状态：1 或 0'], ['spell:any', '有拼写提示的词'], ['type:动词短语', '短语类型'],
  ['use:写作', '短语用途：写作 / 口语 / 写作/口语'], ['reg:spoken', '语域：spoken / formal'], ['anchor:word', '含指定锚定词的短语'],
];

export function Command({ onClose }: { onClose: () => void }) {
  const s = useS(); const [v, setV] = useState(''); const [scope, setScope] = useState('全部'); const [cur, setCur] = useState(0); const [menu, setMenu] = useState(false); const [guideOpen, setGuideOpen] = useState(false); const ref = useRef<HTMLInputElement>(null);
  const na = nextAction(s);
  useEffect(() => { ref.current?.focus(); setUI({ input: true }); return () => setUI({ input: false }); }, []);
  const go = (fn: () => void) => () => { onClose(); setTimeout(fn, 0); };
  const param = useMemo<Res | null>(() => {
    const t = v.trim(); let m: RegExpMatchArray | null;
    if ((m = t.match(/^每日新词\s*(\d+)$/))) { const n = Math.min(80, +m[1]); const old = s.settings.dailyNew; const pc = planCalc(s); const d0 = pc.days; const d1 = Math.ceil(pc.remW / Math.max(1, n)); return { id: 'p1', kind: '参数', label: `每日新词 ${n}`, preview: `${old} → ${n}:日均复习 ${n > old ? '+' : ''}${Math.round((n - old) * 7.5)},完成日期${d1 <= d0 ? '提前' : '推迟'} ${Math.abs(d0 - d1)} 天`, run: go(() => { const patch = { settings: { dailyNew: old } }; mutate((st) => { st.settings.dailyNew = n; }); receipt(`每日新词 ${old}→${n}`, { patch, scope: 'today' }); }) }; }
    if ((m = t.match(/^考试\s*(\d+)\s*月\s*(\d+)\s*日?$/))) { const now = new Date(); let y = now.getFullYear(); const d = new Date(y, +m[1] - 1, +m[2]); if (d.getTime() < Date.now()) { y++; d.setFullYear(y); } const left = Math.ceil((d.getTime() - Date.now()) / DAY); const pc = planCalc(s); const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; return { id: 'p2', kind: '参数', label: `考试 ${m[1]} 月 ${m[2]} 日`, preview: `剩 ${left} 天,建议每日新词 ${Math.ceil((pc.remW / left) * 1.15)} + 短语 ${Math.ceil((pc.remP / left) * 1.15)}`, run: go(() => { const patch = { plan: JSON.parse(JSON.stringify(s.plan)) as Plan }; mutate((st) => { st.plan.exam = iso; }); receipt('已设考试日期', { patch, scope: 'today' }); }) }; }
    if ((m = t.match(/^学\s+(.+)$/))) { const q = parseQuery(m[1]); const ks = WORDS.map((w) => wk(w.id)).filter((k) => matchQuery(k, q, s) && (!s.items[k] || s.items[k].st === 'new')); return { id: 'p3', kind: '参数', label: `学 ${m[1]}`, preview: `共 ${ks.length} 个待学,约 ${estMinutes(ks.length, 0, 0)} 分钟`, run: go(() => startSession(buildFromKeys(ks.slice(0, 24), m![1]))), alt: [{ l: '加入今日', run: go(() => { const patch = snap(ks.slice(0, 60)); mutate((st) => { for (const k of ks.slice(0, 60)) ensure(st, k).later = 1; }); receipt(`已加入今日 ${Math.min(60, ks.length)}`, { patch, scope: 'today' }); }) }] }; }
    if ((m = t.match(/^默写\s*错题$/))) { const ks = scopeKeys('错题', s).filter((k) => !isPhraseKey(k)); return { id: 'p4', kind: '参数', label: '默写 错题', preview: `近 7 天错 ${ks.length} 个,约 ${Math.max(1, Math.round(ks.length * 0.4))} 分钟`, run: go(() => startSession(buildTrain('spell', '错题', Math.max(5, ks.length), '跟随设置', ks.length ? ks : undefined))) }; }
    if ((m = t.match(/^侧重\s*(写作|口语|均衡)$/))) { const f = m[1] === '写作' ? 'writing' : m[1] === '口语' ? 'speaking' : 'balanced'; return { id: 'p5', kind: '参数', label: `侧重 ${m[1]}`, preview: m[1] === '写作' ? '短语配比:学术句式与固定搭配 +50%' : m[1] === '口语' ? '短语配比:口语表达与话语标记 +50%' : '短语配比:各类均衡', run: go(() => { const patch = { settings: { focus: s.settings.focus } }; mutate((st) => { st.settings.focus = f as any; st.plan.focus = f as any; }); receipt(`侧重 ${m![1]}`, { patch, scope: 'today' }); }) }; }
    return null;
  }, [v, s.ver]);
  const results = useMemo<{ group: string; items: Res[] }[]>(() => {
    const q = v.trim().toLowerCase(); const out: { group: string; items: Res[] }[] = [];
    const wordRes = (w: typeof WORDS[0]): Res => ({ id: 'w' + w.id, kind: '词', label: w.w, sub: w.zh, k: wk(w.id), run: go(() => { location.hash = '#/w/' + w.id; }) });
    const phraseRes = (p: typeof PHRASES[0]): Res => ({ id: 'p' + p.id, kind: '短语', label: p.p, sub: p.g, k: pk(p.id), run: go(() => { location.hash = '#/p/' + p.id; }) });
    if (!q) {
      out.push({ group: '继续', items: [{ id: 'na', kind: '动作', label: na.label, sub: na.sub, run: go(() => runAction(na.id)) }] });
      const rec = s.recent.slice(0, 5).map((k) => (isPhraseKey(k) ? phraseRes(getPhrase(keyId(k))) : wordRes(getWord(keyId(k)))));
      if (rec.length) out.push({ group: '最近', items: rec });
      out.push({ group: '所有页面', items: PAGES.map(([label, href]) => ({ id: `pg${label}`, kind: '页面', label, sub: href.replace('#/', '') || '首页', run: go(() => { location.hash = href; }) })) });
      const actions: [string, string, () => void][] = [
        ['继续学习', '恢复当前学习进度', () => runAction(na.id)],
        ['复习到期', '开始今日到期复习', () => runAction('review')],
        ['学习新内容', '进入今日新词学习', () => runAction('learn')],
        ['3 分钟体检', '自适应水平诊断', () => runAction('placement')],
        ['默写薄弱词', '练习常错拼写', () => runAction('spell')],
        ['阶段检测', '复测已学内容', () => runAction('stage')],
        ['轻量复习', '状态不佳时缩短今日任务', () => startSession(buildReview(10, undefined, true))],
      ];
      out.push({ group: '所有动作', items: actions.map(([label, sub, action]) => ({ id: `act-${label}`, kind: '动作', label, sub, run: go(action) })) });
      out.push({ group: '参数命令 · 点选后补全', items: PARAM_GUIDE.map(([sample, sub]) => ({ id: `syntax-${sample}`, kind: '格式', label: sample, sub, run: () => setV(sample) })) });
      out.push({ group: '所有设置入口', items: SETS.map(([label]) => ({ id: `st${label}`, kind: '设置', label, sub: '打开对应设置', run: go(() => { location.hash = '#/settings?q=' + encodeURIComponent(label); }) })) });
      out.push({ group: '筛选语法 · 点选查看结果', items: QUERY_GUIDE.map(([query, sub]) => ({ id: `query-${query}`, kind: '筛选', label: `学 ${query}`, sub, run: () => setV(`学 ${query}`) })) });
      return out;
    }
    if (scope === '全部' || scope === '词') { const r = WORDS.filter((w) => w.w.startsWith(q) || w.zh.includes(q) || (q.length > 2 && w.w.includes(q))).sort((a, b) => Number(b.w.startsWith(q)) - Number(a.w.startsWith(q))).slice(0, 5).map(wordRes); if (r.length) out.push({ group: '词', items: r }); }
    if (scope === '全部' || scope === '短语') { const r = PHRASES.filter((p) => p.p.toLowerCase().includes(q) || p.g.includes(q)).sort((a, b) => Number(b.p.toLowerCase().startsWith(q)) - Number(a.p.toLowerCase().startsWith(q))).slice(0, 5).map(phraseRes); if (r.length) out.push({ group: '短语', items: r }); }
    if (scope === '全部' || scope === '页面') { const r = PAGES.filter((p) => p[0].includes(q)).map((p): Res => ({ id: 'pg' + p[0], kind: '页面', label: p[0], run: go(() => { location.hash = p[1]; }) })); if (r.length) out.push({ group: '页面', items: r }); }
    if (scope === '全部' || scope === '动作') { const acts: [string, () => void][] = [['继续学习', () => runAction(na.id)], ['复习到期', () => runAction('review')], ['学习新内容', () => runAction('learn')], ['3 分钟体检', () => runAction('placement')], ['默写薄弱词', () => runAction('spell')], ['阶段检测', () => runAction('stage')], ['轻量复习', () => startSession(buildReview(10, undefined, true))], ['小练', () => startSession(buildTrain('recall', '弱点', 10, '跟随设置'))]]; const r = acts.filter((a) => a[0].toLowerCase().includes(q)).map((a): Res => ({ id: 'ac' + a[0], kind: '动作', label: a[0], run: go(a[1]) })); if (r.length) out.push({ group: '动作', items: r }); }
    if (scope === '全部' || scope === '设置') { const r = SETS.filter((a) => a[0].includes(q)).map((a): Res => ({ id: 'st' + a[0], kind: '设置', label: a[0], run: go(() => { location.hash = '#/settings?q=' + encodeURIComponent(a[0]); }) })); if (r.length) out.push({ group: '设置', items: r }); }
    if (!out.length) { const sv = q.includes(':'); out.push({ group: '词库查询', items: [{ id: 'qq', kind: '查询', label: sv ? `查询 ${v}` : `在词库中搜索 “${v}”`, run: go(() => { location.hash = '#/lib?seg=words&q=' + encodeURIComponent(v); }) }] }); }
    return out;
  }, [v, scope, s.ver]);
  const flat = [...(param ? [param] : []), ...results.flatMap((g) => g.items)];
  useEffect(() => { setCur(0); setMenu(false); }, [v, scope]);
  useEffect(() => { document.querySelector<HTMLButtonElement>(`[data-command-index="${cur}"]`)?.scrollIntoView({ block: 'nearest' }); }, [cur]);
  const sel = flat[cur]; const SCOPES = ['全部', '词', '短语', '动作', '页面', '设置'];
  const key = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setCur((c) => Math.min(flat.length - 1, c + 1)); } else if (e.key === 'ArrowUp') { e.preventDefault(); setCur((c) => Math.max(0, c - 1)); }
    else if (e.key === 'Enter') { e.preventDefault(); if (e.ctrlKey || e.metaKey) { const ks = flat.filter((r) => r.k).map((r) => r.k!); if (ks.length) { onClose(); startSession(buildFromKeys(ks)); } } else sel?.run(); }
    else if (e.key === 'ArrowRight' && sel?.k && ref.current && ref.current.selectionStart === v.length) { setMenu(!menu); }
    else if (e.key === 'Tab') { e.preventDefault(); setScope(SCOPES[(SCOPES.indexOf(scope) + 1) % SCOPES.length]); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (v) setV(''); else onClose(); }
    else if (e.key === 'Backspace' && !v && scope !== '全部') setScope('全部');
  };
  let idx = param ? 1 : 0;
  return (
    <div className="fixed inset-0 z-50 flex justify-center items-stretch md:items-start" role="dialog" aria-modal="true" aria-label="命令面板">
      <div className="absolute inset-0 scrim hidden md:block fade-in" onClick={onClose} />
      <div className="pop relative flex flex-col w-full md:w-[680px] md:mt-[10vh] md:rounded-2xl fade-in" style={{ maxHeight: 'min(72vh, 600px)', height: typeof window !== 'undefined' && window.innerWidth < 768 ? '100%' : undefined, boxShadow: 'var(--shadow3)', background: 'var(--pop)' }}>
        <div className="flex items-center gap-2 px-3 h-14 flex-none" style={{ borderBottom: '1px solid var(--popline)' }}>
          <span className="f-mono text-xl" style={{ color: 'var(--accent)' }}>›</span>
          <input ref={ref} value={v} onChange={(e) => setV(e.target.value)} onKeyDown={key} placeholder="搜索词条、页面，或输入命令…" className="flex-1 bg-transparent min-w-0 text-[16px]" aria-label="搜索词条、页面或输入命令" />
          <button className="chip sm" onClick={() => setGuideOpen((open) => !open)} aria-expanded={guideOpen} aria-controls="command-guide">指令表</button><button className="chip sm" onClick={() => setScope(SCOPES[(SCOPES.indexOf(scope) + 1) % SCOPES.length])} aria-label={`搜索范围：${scope}，点击切换`}>{scope}</button><span className="kbd hidden md:inline-flex">Esc</span><button className="ibtn md:hidden" onClick={onClose} aria-label="关闭"><Icon n="x" /></button>
        </div>
        <div className="flex flex-1 min-h-0">
          <div className="scroll flex-1 p-2">
            {guideOpen && <section id="command-guide" className="card p-3 m-1 mb-3 space-y-3" aria-label="全部可用命令"><div className="flex items-center gap-2"><div className="font-semibold text-sm flex-1">指令速查</div><span className="text-[11px] text-sub">{PARAM_GUIDE.length} 条命令 · {QUERY_GUIDE.length} 个筛选字段</span><button className="ibtn" aria-label="关闭指令表" onClick={() => setGuideOpen(false)}><Icon n="x" s={14} /></button></div><p className="text-xs text-sub">点任一示例即可填入输入框；按回车查看结果或执行。</p><div><div className="text-xs text-sub font-semibold mb-1">快捷命令</div><div className="grid grid-cols-1 md:grid-cols-2 gap-1">{PARAM_GUIDE.map(([sample, description]) => <button key={sample} className="row rounded-lg px-2 text-left" style={{ minHeight: 38, background: 'var(--card)' }} onClick={() => { setV(sample); ref.current?.focus(); }}><code className="text-xs text-accent">{sample}</code><span className="text-xs text-sub ml-auto">{description}</span></button>)}</div></div><div><div className="text-xs text-sub font-semibold mb-1">完整筛选字段（输入“学 字段:值”）</div><div className="grid grid-cols-1 md:grid-cols-2 gap-1">{QUERY_GUIDE.map(([sample, description]) => <button key={sample} className="row rounded-lg px-2 text-left" style={{ minHeight: 38, background: 'var(--card)' }} onClick={() => { setV(`学 ${sample}`); ref.current?.focus(); }}><code className="text-xs text-accent">{sample}</code><span className="text-xs text-sub ml-auto">{description}</span></button>)}</div></div></section>}
            {param && <div className="mb-1"><div className="text-[11px] text-sub px-2 py-1 font-semibold">命令</div><button className="row" data-command-index={0} style={{ minHeight: 44, background: cur === 0 ? 'var(--hov)' : undefined }} onMouseEnter={() => setCur(0)} onClick={param.run}><Icon n="cmd" c="var(--accent)" /><div className="flex-1"><div className="font-medium">{param.label}</div><div className="text-sm" style={{ color: 'var(--accent)' }}>{param.preview}</div></div><span className="kbd">Enter</span></button>{param.alt?.map((a) => <Btn key={a.l} v="t" onClick={a.run}>{a.l}</Btn>)}</div>}
            {results.map((g) => <div key={g.group} className="mb-1"><div className="text-[11px] text-sub px-2 py-1 font-semibold">{g.group}</div>{g.items.map((r) => { const my = idx++; return (
              <div key={r.id}><button className="row" data-command-index={my} aria-current={cur === my ? 'true' : undefined} style={{ minHeight: window.innerWidth < 768 ? 44 : 36, background: cur === my ? 'var(--hov)' : undefined }} onMouseEnter={() => setCur(my)} onClick={r.run}>{r.k ? <><div className="flex-1 min-w-0"><FontCard k={r.k} size="list" /></div><span className="text-sub text-[13px] truncate max-w-[40%]">{r.sub}</span><Ring st={stateOf(r.k)} s={15} /></> : <><Icon n={r.kind === '页面' ? 'chev' : 'cmd'} s={16} c="var(--sub)" /><div className="flex-1">{r.label}{r.sub && <span className="text-sub text-sm ml-2">{r.sub}</span>}</div><span className="text-[11px] text-sub">{r.kind}</span></>}</button>
                {menu && cur === my && r.k && <div className="flex gap-1 px-2 pb-1 fade-in"><Chip sm onClick={() => toggleFlag(r.k!, 'fav')}>收藏</Chip><Chip sm onClick={() => toggleFlag(r.k!, 'later')}>稍后</Chip><Chip sm onClick={() => { onClose(); setUI({ drawer: { type: 'mini', key: r.k } }); }}>小练</Chip><Chip sm onClick={() => { onClose(); openObj(r.k!); }}>打开</Chip></div>}</div>); })}</div>)}
            {!param && !results.length && <div className="p-6 text-center text-sub">没有匹配</div>}
            {!v && <div className="card p-3 m-2 space-y-1.5 text-xs text-sub"><div className="font-semibold text-ink">键盘速查</div><div><span className="kbd">/</span> 或 <span className="kbd">Ctrl/Cmd K</span> 打开命令 · <span className="kbd">?</span> 帮助</div><div><span className="kbd">G</span> 后按 <span className="kbd">T</span>/<span className="kbd">L</span>/<span className="kbd">R</span>/<span className="kbd">P</span> 跳转 · <span className="kbd">G C</span> 继续 · <span className="kbd">G B</span> 返回</div><div>点“筛选语法”可查看可用字段；点参数命令可自动填入示例。</div></div>}
            <ReceiptLine scope="*" />
          </div>
          {sel?.k && <div className="hidden md:block w-[260px] p-3 flex-none" style={{ borderLeft: '1px solid var(--popline)' }}><FontCard k={sel.k} size="mini" /><div className="f-zh mt-1">{sel.sub}</div><div className="flex items-center gap-1.5 mt-2 text-xs text-sub"><Ring st={stateOf(sel.k)} s={14} />{STATE_NAMES[stateOf(sel.k)]}</div><div className="flex gap-1 mt-3"><Btn v="s" onClick={() => toggleFlag(sel.k!, 'fav')}>收藏</Btn><Btn v="s" onClick={() => { onClose(); setUI({ drawer: { type: 'mini', key: sel.k } }); }}>小练</Btn></div></div>}
        </div>
        <div className="hidden md:flex items-center gap-3 px-3 h-9 text-[11px] text-sub flex-none" style={{ borderTop: '1px solid var(--popline)' }}><span><span className="kbd">↑↓</span> 选择</span><span><span className="kbd">Enter</span> 打开</span><span><span className="kbd">→</span> 动作</span><span><span className="kbd">Tab</span> 范围</span><span><span className="kbd">Ctrl+Enter</span> 学这些</span></div>
      </div>
    </div>
  );
}

/* ---------------- 指引(你在哪 · 刚才 · 下一步 · 本页能做 · 智能建议 · 三条主线) ---------------- */
const PAGE_HELP: Record<string, string[]> = { '': ['点主按钮开始今日', '用时间盒控制时长', '状态不好点“状态不好?”'], lib: ['输入 is:new topic:环境 查询', '多选后点“学这些”', '右滑收藏、左滑稍后'], train: ['点一行行内展开', '范围与数量已预选', '测评里有体检和阶段检测'], plan: ['看预测完成日期', '点“专项”练薄弱点', '周报里选提速/保持/放缓'], settings: ['顶部预设一键切换', '搜索设置项', '高级里可恢复隐藏块'] };
export function Guide({ onClose }: { onClose: () => void }) {
  const s = useS(); const na = nextAction(s); const route = (location.hash.replace(/^#\/?/, '').split(/[?/]/)[0]) || '';
  const sugg = suggestions(s);
  const label: Record<string, string> = { '': '今日', lib: '词库', train: '训练', plan: '计划', settings: '设置', w: '词条', p: '短语', session: '学习中' };
  const last = s.log.filter((l) => l.k !== '撤销').slice(-1)[0];
  return (
    <div className="fixed inset-0 z-40 flex md:justify-end items-end md:items-stretch" role="dialog" aria-modal="true">
      <div className="absolute inset-0 scrim fade-in" onClick={onClose} />
      <div className="pop relative drawer-in flex flex-col w-full md:w-[440px] max-h-[88vh] md:max-h-none md:h-full rounded-t-[20px] md:rounded-none md:rounded-l-[20px]" style={{ boxShadow: 'var(--shadow2)' }}>
        <div className="flex items-center px-4 pt-3 pb-2"><Icon n="guide" c="var(--accent)" /><div className="font-semibold ml-2 flex-1">指引</div><button className="ibtn" onClick={onClose} aria-label="关闭"><Icon n="x" /></button></div>
        <div className="scroll flex-1 px-4 pb-6 space-y-4">
          <div><Label>你在哪</Label><div>{label[route] || '今日'}{s.session ? ` · 暂存中 ${s.session.i}/${s.session.tasks.length - 1}` : ''}</div></div>
          <div><Label>刚才在做什么</Label><div className="text-sub text-sm">{last ? last.d : '还没有操作'}</div></div>
          <div><Label>建议下一步</Label><Btn className="w-full" onClick={() => { onClose(); runAction(na.id); }}>{na.label}</Btn><div className="text-sm text-sub mt-1">{na.sub}</div>
            <div className="flex gap-2 mt-2"><Btn v="s" onClick={() => { onClose(); location.hash = '#/train'; }}>去训练</Btn><Btn v="s" onClick={() => { onClose(); location.hash = '#/plan'; }}>看计划</Btn></div></div>
          <div><Label>本页能做什么</Label><div className="space-y-1">{(PAGE_HELP[route] || PAGE_HELP['']).map((t) => <div key={t} className="flex items-center gap-2 text-sm"><span className="inkdot" />{t}</div>)}</div></div>
          {sugg.length > 0 && <div><Label>智能建议</Label><div className="space-y-2">{sugg.map((g) => <div key={g.id} className="card p-2.5 space-y-1.5"><div className="font-medium text-sm">{g.text}</div><div className="text-xs text-sub">效果:{g.effect} · 为什么:{g.why}</div><div className="flex gap-1.5"><Btn v="s" onClick={() => { g.adopt(); onClose(); }}>采纳</Btn><Btn v="t" onClick={() => mutate((st) => { st.suggestions[g.id] = Date.now(); })}>本周不再</Btn><Btn v="t" onClick={() => mutate((st) => { st.hidSuggest[g.id] = 1; })}>永不</Btn></div></div>)}</div></div>}
          <div><Label>三条主线</Label>
            <div className="card p-3 space-y-2 text-xs"><Line c="var(--accent)" t="学习线" items={['学新', '练', '复习', '已掌握']} /><Line c="var(--pos-v)" t="对象线" items={['词', '短语', '清单 / 队列']} /><Line c="var(--warn)" t="计划线" items={['目标', '今日', '复盘']} /></div></div>
          <div><Label>系统决策回看</Label><div className="space-y-0.5 text-xs text-sub">{s.log.filter((l) => l.k === '系统决策').slice(-6).reverse().map((l, i) => <div key={i}>· {l.d}</div>)}{!s.log.length && <div>暂无</div>}</div></div>
        </div>
      </div>
    </div>
  );
}
function Line({ c, t, items }: { c: string; t: string; items: string[] }) { return <div className="flex items-center gap-1.5"><span className="w-10 font-semibold" style={{ color: c }}>{t}</span>{items.map((x, i) => <span key={x} className="flex items-center gap-1.5"><i className="dot" style={{ background: c, width: 7, height: 7 }} /><span>{x}</span>{i < items.length - 1 && <span className="text-sub">—</span>}</span>)}</div>; }
export function suggestions(s = getS()) {
  const out: { id: string; text: string; effect: string; why: string; adopt: () => void }[] = []; const w = weakSpots(s); const week = 7 * DAY;
  const ok = (id: string) => !s.hidSuggest[id] && !(s.suggestions[id] && Date.now() - s.suggestions[id] < week);
  if (w.n >= 10) { const dims = w.dims.slice(0, 4); const i = dims.indexOf(Math.min(...dims)); if (dims[i] < 0.45 && ok('weak' + i)) out.push({ id: 'weak' + i, text: `${['识别', '回忆', '听力', '拼写'][i]}近 7 天持续偏弱,今日加 10 题专项`, effect: '+约 3 分钟/日', why: `${['识别', '回忆', '听力', '拼写'][i]}维度平均 ${Math.round(dims[i] * 100)}%`, adopt: () => startSession(buildTrain(i === 3 ? 'spell' : i === 2 ? 'listen' : 'recall', '弱点', 10, '跟随设置')) }); }
  let n = 0, okc = 0; for (let i = 0; i < 7; i++) { const x = s.days[Object.keys(s.days).sort().slice(-1 - i)[0] || '']; if (x) { n += x.n; okc += x.ok; } }
  if (s.settings.inlineSpell === 'on' && n >= 30 && okc / n < 0.7 && ok('spellhard')) out.push({ id: 'spellhard', text: '本周默写完成率偏低,建议只对难词默写', effect: '每组省约 2 分钟', why: `近 7 天正确率 ${Math.round((okc / n) * 100)}%`, adopt: () => { const patch = { settings: { inlineSpell: 'on' as const } }; mutate((st) => { st.settings.inlineSpell = 'hard'; }); receipt('学习内默写:仅难词', { patch }); } });
  return out.slice(0, 3);
}

/* ---------------- 首次使用 ---------------- */
export function Onboarding({ onDone }: { onDone: () => void }) {
  const s = useS(); const [step, setStep] = useState(0); const [target, setTarget] = useState('6.5'); const [exam, setExam] = useState(''); const [focus, setFocus] = useState<'balanced' | 'writing' | 'speaking'>('balanced');
  const apply = () => mutate((st) => { st.plan.target = target; st.plan.exam = exam; st.plan.focus = focus; st.settings.focus = focus; st.plan.start = Date.now(); });
  const chooseTheme = (theme: 'ink' | 'paper' | 'black' | 'contrast') => {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', theme === 'paper' ? '#FAF7F2' : theme === 'black' || theme === 'contrast' ? '#000000' : '#0A0D12');
    mutate((st) => { st.settings.theme = theme; });
  };
  const pc = planCalc({ ...s, plan: { ...s.plan, target } });
  const finish = (test: boolean) => { apply(); mutate((st) => { st.flags.onboarded = 1; }); onDone(); setTimeout(() => (test ? startSession(buildPlacement()) : startSession(buildLearn())), 0); };
  return (
    <div className="fixed inset-0 z-[60] scroll" style={{ background: 'var(--canvas)' }}>
      <div className="max-w-[520px] mx-auto px-5 py-10 space-y-6">
        <div className="flex items-center gap-2"><LogoMark /><span className="f-head text-2xl">Lexis</span><span className="text-sub text-sm ml-1">一点一词,一线一语</span></div>
        {step === 0 && <div className="space-y-4 fade-in"><h1 className="text-2xl font-semibold">你的目标分?</h1><div className="flex flex-wrap gap-2">{['6.0', '6.5', '7.0', '7.5', '8.0'].map((t) => <Chip key={t} on={target === t} onClick={() => setTarget(t)}>{t}{t === '8.0' ? '+' : ''}</Chip>)}</div>
          <div><Label>考试日期(可稍后)</Label><input type="date" value={exam} onChange={(e) => setExam(e.target.value)} className="h-10 rounded-[10px] px-3" style={{ background: 'var(--card)', border: '1px solid var(--line)' }} /></div>
          <div><Label>侧重</Label><Seg v={focus} opts={[['balanced', '均衡'], ['writing', '写作'], ['speaking', '口语']]} onChange={setFocus} /></div>
          <p className="text-sm text-sub">目标 {target} → 词范围前 {pc.rn.w} · 短语前 {pc.rn.p}</p><Btn lg className="w-full" onClick={() => setStep(1)}>下一步</Btn></div>}
        {step === 1 && <div className="space-y-4 fade-in"><h1 className="text-2xl font-semibold">找到你的起点</h1><p className="text-sub">40 题自适应体检,约 3 分钟。也可以先跳过,直接学第一组。</p>
          <div className="card p-3 text-sm space-y-1"><div>按每日新词 {s.settings.dailyNew} 计算:约 <b>{pc.days}</b> 天学完 · 预计 {pc.finish.getMonth() + 1} 月 {pc.finish.getDate()} 日</div><div className="text-sub">词轨 {pc.remW} 词 · 短语轨 {pc.remP} 条 · 每日约 {pc.minutes} 分钟</div></div>
          <div className="flex gap-2"><Btn v="s" lg className="flex-1" onClick={() => setStep(2)}>跳过体检</Btn><Btn lg className="flex-[2]" onClick={() => finish(true)}>3 分钟体检</Btn></div></div>}
        {step === 2 && <div className="space-y-4 fade-in"><h1 className="text-2xl font-semibold">主题与字体</h1><div className="space-y-2"><Label>颜色主题 · 选择后立即预览</Label><div className="flex gap-2 flex-wrap">{([['ink', '墨夜'], ['paper', '纸本'], ['black', '纯黑'], ['contrast', '高对比']] as const).map(([t, l]) => <Chip key={t} on={s.settings.theme === t} onClick={() => chooseTheme(t)}>{l}{s.settings.theme === t && <span aria-hidden="true">✓</span>}</Chip>)}</div><p className="text-xs text-sub" role="status" aria-live="polite">已选择：{({ ink: '墨夜', paper: '纸本', black: '纯黑', contrast: '高对比' } as const)[s.settings.theme]} · 背景与下方预览即时更新，开始后会保留</p><div className="card p-3 space-y-2" role="region" aria-label="主题实时预览"><div className="flex items-center gap-2"><LogoMark s={20} /><span className="font-semibold">Lexis · 实时预览</span><span className="ml-auto text-xs text-sub">Aa 中文</span></div><div className="rounded-xl p-3 flex items-center gap-3" style={{ background: 'var(--canvas)', border: '1px solid var(--line)' }}><span className="dot" style={{ width: 10, height: 10, background: 'var(--accent)' }} /><span className="flex-1 text-sm">卡片、文字和强调色</span><span className="rounded-lg px-2 py-1 text-xs" style={{ background: 'var(--accent)', color: 'var(--acc-ink)' }}>选中</span></div></div></div>
          <div className="space-y-2"><Label>字体风格</Label><div className="flex gap-2 flex-wrap">{([['classic', '典藏'], ['modern', '现代'], ['easy', '易读']] as const).map(([t, l]) => <Chip key={t} on={s.settings.fontPack === t} onClick={() => mutate((st) => { st.settings.fontPack = t; })}>{l}{s.settings.fontPack === t && <span aria-hidden="true">✓</span>}</Chip>)}</div></div>
          <FontCard k="w1" size="card" /><Btn lg className="w-full" onClick={() => finish(false)}>开始第一组</Btn></div>}
        <div className="flex justify-center gap-1.5">{[0, 1, 2].map((i) => <i key={i} className="dot" style={{ background: i === step ? 'var(--accent)' : 'var(--line)' }} />)}</div>
      </div>
    </div>
  );
}
export function LogoMark({ s = 26 }: { s?: number }) { const d = [[0, 0], [1, 0], [2, 0], [0, 1], [0, 2], [1, 2], [2, 2]]; return <svg width={s} height={s} viewBox="0 0 24 24" aria-label="Lexis"><path d="M5 5v14h14" fill="none" stroke="var(--sub)" strokeWidth="1" opacity=".5" />{[...Array(9)].map((_, i) => { const x = i % 3, y = Math.floor(i / 3); const on = d.some(([a, b]) => a === x && b === y); const acc = x === 2 && y === 2; return <circle key={i} cx={5 + x * 7} cy={5 + y * 7} r={acc ? 2.4 : 1.6} fill={acc ? 'var(--accent)' : on ? 'var(--ink)' : 'var(--line)'} />; })}</svg>; }

/* ---------------- L2 对话框 ---------------- */
export function Dialog() {
  const u = useUI(); const [w, setW] = useState(''); const d = u.dialog; if (!d) return null;
  return (
    <div className="fixed inset-0 z-[55] flex items-center justify-center p-4" role="alertdialog" aria-modal="true"><div className="absolute inset-0 scrim" onClick={() => setUI({ dialog: null })} />
      <div className="pop relative rounded-2xl p-4 w-full max-w-sm space-y-3" style={{ boxShadow: 'var(--shadow3)' }}><div className="font-semibold">{d.title}</div><p className="text-sm text-sub">{d.body}</p>
        <input value={w} onChange={(e) => setW(e.target.value)} placeholder={`输入“${d.word}”确认`} className="w-full h-10 rounded-[10px] px-3" style={{ background: 'var(--card)', border: '1px solid var(--line)' }} />
        <div className="flex gap-2 justify-end"><Btn v="s" onClick={() => setUI({ dialog: null })}>取消</Btn><button className="btn btn-d" disabled={w !== d.word} style={{ opacity: w === d.word ? 1 : 0.5 }} onClick={() => { d.run(); setUI({ dialog: null }); }}>{d.confirm}</button></div></div></div>
  );
}
export { TIER_NAMES, META, applyPatch, flag, examDays, BigRing, getWord };
