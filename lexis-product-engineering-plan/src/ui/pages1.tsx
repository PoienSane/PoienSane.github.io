import { useMemo, useState } from 'react';
import { WORDS, PHRASES, META, TIER_NAMES, wk, pk, isPhraseKey, keyId, getWord, getPhrase, keyLabel } from '../lib/data';
import { useS, today, counts, dueKeys, mutate, receipt, snap, DAY, dayKey, DIM_NAMES, flushNow, rangeN, applyPatch, getS, PLAN_DRILLS } from '../lib/store';
import { nextAction, buildLearn, buildReview, buildPlacement, buildTrain, startSession, TRAIN_INFO, TrainKind, SCOPES, planCalc, estMinutes, trainRecommend, weakSpots, scopeKeys, examDays, buildFromKeys, TRAIN_INFO as TI } from '../lib/engine';
import { Icon, Btn, Chip, Seg, Ring, BigRing, Prog, Label, Empty, DimDots, setUI, ReceiptLine } from './kit';

const fmtDate = (d: Date) => `${d.getMonth() + 1} 月 ${d.getDate()} 日`;
export function runAction(id: string, box = 0) {
  const s = getS();
  if (id === 'continue' || id === 'yesterday') { location.hash = '#/session'; return; }
  if (id === 'placement') return startSession(buildPlacement());
  if (id === 'review') return startSession(box ? boxed(box) : buildReview(Math.min(40, Math.max(10, dueKeys().length))));
  if (id === 'learn') return startSession(box ? boxed(box) : buildLearn());
  if (id === 'spell') return startSession(buildTrain('spell', '弱点', 12, '跟随设置', Object.keys(s.items).filter((k) => s.items[k].sp >= 2 && s.items[k].spRecent > 0 && !isPhraseKey(k))));
  if (id === 'stage') { const ks = Object.keys(s.items).filter((k) => s.items[k].st === 'mastered' || s.items[k].st === 'review'); const ses = buildTrain('recall', '弱点', 25, '无', ks); ses.title = '阶段检测'; ses.kind = 'stage'; mutate((st) => { const n = Object.keys(st.items).filter((k) => !isPhraseKey(k) && st.items[k].st !== 'new').length; st.flags['stage' + Math.floor(n / 500)] = 1; }); return startSession(ses); }
}
function boxed(min: number) {
  const rev = buildReview(Math.max(4, Math.floor(min * 60 * 0.5 / 10))); const lrn = buildLearn({ words: undefined }); lrn.tasks = lrn.tasks.slice(0, Math.max(6, Math.floor(min * 60 * 0.5 / 28)));
  const sum = lrn.tasks.length ? { ...rev.tasks[rev.tasks.length - 1] } : rev.tasks[rev.tasks.length - 1];
  const keep = lrn.tasks.filter((t) => t.kind !== 'sum'); const merged = { ...lrn, title: `时间盒 ${min} 分钟`, tasks: [...rev.tasks.filter((t) => t.kind !== 'sum'), ...keep, { ...sum, kind: 'sum' as const }] };
  merged.kind = lrn.tasks.some((t) => t.kind === 'card') ? 'learn' : 'review'; return merged;
}

