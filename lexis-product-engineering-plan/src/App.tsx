import { Component, ReactNode, useEffect, useRef, useState } from 'react';
import { useS, getS, mutate, receipt, DAY, dayKey } from './lib/store';
import { nextAction, examDays, startSession, buildReview, planCalc } from './lib/engine';
import { Icon, BigRing, Btn, Chip, DrawerShell, useUI, setUI, closeTop, openObj, ReceiptLine } from './ui/kit';
import { WordDetail, PhraseDetail, Drawers } from './ui/obj';
import { SessionPage } from './ui/Session';
import { Today, Train, Plan, runAction } from './ui/pages1';
import { Library } from './ui/Library';
import { Settings } from './ui/Settings';
import { Command, Guide, Onboarding, Dialog, LogoMark } from './ui/Overlays';
import { getWord, getPhrase, keyLabel } from './lib/data';

function useHash() {
  const [h, setH] = useState(location.hash || '#/');
  useEffect(() => { const f = () => setH(location.hash || '#/'); window.addEventListener('hashchange', f); return () => window.removeEventListener('hashchange', f); }, []);
  const [path, qs] = h.replace(/^#\/?/, '').split('?');
  return { h, parts: path.split('/'), params: new URLSearchParams(qs || '') };
}
const NAV: [string, string, string][] = [['', '今日', 'today'], ['lib', '词库', 'lib'], ['train', '训练', 'train'], ['plan', '计划', 'plan']];
const LABEL: Record<string, string> = { '': '今日', lib: '词库', train: '训练', plan: '计划', settings: '设置', w: '词条', p: '短语', session: '学习' };
const hist: string[] = [];

export default function App() {
  const s = useS(); const u = useUI(); const { h, parts, params } = useHash(); const route = parts[0];
  const na = nextAction(s); const [lost, setLost] = useState(false); const changes = useRef<number[]>([]); const gKey = useRef(0);
  const [onb, setOnb] = useState(!s.flags.onboarded && !Object.keys(s.items).length && !s.session);
  /* ---------- 主题与设置落到根节点 ---------- */
  useEffect(() => {
    const r = document.documentElement; const st = s.settings; const hour = new Date().getHours();
    r.dataset.theme = st.theme; r.dataset.accent = st.accent; r.dataset.font = st.fontPack; r.dataset.density = st.density; r.dataset.night = st.night && (hour >= 22 || hour < 5) ? '1' : '0';
    r.style.setProperty('--la', String(st.lineAdj)); r.classList.toggle('reduce', st.reduceMotion);
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', st.theme === 'paper' ? '#FAF7F2' : '#0A0D12');
  }, [s.settings.theme, s.settings.accent, s.settings.fontPack, s.settings.density, s.settings.night, s.settings.lineAdj, s.settings.reduceMotion]);
  useEffect(() => { document.title = s.session ? `● 继续 ${s.session.i}/${s.session.tasks.length - 1} · Lexis` : 'Lexis · 雅思高阶 6000 词 + 2400 短语'; }, [s.session?.i, !!s.session]);
  /* ---------- 每日检查:考前模式 / 欢迎回来 / 连续未达标 ---------- */
  useEffect(() => {
    const st = getS(); const now = Date.now();
    if (Object.keys(st.items).length && now - st.lastOpen > 7 * DAY) mutate((x) => { x.flags.welcomeBack = 1; });
    mutate((x) => { x.lastOpen = now; });
    const ed = examDays(st);
    if (ed >= 0 && ed <= 14 && !st.flags.examMode) { const old = { retention: st.settings.retention }; mutate((x) => { x.flags.examMode = 1; x.settings.retention = 95; }); receipt('已进入考前模式', { patch: { settings: old }, scope: 'today' }); }
    if (st.lastDay !== dayKey() && Object.keys(st.items).length) {
      const miss = [1, 2, 3].every((i) => (st.days[dayKey(now - i * DAY)]?.nw || 0) < st.settings.dailyNew * 0.5) && now - st.created > 3 * DAY;
      if (miss) { if (st.settings.intel === 'auto') { const old = st.settings.dailyNew; const nv = Math.max(5, Math.round(old * 0.8)); mutate((x) => { x.settings.dailyNew = nv; }); receipt(`每日新词 ${old}→${nv}`, { patch: { settings: { dailyNew: old } }, scope: 'today' }); } else receipt('近3天未达标·建议降量', { link: '#/settings', scope: 'today' }); }
      mutate((x) => { x.lastDay = dayKey(); });
    }
  }, []);
  /* ---------- 返回栈 / 迷路识别 ---------- */
  useEffect(() => { if (hist[hist.length - 1] !== h) { hist.push(h); if (hist.length > 50) hist.splice(0, hist.length - 50); } const t = Date.now(); changes.current = [...changes.current.filter((x) => t - x < 60000), t]; if (changes.current.length >= 5 && getS().session && route !== 'session' && !u.input) { if (!getS().flags.lostSnooze || t - getS().flags.lostSnooze > 600000) setLost(true); } window.scrollTo(0, 0); }, [h]);
  /* ---------- 键盘 ---------- */
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      document.body.classList.toggle('kb', e.key === 'Tab' || document.body.classList.contains('kb') && !['Enter', ' '].includes(e.key) ? true : document.body.classList.contains('kb'));
      const tg = e.target as HTMLElement; const inInput = tg?.tagName === 'INPUT' || tg?.tagName === 'TEXTAREA';
      if (e.key === 'Escape') { if (closeTop()) { e.preventDefault(); } return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setUI({ cmd: !getUI().cmd }); return; }
      if (inInput || getUI().cmd) return;
      if (e.key === '/') { e.preventDefault(); setUI({ cmd: true }); return; }
      if (e.key === '?') { setUI({ guide: true }); return; }
      if (route === 'session') return;
      const now = Date.now();
      if (e.key.toLowerCase() === 'g') { gKey.current = now; return; }
      if (now - gKey.current < 1200) { const k = e.key.toLowerCase(); const m: Record<string, string> = { t: '#/', l: '#/lib', r: '#/train', p: '#/plan' }; if (m[k]) location.hash = m[k]; else if (k === 'c') runAction(nextAction().id); else if (k === 'b') { hist.pop(); location.hash = hist.pop() || '#/'; } gKey.current = 0; }
    };
    window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f);
  }, [route]);
  const getUI = () => (window as any).__ui || u;
  (window as any).__ui = u;
  const goBack = () => { hist.pop(); const prev = hist.pop(); location.hash = prev || '#/'; };
  const prevHash = hist.length > 1 ? hist[hist.length - 2] : '#/';
  const prevLabel = (() => { const pr = prevHash.replace(/^#\/?/, '').split(/[?/]/)[0]; const q = new URLSearchParams(prevHash.split('?')[1] || '').get('q'); return `${LABEL[pr] || '今日'}${q ? ' · ' + q : ''}`; })();
  const detail = route === 'w' || route === 'p';
  const sess = s.session; const showDock = !!sess && route !== '' && route !== 'session' && !u.input && !u.cmd;
  const hideNav = u.input || route === 'session' || u.cmd || detail;
  const centerLabel = na.id === 'continue' || na.id === 'yesterday' ? '继续' : na.id === 'review' ? '复习' : na.id === 'done' ? '完成' : na.id === 'learn' ? '开始' : na.label.slice(0, 4);
  const prog = sess ? sess.i / Math.max(1, sess.tasks.length - 1) : 0;
  const run = () => runAction(na.id, getS().flags.timebox || 0);
  const left = s.settings.hand === 'left';
  const Dock = sess && showDock ? (
    <button className="card flex items-center gap-3 px-3 h-12 w-full tap fade-in text-left" style={{ borderRadius: 14, background: 'var(--pop)', borderColor: 'var(--popline)', boxShadow: 'var(--shadow2)' }} onClick={() => (location.hash = '#/session')} aria-label="继续学习">
      <BigRing v={prog} s={28} w={3.5}><i className="dot" style={{ width: 5, height: 5, background: 'var(--accent)' }} /></BigRing>
      <div className="flex-1 min-w-0 leading-tight"><div className="text-sm font-semibold truncate">继续 · {sess.title}</div><div className="text-[11px] text-sub truncate">{sess.i}/{sess.tasks.length - 1} · 约 {Math.max(1, Math.round((sess.tasks.length - sess.i) * 0.45))} 分钟 · 停在 {sess.tasks[sess.i] ? keyLabel(sess.tasks[sess.i].key).slice(0, 18) : '末尾'}</div></div><Icon n="chev" s={16} c="var(--sub)" />
    </button>
  ) : null;
  if (route === 'session') return <><SessionPage /><Overlays /></>;
  return (
    <div className="h-full flex" style={{ background: 'var(--canvas)' }}>
      {/* 桌面左栏 */}
      <aside className="hidden lg:flex flex-col w-[216px] flex-none px-3 py-4 gap-1" style={{ borderRight: '1px solid var(--line)' }}>
        <div className="flex items-center gap-2 px-2 mb-3"><LogoMark /><span className="f-head text-xl">Lexis</span></div>
        <Btn lg className="w-full mb-2" onClick={run}><Icon n={na.id === 'continue' ? 'go' : 'go'} s={18} />{na.label}</Btn>
        <div className="text-[11px] text-sub px-2 pb-2 truncate">{na.sub}</div>
        {[...NAV.slice(0, 2), ['lib?seg=map', '地图', 'map'], ...NAV.slice(2)].map(([r, l, ic]) => { const on = (r === '' ? route === '' : route === r.split('?')[0] && (r.includes('map') ? params.get('seg') === 'map' : params.get('seg') !== 'map')); return <a key={l} href={'#/' + r} className="row hv" style={{ background: on ? 'var(--accsoft)' : undefined, color: on ? 'var(--accent)' : undefined, fontWeight: on ? 600 : 500 }}><Icon n={ic} s={20} /><span className="flex-1">{l}</span>{on && <i className="inkdot" />}</a>; })}
        <div className="flex-1" />
        <a href="#/settings" className="row hv" style={{ color: route === 'settings' ? 'var(--accent)' : undefined }}><Icon n="settings" s={20} /><span>设置</span></a>
      </aside>
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="flex-none flex items-center gap-1 px-3 h-12" style={{ borderBottom: '1px solid var(--line)' }}>
          {detail || route === 'settings' ? <button className="btn-t btn" onClick={goBack} aria-label="返回" style={{ minWidth: 0, padding: '0 6px', height: 32 }}><Icon n="back" s={18} />{detail ? prevLabel : '返回'}</button> : <div className="flex items-center gap-2 lg:hidden"><LogoMark s={22} /><span className="font-semibold">{LABEL[route] || '今日'}</span></div>}
          <div className="hidden lg:block font-semibold">{!detail && route !== 'settings' ? LABEL[route] || '今日' : ''}</div>
          <div className="flex-1 flex justify-center">{showDock && <div className="hidden lg:block w-[360px]">{Dock}</div>}</div>
          <button className="ibtn" onClick={() => setUI({ guide: true })} aria-label="指引"><Icon n="guide" /></button>
          <button className="ibtn" onClick={() => setUI({ cmd: true })} aria-label="命令"><Icon n="cmd" />{s.settings.showKeys && <span className="kbd hidden md:inline-flex absolute -bottom-1 -right-2 bg-[var(--canvas)]">K</span>}</button>
          <button className="ibtn" onClick={() => (location.hash = '#/settings')} aria-label="设置"><Icon n="settings" /></button>
        </header>
        {lost && <div className="flex items-center gap-2 px-3 py-1.5 text-sm fade-in" style={{ background: 'var(--accsoft)', color: 'var(--accent)' }}><span className="flex-1">要回到学习吗?</span><Btn v="t" onClick={() => { setLost(false); location.hash = '#/session'; }}>继续</Btn><Btn v="t" onClick={() => { setLost(false); mutate((x) => { x.flags.lostSnooze = Date.now(); }); }}>稍后</Btn></div>}
        <main className="flex-1 scroll px-3 md:px-6 py-3" style={{ paddingBottom: hideNav ? 24 : 150 }}>
          <Boundary key={h}>
          {route === '' && <Today />}
          {route === 'lib' && <Library params={params} />}
          {route === 'train' && <Train />}
          {route === 'plan' && <Plan />}
          {route === 'settings' && <Settings params={params} />}
          {route === 'w' && <div className="max-w-[1000px] mx-auto"><FromLine />{<WordDetail id={Math.max(1, Math.min(6000, +parts[1] || 1))} />}</div>}
          {route === 'p' && <div className="max-w-[1000px] mx-auto"><FromLine />{<PhraseDetail id={Math.max(1, Math.min(2400, +parts[1] || 1))} />}</div>}
          </Boundary>
        </main>
        {/* 底部堆栈:继续坞 + 底栏(最多 2 项) */}
        {!hideNav && <div className="lg:hidden fixed left-0 right-0 bottom-0 z-20 safe-b" style={{ background: 'var(--canvas)' }}>
          {showDock && <div className="px-3 pb-1.5 pt-1.5">{Dock}</div>}
          <nav className="flex items-end h-[58px]" style={{ borderTop: '1px solid var(--line)', flexDirection: 'row' }}>
            {[NAV[0], NAV[1], null, NAV[2], NAV[3]].map((n) => n ? (
              <a key={n[1]} href={'#/' + n[0]} className="flex-1 flex flex-col items-center justify-center gap-0.5 h-full tap" style={{ color: route === n[0] ? 'var(--accent)' : 'var(--sub)' }} aria-current={route === n[0] ? 'page' : undefined}><Icon n={n[2]} s={22} /><span className="text-[11px] font-medium">{n[1]}</span>{route === n[0] && <i className="inkdot absolute" style={{ marginTop: 50 }} />}</a>
            ) : (
              <div key="c" className="flex-1 flex flex-col items-center justify-end h-full pb-1 relative" style={{ transform: left ? 'none' : 'none' }}>
                <button className="absolute -top-5 flex flex-col items-center justify-center rounded-full tap" style={{ width: 62, height: 62, background: 'var(--accent)', color: 'var(--acc-ink)', boxShadow: 'inset 0 1px 0 rgba(255,255,255,.28), inset 0 -3px 0 rgba(0,0,0,.28), var(--shadow2)', border: '3px solid var(--canvas)' }} onClick={run} aria-label={na.label}>
                  {sess && <svg width="62" height="62" className="absolute -inset-[3px]" style={{ transform: 'rotate(-90deg)' }}><circle cx="34" cy="34" r="30" fill="none" stroke="var(--acc-ink)" strokeOpacity=".25" strokeWidth="3" /><circle cx="34" cy="34" r="30" fill="none" stroke="var(--acc-ink)" strokeWidth="3" strokeLinecap="round" strokeDasharray={188} strokeDashoffset={188 * (1 - prog)} /></svg>}
                  <Icon n="go" s={22} /><span className="text-[11px] font-semibold -mt-0.5">{centerLabel}</span></button>
                <span className="text-[11px] text-transparent">学</span>
              </div>))}
          </nav></div>}
      </div>
      <Overlays />
      {onb && <Onboarding onDone={() => setOnb(false)} />}
    </div>
  );
}
class Boundary extends Component<{ children: ReactNode }, { err: string }> {
  state = { err: '' };
  static getDerivedStateFromError(e: Error) { return { err: String(e.message || e) }; }
  render() { return this.state.err ? <div className="p-6 text-center space-y-3"><p>这一页出了点问题</p><p className="text-xs text-sub">{this.state.err}</p><Btn v="s" onClick={() => { location.hash = '#/'; this.setState({ err: '' }); }}>回到今日</Btn></div> : this.props.children; }
}
function FromLine() { const p = hist.length > 1 ? hist[hist.length - 2] : '#/'; const r = p.replace(/^#\/?/, '').split(/[?/]/)[0]; return <div className="text-xs text-sub mb-2">来自:{LABEL[r] || '今日'}</div>; }
function Overlays() {
  const u = useUI(); const s = useS();
  useEffect(() => { document.body.style.overflow = u.drawer || u.cmd || u.guide ? 'hidden' : ''; }, [u.drawer, u.cmd, u.guide]);
  return (
    <>
      {u.drawer && u.drawer.type === 'queue' && <QueueDrawer onClose={() => setUI({ drawer: null })} />}
      {u.drawer && u.drawer.type !== 'queue' && <Drawers d={u.drawer} onClose={() => setUI({ drawer: null })} />}
      {u.guide && <Guide onClose={() => setUI({ guide: false })} />}
      {u.cmd && <Command onClose={() => setUI({ cmd: false })} />}
      <Dialog />
      <div className="sr-only" aria-live="polite">{s.receipts[0] && Date.now() - s.receipts[0].ts < 3000 ? s.receipts[0].text : ''}</div>
    </>
  );
}
function QueueDrawer({ onClose }: { onClose: () => void }) {
  const s = useS(); const ses = s.session; if (!ses) return null;
  const rest = ses.tasks.slice(ses.i).filter((t) => t.kind !== 'sum');
  return (
    <DrawerShell title={`本组队列 · 剩 ${rest.length}`} onClose={onClose}>
      <div className="hair">{rest.slice(0, 60).map((t, i) => <button key={i} className="row hv" onClick={() => { onClose(); openObj(t.key); }}><span className="w-6 text-xs text-sub f-mono">{i + 1}</span><span className="flex-1 f-body">{keyLabel(t.key)}</span><Chip sm>{t.kind === 'card' ? '识记' : t.qt}</Chip></button>)}</div>
      <div className="flex gap-2 mt-3"><Btn v="s" onClick={() => { mutate((x) => { x.session = null; }); onClose(); location.hash = '#/'; receipt('已结束本轮·已答保留', { scope: 'today' }); }}>结束本轮</Btn></div><ReceiptLine scope="*" />
    </DrawerShell>
  );
}
export { getWord, getPhrase, startSession, buildReview, planCalc };