/* ================= 今日 ================= */
export function Today() {
  const s = useS(); const na = nextAction(s); const t = today(s); const c = counts(s); const pc = planCalc(s);
  const box = s.flags.timebox || 0; const due = dueKeys().length;
  const [chk, setChk] = useState(true); const [custom, setCustom] = useState(false);
  const days = Math.floor((Date.now() - s.created) / DAY);
  const rec = trainRecommend(s); const light = s.plan.light === dayKey();
  const week = (() => { let n = 0; for (let i = 0; i < 7; i++) n += s.days[dayKey(Date.now() - i * DAY)]?.nw || 0; return Math.min(1, n / (7 * s.settings.dailyNew)); })();
  const rings = [t.nw / Math.max(1, s.settings.dailyNew), t.rv / Math.max(1, t.rv + due), Math.min(1, (t.ms / 60000) / 20)];
  const ses = s.session; const yday = ses && Date.now() - ses.last >= DAY;
  const lightDay = () => {
    const old = JSON.parse(JSON.stringify(s.plan)); const patch = { plan: old }; const eff = Math.max(1, Math.round(s.settings.dailyNew / 7));
    mutate((st) => { st.plan.light = dayKey(); }); receipt('轻量日·明天不加倍', { patch, scope: 'today' });
    startSession(buildReview(10, undefined, true)); void eff;
  };
  const done = na.id === 'done';
  const tasks = [
    { id: 'rev', icon: 'relearn', title: '复习', sub: due ? `${due} 项 · 约 ${estMinutes(0, 0, Math.min(due, 40))} 分钟` : '暂无到期', src: '到期', go: () => runAction('review', box), dis: !due },
    { id: 'new', icon: 'plus', title: '新内容', sub: `${s.settings.groupSize} 词 + ${s.settings.phraseGroup} 短语 · 约 ${estMinutes(s.settings.groupSize, s.settings.phraseGroup, 0)} 分钟`, src: '计划', go: () => runAction('learn', box), dis: false },
    { id: 'tr', icon: 'train', title: '训练推荐', sub: rec.text, src: '弱点', go: () => startSession(buildTrain(rec.kind, rec.kind === 'wrong' ? '错题' : '弱点', 15, '跟随设置')), dis: false },
    ...PLAN_DRILLS.filter((drill) => s.settings.planDrills.includes(drill.id)).map((drill) => ({
      id: `plan-${drill.id}`, icon: 'train', title: `${drill.label}训练`, sub: `${drill.desc} · 按薄弱项智能选题`, src: '学习计划',
      go: () => startSession(buildTrain(drill.id, drill.id === 'wrong' ? '错题' : '弱点', 12, '跟随设置')), dis: false,
    })),
  ];
  const list = [t.nw ? 0 : 1].length ? [] : [];
  void list;
  const todo = [
    { done: !!s.flags.placementDone, text: '3 分钟体检', go: () => runAction('placement') },
    { done: Object.values(s.items).some((i) => i.st !== 'new'), text: '学完第一组', go: () => runAction('learn') },
    { done: Object.values(s.items).some((i) => i.sp > 0 || i.dims[3] > 0), text: '默写一个词', go: () => runAction('spell') },
    { done: !!s.plan.exam, text: '设置目标与考试日期', go: () => { location.hash = '#/settings?focus=goal'; } },
  ];
  return (
    <div className="max-w-[720px] mx-auto space-y-3">
      <ReceiptLine scope="today" />
      {s.flags.welcomeBack && <div className="card p-3 flex items-center gap-2"><Icon n="today" c="var(--accent)" /><span className="flex-1">欢迎回来 · 先做 30 项回归体检,小量重启</span><Btn v="s" onClick={() => { mutate((st) => { delete st.flags.welcomeBack; }); startSession(buildReview(30)); }}>开始</Btn></div>}
      {ses && !yday && <div className="card p-3 flex items-center gap-3 tap" role="button" onClick={() => (location.hash = '#/session')}><BigRing v={ses.i / Math.max(1, ses.tasks.length - 1)} s={40} w={4}><span className="text-[10px] font-semibold">{Math.round(ses.i / Math.max(1, ses.tasks.length - 1) * 100)}</span></BigRing><div className="flex-1 min-w-0"><div className="font-semibold">暂存 · {ses.title}</div><div className="text-sm text-sub truncate">{ses.i}/{ses.tasks.length - 1} · 停在 {ses.tasks[ses.i] ? keyLabel(ses.tasks[ses.i].key) : '末尾'}</div></div><Icon n="chev" c="var(--sub)" /></div>}
      {ses && yday && <div className="card p-3 space-y-2"><div className="font-semibold">昨日未完成 · 还剩 {Math.max(0, ses.tasks.length - 1 - ses.i)} 题</div><div className="flex gap-2"><Btn v="s" onClick={() => (location.hash = '#/session')}>接着做</Btn><Btn v="s" onClick={() => { mutate((st) => { if (st.session) { st.session = { ...st.session, last: Date.now() }; } }); receipt('已并入今天', { scope: 'today' }); }}>并入今天</Btn><Btn v="t" onClick={() => { mutate((st) => { st.session = null; }); receipt('已丢弃·已答已计入', { scope: 'today' }); }}>丢弃</Btn></div></div>}
      <div className="rounded-2xl p-4 space-y-3" style={{ background: 'var(--card)', border: '1px solid color-mix(in srgb, var(--accent) 22%, var(--line))' }}>
        {!done ? <>
          <div className="text-sub text-sm">{na.sub}</div>
          <Btn lg className="w-full" onClick={() => runAction(na.id, box)}>{na.label}</Btn>
          <div className="flex items-center gap-1.5 flex-wrap"><span className="text-xs text-sub mr-1">时间盒</span>{[0, 5, 10, 20, 30].map((m) => <Chip key={m} sm on={box === m && !custom} onClick={() => { mutate((st) => { st.flags.timebox = m; }); setCustom(false); }}>{m ? m + ' 分' : '不限'}</Chip>)}<Chip sm on={custom} onClick={() => { const v = +(prompt('自定义分钟数', '15') || 0); if (v > 0) mutate((st) => { st.flags.timebox = Math.min(120, v); }); }}>自定义</Chip>
            <span className="flex-1" /><Btn v="t" onClick={lightDay}>状态不好?</Btn></div>
          {box > 0 && <div className="text-xs text-sub">按优先级编排 · 到自然断点收尾</div>}
          {light && <div className="text-xs" style={{ color: 'var(--accent)' }}>今天是轻量日 · 完成日期约推迟 {Math.max(1, Math.round(1))} 天</div>}
        </> : <div className="space-y-3"><div className="flex items-center gap-3"><BigRing v={1} s={48} c="var(--ok)"><Icon n="check" c="var(--ok)" /></BigRing><div><div className="font-semibold text-lg">今日完成</div><div className="text-sm text-sub">明天约 {dueKeys(Date.now() + DAY).length} 项复习 · 新词 {s.settings.dailyNew}</div></div></div>
          <div className="flex gap-2 flex-wrap"><Btn v="s" onClick={() => startSession(buildLearn())}>加学一组</Btn><Btn v="s" onClick={() => startSession(buildTrain('recall', '今日已学', 15, '跟随设置'))}>回顾今天</Btn><Btn v="t" onClick={() => receipt('好好休息', { scope: 'today' })}>休息</Btn></div></div>}
      </div>
      <div className="hair card px-3">{tasks.map((x) => <button key={x.id} className="row hv" style={{ minHeight: 52 }} onClick={x.go}><Icon n={x.icon} c="var(--sub)" /><div className="flex-1 min-w-0"><div className="font-medium">{x.title}</div><div className="text-sm text-sub truncate">{x.sub}</div></div><Chip sm>{x.src}</Chip><Icon n="chev" s={16} c="var(--sub)" /></button>)}</div>
      {!s.settings.planDrills.length && <button className="card p-3 w-full text-left flex items-center gap-2" onClick={() => { location.hash = '#/settings?q=训练计划'; }}><Icon n="settings" c="var(--accent)" /><span className="flex-1 text-sm">把常用训练加入每日学习计划</span><span className="text-xs text-sub">去设置</span><Icon n="chev" s={14} c="var(--sub)" /></button>}
      <div className="card p-3 flex items-center gap-4">
        <div className="flex gap-2">{[['var(--accent)', '新学'], ['var(--warn)', '复习'], ['var(--ok)', '专注']].map(([col, l], i) => <div key={l} className="flex flex-col items-center gap-0.5"><BigRing v={rings[i]} s={44} w={5} c={col}><span className="text-[10px] font-semibold">{Math.round(rings[i] * 100)}</span></BigRing><span className="text-[10px] text-sub">{l}</span></div>)}</div>
        <div className="flex-1 text-sm"><div className="font-semibold">本周 {Math.round(week * 100)}%</div><div className="text-sub">预计 {fmtDate(pc.finish)} 完成</div><div className="text-xs text-sub mt-0.5">已学 {c.w.learning + c.w.review + c.w.mastered} 词 · {c.p.learning + c.p.review + c.p.mastered} 短语</div></div>
      </div>
      {days < 7 && <div className="card p-3"><button className="flex items-center w-full" onClick={() => setChk(!chk)}><span className="font-semibold flex-1 text-left">起步清单 · {todo.filter((x) => x.done).length}/4</span><Icon n={chk ? 'down' : 'chev'} s={16} c="var(--sub)" /></button>{chk && <div className="mt-1 hair">{todo.map((x) => <button key={x.text} className="row hv" onClick={x.go}><Ring st={x.done ? 'mastered' : 'new'} s={18} /><span className={x.done ? 'text-sub line-through' : ''}>{x.text}</span><span className="flex-1" /><Icon n="chev" s={14} c="var(--sub)" /></button>)}</div>}</div>}
    </div>
  );
}

/* ================= 训练 ================= */
export function Train() {
  const s = useS(); const [seg, setSeg] = useState<'p' | 't'>('p'); const [open, setOpen] = useState('');
  const rec = trainRecommend(s); const [scope, setScope] = useState('弱点'); const [n, setN] = useState('20 题'); const [hint, setHint] = useState('跟随设置'); const [listId, setListId] = useState(''); const [unit, setUnit] = useState(1);
  const dueN = dueKeys().length; const wk2 = weakSpots(s);
  const stat = (k: TrainKind) => {
    const spell = Object.values(s.items).filter((i) => i.sp > 0 && i.spRecent > 0).length; const wrong = scopeKeys('错题', s).length;
    if (k === 'spell') return `弱点 ${spell}`; if (k === 'wrong') return `弱点 ${wrong}`; if (k === 'confuse') return `易混 ${s.confuse.length}`; return `到期 ${dueN}`;
  };
  const start = (k: TrainKind) => { const cnt = n.endsWith('分钟') ? parseInt(n) * 6 : parseInt(n); const sc = k === 'wrong' ? '错题' : scope; const keys = sc === '单元' ? scopeKeys('单元', s, undefined, unit) : sc === '清单' ? scopeKeys('清单', s, listId) : undefined; startSession(buildTrain(k, sc, cnt, hint, keys)); };
  const smartScope = (k: TrainKind) => (k === 'wrong' ? '错题' : k === 'spell' ? '弱点' : '弱点');
  return (
    <div className="max-w-[720px] mx-auto space-y-3">
      <div className="flex"><Seg v={seg} opts={[['p', '练习'], ['t', '测评']]} onChange={setSeg} /></div>
      {seg === 'p' ? <>
        <div className="card p-3 flex items-center gap-3"><Icon n="train" c="var(--accent)" /><div className="flex-1"><div className="text-xs text-sub">推荐</div><div className="font-medium">{rec.text}</div></div><Btn onClick={() => startSession(buildTrain(rec.kind, rec.kind === 'wrong' ? '错题' : '弱点', 20, '跟随设置'))}>开始</Btn></div>
        <div className="card px-3 hair">
          {TI.map((t) => (
            <div key={t.id}>
              <button className="row hv" style={{ minHeight: 52 }} aria-expanded={open === t.id} onClick={() => { setOpen(open === t.id ? '' : t.id); setScope(smartScope(t.id)); setN('20 题'); setHint('跟随设置'); }}>
                <Ring st={t.id === 'wrong' ? 'leech' : t.id === 'spell' ? 'learning' : 'review'} s={20} /><div className="flex-1 min-w-0"><div className="font-medium">{t.name}</div><div className="text-sm text-sub">{t.desc}</div></div><span className="text-sm text-sub">{stat(t.id)}</span><Icon n={open === t.id ? 'down' : 'chev'} s={16} c="var(--sub)" />
              </button>
              {open === t.id && (
                <div className="pb-3 pl-1 space-y-2 fade-in">
                  {t.id !== 'wrong' && <div><Label>范围</Label><div className="flex flex-wrap gap-1.5">{SCOPES.map((x) => <Chip key={x} sm on={scope === x} onClick={() => setScope(x)}>{x}</Chip>)}</div>
                    {scope === '清单' && <div className="flex flex-wrap gap-1.5 mt-1.5">{s.lists.map((l) => <Chip key={l.id} sm on={listId === l.id} onClick={() => setListId(l.id)}>{l.name} {l.keys.length}</Chip>)}</div>}
                    {scope === '单元' && <div className="flex items-center gap-2 mt-1.5 text-sm">单元<input type="number" min={1} max={120} value={unit} onChange={(e) => setUnit(Math.max(1, Math.min(120, +e.target.value || 1)))} className="w-16 h-8 rounded-lg px-2" style={{ background: 'var(--card)', border: '1px solid var(--line)' }} /></div>}</div>}
                  <div><Label>数量或时间盒</Label><div className="flex flex-wrap gap-1.5">{['10 题', '20 题', '30 题', '5 分钟', '10 分钟'].map((x) => <Chip key={x} sm on={n === x} onClick={() => setN(x)}>{x}</Chip>)}</div></div>
                  <div><Label>提示强度</Label><div className="flex flex-wrap gap-1.5">{['跟随设置', '更多', '无'].map((x) => <Chip key={x} sm on={hint === x} onClick={() => setHint(x)}>{x}</Chip>)}</div></div>
                  <div className="flex justify-end"><Btn onClick={() => start(t.id)}>开始</Btn></div>
                </div>)}
            </div>
          ))}
        </div>
        <p className="text-xs text-sub px-1">弱点最弱维度:{wk2.n ? DIM_NAMES[wk2.dims.slice(0, 4).indexOf(Math.min(...wk2.dims.slice(0, 4)))] : '—'}</p>
      </> : (
        <div className="card px-3 hair">
          {[{ n: '体检', d: '40 题自适应 · 找到起点', go: () => startSession(buildPlacement()) }, { n: '阶段检测', d: '每 500 词 / 200 短语抽检', go: () => runAction('stage') }, { n: '单元挑战', d: '单元内词与短语混合,含默写', go: () => { const u = Math.max(1, Math.min(120, Math.ceil(Object.keys(s.items).filter((k) => !isPhraseKey(k)).length / 50))); const ks = [...WORDS.filter((w) => w.unit === u).map((w) => wk(w.id)).slice(0, 14), ...PHRASES.filter((p) => p.unit === u).map((p) => pk(p.id)).slice(0, 6)]; const ses = buildTrain('use', '单元', 20, '无', ks); ses.title = `单元 ${u} 挑战`; startSession(ses); } }, { n: '考前测试', d: '高频词默写与短语产出', go: () => { const ks = WORDS.filter((w) => w.frq < 14000).slice(0, 30).map((w) => wk(w.id)); startSession(buildTrain('spell', '弱点', 20, '无', ks)); } }].map((x) => <button key={x.n} className="row hv" style={{ minHeight: 52 }} onClick={x.go}><Icon n="check" c="var(--sub)" /><div className="flex-1"><div className="font-medium">{x.n}</div><div className="text-sm text-sub">{x.d}</div></div><Icon n="chev" s={16} c="var(--sub)" /></button>)}
        </div>
      )}
    </div>
  );
}

/* ================= 计划 ================= */
export function Plan() {
  const s = useS(); const pc = planCalc(s); const c = counts(s); const wk2 = weakSpots(s);
  const learnedW = c.w.learning + c.w.review + c.w.mastered; const learnedP = c.p.learning + c.p.review + c.p.mastered;
  const [wkSel, setWk] = useState('');
  const ds = useMemo(() => { const out: { d: string; cw: number; cp: number }[] = []; let cw = 0, cp = 0; const keys = Object.keys(s.days).sort(); keys.forEach((k) => { cw += s.days[k].nw; cp += s.days[k].np; out.push({ d: k, cw, cp }); }); return out; }, [s.ver]);
  const W = 320, H = 110; const totalDays = Math.max(14, ds.length + 10, pc.days > 0 ? 30 : 14); const goalW = pc.rn.w;
  const mapX = (i: number) => 8 + (i / totalDays) * (W - 16); const mapY = (v: number, mx: number) => H - 10 - (v / mx) * (H - 24);
  const actual = ds.map((p, i) => `${mapX(i)},${mapY(p.cw, goalW)}`).join(' ');
  const planLine = `${mapX(0)},${mapY(0, goalW)} ${mapX(totalDays)},${mapY(Math.min(goalW, s.settings.dailyNew * totalDays), goalW)}`;
  const forecast = Array.from({ length: 14 }, (_, i) => dueKeys(Date.now() + i * DAY + DAY / 2).filter((k) => getS().items[k].due < Date.now() + (i + 1) * DAY).length);
  const maxF = Math.max(1, ...forecast);
  const weeks = 26; const heat: number[][] = Array.from({ length: weeks }, (_, w2) => Array.from({ length: 7 }, (_, d) => { const t0 = Date.now() - ((weeks - 1 - w2) * 7 + (6 - d)) * DAY; const x = s.days[dayKey(t0)]; return x ? x.n : 0; }));
  const mx = Math.max(1, ...heat.flat());
  const ms = [500, 1000, 2000, 3000, 4000, 5000, 5500, 6000];
  const est = 3500 + learnedW + Math.round((s.plan.known.reduce((a, b, i) => a + b * META.tiers[i].words, 0)));
  const wkAct = (() => { let n = 0, ok = 0, t = 0; for (let i = 0; i < 7; i++) { const x = s.days[dayKey(Date.now() - i * DAY)]; if (x) { n += x.nw; ok += x.ok; t += x.n; } } return { n, acc: t ? ok / t : 0 }; })();
  const adjust = (m: 'up' | 'keep' | 'down') => { const old = s.settings.dailyNew; const nv = m === 'up' ? Math.round(old * 1.2) : m === 'down' ? Math.max(5, Math.round(old * 0.8)) : old; const patch = { settings: { dailyNew: old } }; mutate((st) => { st.settings.dailyNew = nv; }); receipt(m === 'keep' ? '保持不变' : `每日新词 ${old}→${nv}`, { patch, scope: 'plan' }); };
  const prevDays = (n2: number) => Math.ceil(pc.remW / Math.max(1, n2));
  return (
    <div className="max-w-[720px] mx-auto space-y-3">
      <ReceiptLine scope="plan" />
      <div className="card p-3 space-y-2">
        <div className="flex items-center"><div className="font-semibold flex-1">进度曲线</div><Chip sm onClick={() => (location.hash = '#/settings?focus=goal')}>目标 {s.plan.target}{s.plan.exam ? ' · ' + s.plan.exam.slice(5) : ''}</Chip></div>
        <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="进度曲线"><line x1="8" y1={H - 10} x2={W - 8} y2={H - 10} stroke="var(--line)" /><polyline points={planLine} fill="none" stroke="var(--sub)" strokeDasharray="4 3" strokeWidth="1.4" />{actual && <polyline points={actual} fill="none" stroke="var(--accent)" strokeWidth="2" />}</svg>
        <div className="flex gap-6 items-end"><div><div className="f-head text-[28px]">{learnedW}<span className="text-sm text-sub"> / {goalW} 词</span></div><Prog v={learnedW / goalW} w="w-32" /></div><div><div className="f-head text-[28px]">{learnedP}<span className="text-sm text-sub"> / {pc.rn.p} 短语</span></div><Prog v={learnedP / pc.rn.p} w="w-32" c="var(--pos-v)" /></div></div>
        <div className="text-sm text-sub">预测 {fmtDate(pc.finish)} 完成 · 每日约 {pc.minutes} 分钟{pc.need && pc.need.w > s.settings.dailyNew ? ` · 考试前需每日新词 ${pc.need.w}` : ''}</div>
        {pc.need && pc.need.w > s.settings.dailyNew * 1.3 && <div className="card p-2 text-sm space-y-1.5"><div>按目前速度赶不上考试,选一个:</div><div className="flex flex-wrap gap-1.5"><Chip onClick={() => { mutate((st) => { st.plan.dailyMin += 20; st.settings.dailyNew = pc.need!.w; }); receipt('已提高每日量', { scope: 'plan' }); }}>增加时间 → 每日 {pc.need.w} 词</Chip><Chip onClick={() => { mutate((st) => { st.plan.target = '6.5'; }); receipt('已调整目标范围', { scope: 'plan' }); }}>调整目标范围</Chip><Chip onClick={() => (location.hash = '#/settings?focus=goal')}>延后考试</Chip></div></div>}
      </div>
      <div className="card p-3 space-y-2"><div className="flex items-center"><div className="font-semibold flex-1">每日训练计划</div><Btn v="s" onClick={() => { location.hash = '#/settings?q=训练计划'; }}>设置</Btn></div>
        {s.settings.planDrills.length ? <div className="flex gap-1.5 flex-wrap">{PLAN_DRILLS.filter((drill) => s.settings.planDrills.includes(drill.id)).map((drill) => <Chip key={drill.id} sm onClick={() => startSession(buildTrain(drill.id, drill.id === 'wrong' ? '错题' : '弱点', 12, '跟随设置'))}>{drill.label} · 开始</Chip>)}</div> : <div className="text-sm text-sub">还没有安排训练。可在设置中选择训练项目，它们会同步出现在今日计划。</div>}
      </div>
      <div className="card p-3"><div className="font-semibold mb-2">里程碑</div><div className="flex flex-wrap gap-2">{ms.map((m) => <div key={m} className="flex flex-col items-center gap-0.5"><i className="dot" style={{ width: 22, height: 22, background: learnedW >= m ? 'var(--accent)' : 'var(--line)' }} /><span className="text-[11px] text-sub">{m}</span></div>)}<div className="flex flex-col items-center gap-0.5 ml-2"><i className="dot" style={{ width: 22, height: 22, background: learnedP >= 200 ? 'var(--pos-v)' : 'var(--line)' }} /><span className="text-[11px] text-sub">200 短语</span></div></div></div>
      <div className="card p-3 space-y-2"><div className="font-semibold">复习预测</div>
        <div className="flex items-end gap-1 h-14">{forecast.map((v, i) => <div key={i} className="flex-1 rounded-sm" title={`${i} 天后 ${v}`} style={{ height: `${Math.max(4, (v / maxF) * 100)}%`, background: i === 0 ? 'var(--warn)' : 'var(--accent)', opacity: .8 }} />)}</div>
        <div className="overflow-x-auto nosb"><div className="flex gap-[3px]" role="img" aria-label="近半年热力图">{heat.map((col, i) => <div key={i} className="flex flex-col gap-[3px]">{col.map((v, j) => <i key={j} style={{ width: 9, height: 9, borderRadius: 2, background: v ? `color-mix(in srgb, var(--accent) ${20 + Math.round((v / mx) * 80)}%, var(--line))` : 'var(--line)' }} />)}</div>)}</div></div></div>
      <div className="card p-3 space-y-2.5"><div className="font-semibold">薄弱点</div>
        {wk2.n < 5 ? <p className="text-sm text-sub">再学几个词就会显示你的薄弱点</p> : <>
          <div className="space-y-1">{DIM_NAMES.map((d, i) => <div key={d} className="flex items-center gap-2 text-sm"><span className="w-10 text-sub">{d}</span><div className="flex-1"><Prog v={wk2.dims[i]} h={5} c={i === wk2.dims.indexOf(Math.min(...wk2.dims)) ? 'var(--warn)' : 'var(--accent)'} /></div><span className="w-9 text-right text-xs text-sub">{Math.round(wk2.dims[i] * 100)}%</span></div>)}</div>
          {wk2.topics[0] && <div className="flex items-center gap-2 text-sm"><span className="text-sub w-10">主题</span><span className="flex-1">{META.topics[wk2.topics[0].t]} 正确率 {Math.round(wk2.topics[0].acc * 100)}%</span><Btn v="s" onClick={() => { const ks = Object.keys(s.items).filter((k) => !isPhraseKey(k) && getWord(keyId(k)).topic === wk2.topics[0].t); startSession(buildTrain('recall', '弱点', 15, '跟随设置', ks)); }}>专项</Btn></div>}
          {wk2.poss[0] && <div className="flex items-center gap-2 text-sm"><span className="text-sub w-10">词性</span><span className="flex-1">{{ n: '名词', v: '动词', a: '形容词', d: '副词' }[wk2.poss[0].p]} 正确率 {Math.round(wk2.poss[0].acc * 100)}%</span><Btn v="s" onClick={() => { const ks = Object.keys(s.items).filter((k) => !isPhraseKey(k) && getWord(keyId(k)).p === wk2.poss[0].p); startSession(buildTrain('recall', '弱点', 15, '跟随设置', ks)); }}>专项</Btn></div>}
          <div className="flex flex-wrap gap-1.5 text-sm">{Object.entries(wk2.causes).map(([k, v]) => <Chip key={k} sm>{{ nolisten: '没听清', spell: '拼错', confuse: '混淆', unknown: '完全不会' }[k]} {v}</Chip>)}{s.confuse.length > 0 && <Chip sm>易混对 {s.confuse.length}</Chip>}</div></>}</div>
      <div className="card p-3 space-y-2"><div className="font-semibold">词汇量估计与周报</div><div className="flex items-baseline gap-2"><span className="f-head text-[36px]">{est.toLocaleString('en-US').replace(/,/g, ' ')}</span><span className="text-sub text-sm">估计词汇量 = 基础 3500 + 本书已学</span></div>
        <div className="text-sm text-sub">近 7 天新学 {wkAct.n} 词 · 正确率 {Math.round(wkAct.acc * 100)}% · 计划 {s.settings.dailyNew * 7}</div>
        <div className="flex gap-1.5 flex-wrap" onMouseLeave={() => setWk('')}>{([['up', '提速 +20%', Math.round(s.settings.dailyNew * 1.2)], ['keep', '保持', s.settings.dailyNew], ['down', '放缓 −20%', Math.round(s.settings.dailyNew * 0.8)]] as const).map(([m, l]) => <Chip key={m} onClick={() => adjust(m)}><span onMouseEnter={() => setWk(m)}>{l}</span></Chip>)}</div>
        {wkSel && <div className="text-xs text-sub fade-in">预览:完成日期 {fmtDate(new Date(Date.now() + prevDays(wkSel === 'up' ? Math.round(s.settings.dailyNew * 1.2) : wkSel === 'down' ? Math.round(s.settings.dailyNew * 0.8) : s.settings.dailyNew) * DAY))}</div>}</div>
    </div>
  );
}
export { Empty, DimDots, examDays, setUI, flushNow, rangeN, applyPatch, snap, getPhrase, buildFromKeys, TIER_NAMES, TRAIN_INFO, BigRing };
