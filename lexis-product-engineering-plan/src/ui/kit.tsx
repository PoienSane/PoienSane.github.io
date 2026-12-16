import { ReactNode, useEffect, useRef, useState, useSyncExternalStore, CSSProperties } from 'react';
import { Word, Phrase, getWord, getPhrase, isPhraseKey, keyId, META, POS_COLOR, POS_SHORT, TIER_NAMES, formMap, wk, pk, PTYPE_NAMES } from '../lib/data';
import { useS, toggleFlag, stateOf, item, receipt, undoReceipt, haptic, touchRecent, mutate, snap } from '../lib/store';
import { speak } from '../lib/engine';

/* ---------------- UI 状态(浮层:仅 L1 抽屉 / L2 对话框 / L3 命令面板) ---------------- */
export type Drawer = { type: 'obj' | 'notes' | 'lists' | 'queue' | 'mini' | 'master' | 'keys' | 'sess'; key?: string } | null;
type UI = { drawer: Drawer; cmd: boolean; guide: boolean; dialog: null | { title: string; body: string; confirm: string; word: string; run: () => void }; input: boolean };
let ui: UI = { drawer: null, cmd: false, guide: false, dialog: null, input: false };
const uiSubs = new Set<() => void>();
export const useUI = () => useSyncExternalStore((f) => { uiSubs.add(f); return () => uiSubs.delete(f); }, () => ui);
export function setUI(p: Partial<UI>) { ui = { ...ui, ...p }; uiSubs.forEach((f) => f()); }
export const openObj = (key: string) => { touchRecent(key); setUI({ drawer: { type: 'obj', key } }); };
export const closeTop = () => { if (ui.dialog) setUI({ dialog: null }); else if (ui.cmd) setUI({ cmd: false }); else if (ui.drawer) setUI({ drawer: null }); else if (ui.guide) setUI({ guide: false }); else return false; return true; };

/* ---------------- 图标(Lexis Glyphs · 24 网格 · 线宽 1.5 · 墨点签名) ---------------- */
const P: Record<string, ReactNode> = {
  today: <><rect x="4" y="5" width="16" height="15" rx="3" /><path d="M4 10h16M9 3v4M15 3v4" /><circle cx="15.5" cy="15" r="1.4" fill="currentColor" stroke="none" /></>,
  lib: <><path d="M5 4h4v16H5zM11 4h4v16h-4z" /><path d="M17.5 5.5l3 .8-3.6 13.4-3-.8" /></>,
  map: <><circle cx="6" cy="6" r="1.4" /><circle cx="12" cy="9" r="1.4" /><circle cx="18" cy="6" r="1.4" /><circle cx="8" cy="15" r="1.4" /><circle cx="16" cy="17" r="1.8" fill="currentColor" /><path d="M6 6l6 3 6-3M12 9l-4 6M12 9l4 8" /></>,
  train: <><rect x="4" y="4" width="16" height="16" rx="4" /><circle cx="8.5" cy="12" r="1" fill="currentColor" /><circle cx="12" cy="12" r="1" fill="currentColor" /><circle cx="15.5" cy="12" r="1.6" fill="currentColor" /></>,
  plan: <><path d="M4 18l5-6 4 3 7-9" /><circle cx="20" cy="6" r="1.6" fill="currentColor" stroke="none" /><path d="M4 20h16" /></>,
  settings: <><path d="M4 7h10M18 7h2M4 17h2M10 17h10" /><circle cx="16" cy="7" r="2" /><circle cx="8" cy="17" r="2" /></>,
  go: <><path d="M6 5l8 7-8 7z" strokeLinejoin="round" /><circle cx="17" cy="12" r="1" fill="currentColor" stroke="none" /><circle cx="20" cy="12" r=".8" fill="currentColor" stroke="none" opacity=".5" /></>,
  pause: <><path d="M9 5v5M9 14v5M15 5v14" /><circle cx="9" cy="12" r="1.1" fill="currentColor" stroke="none" /></>,
  guide: <><circle cx="12" cy="12" r="8.5" /><path d="M14.8 9.2l-1.4 4.2-4.2 1.4 1.4-4.2z" /><circle cx="12" cy="12" r="1" fill="currentColor" stroke="none" /></>,
  cmd: <><rect x="3.5" y="5" width="17" height="14" rx="3.5" /><path d="M8 10l3 2-3 2" /><circle cx="14.5" cy="14" r="1" fill="currentColor" stroke="none" /></>,
  star: <path d="M12 4l2.4 5 5.4.7-4 3.7 1 5.4L12 16.2 7.2 18.8l1-5.4-4-3.7 5.4-.7z" strokeLinejoin="round" />,
  starOn: <><path d="M12 4l2.4 5 5.4.7-4 3.7 1 5.4L12 16.2 7.2 18.8l1-5.4-4-3.7 5.4-.7z" fill="currentColor" strokeLinejoin="round" /><circle cx="12" cy="12" r="1.2" fill="var(--canvas)" stroke="none" /></>,
  later: <><path d="M7 4h10v16l-5-4-5 4z" strokeLinejoin="round" /><circle cx="12" cy="10" r="1.1" fill="currentColor" stroke="none" /></>,
  laterOn: <><path d="M7 4h10v16l-5-4-5 4z" fill="currentColor" strokeLinejoin="round" /><circle cx="12" cy="10" r="1.1" fill="var(--canvas)" stroke="none" /></>,
  list: <><path d="M9 7h11M9 12h11M9 17h11" /><circle cx="5" cy="7" r="1" fill="currentColor" stroke="none" /><circle cx="5" cy="12" r="1" fill="currentColor" stroke="none" /><circle cx="5" cy="17" r="1" fill="currentColor" stroke="none" /></>,
  note: <><path d="M6 4h9l3 3v13H6z" strokeLinejoin="round" /><path d="M9 11h6M9 15h4" /></>,
  drill: <><rect x="4" y="4" width="16" height="16" rx="4" /><circle cx="8.5" cy="12" r="1" fill="currentColor" /><circle cx="12" cy="12" r="1" fill="currentColor" /><circle cx="15.5" cy="12" r="1.6" fill="currentColor" /></>,
  write: <><path d="M4 19h16" /><rect x="8" y="5" width="8" height="10" rx="2" /><circle cx="12" cy="17.8" r="1" fill="currentColor" stroke="none" /></>,
  speaker: <><path d="M5 10v4h3l4 3V7l-4 3z" strokeLinejoin="round" /><path d="M15.5 9.5a3.5 3.5 0 010 5M18 7a7 7 0 010 10" /></>,
  slow: <><path d="M5 10v4h3l4 3V7l-4 3z" strokeLinejoin="round" /><path d="M16 12h4" /></>,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  x: <path d="M6 6l12 12M18 6L6 18" />,
  more: <><circle cx="6" cy="12" r="1.2" fill="currentColor" /><circle cx="12" cy="12" r="1.2" fill="currentColor" /><circle cx="18" cy="12" r="1.2" fill="currentColor" /></>,
  back: <path d="M14 6l-6 6 6 6" />,
  chev: <path d="M9 6l6 6-6 6" />,
  down: <path d="M6 9l6 6 6-6" />,
  filter: <path d="M4 5h16l-6 8v6l-4-2v-4z" strokeLinejoin="round" />,
  undo: <><path d="M9 7L4 12l5 5" /><path d="M4 12h10a5 5 0 010 10" transform="translate(0 -5)" /></>,
  hide: <><path d="M4 12s3.5-6 8-6 8 6 8 6-3.5 6-8 6-8-6-8-6z" /><path d="M5 19L19 5" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  copy: <><rect x="8" y="8" width="11" height="11" rx="2.5" /><path d="M5 15V6a2 2 0 012-2h9" /></>,
  master: <><circle cx="12" cy="12" r="8" /><path d="M8.5 12.5l2.5 2.5 4.5-5" /></>,
  relearn: <><path d="M5 12a7 7 0 1112 5" /><path d="M5 6v6h6" /></>,
  mic: <><rect x="9" y="4" width="6" height="10" rx="3" /><path d="M6 11a6 6 0 0012 0M12 17v3" /></>,
  heart: <path d="M12 19s-7-4.5-7-10a4 4 0 017-2.5A4 4 0 0119 9c0 5.500-7 10-7 10z" />,
  sel: <><rect x="4" y="4" width="16" height="16" rx="4" /><path d="M8.5 12.5l2.5 2.5 4.5-5" /></>,
  sort: <><path d="M7 5v14M4 16l3 3 3-3M17 19V5M14 8l3-3 3 3" /></>,
  moon: <path d="M19 14.5A7.500 7.500 0 019.500 5 7.500 7.500 0 1019 14.500z" />,
};
export function Icon({ n, s = 20, c, sw = 1.5, style }: { n: string; s?: number; c?: string; sw?: number; style?: CSSProperties }) {
  return <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={c || 'currentColor'} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" style={style} aria-hidden>{P[n]}</svg>;
}

/* ---------------- 状态环(7 种) ---------------- */
const RC: Record<string, string> = { new: 'var(--sub)', learning: 'var(--pos-n)', review: 'var(--warn)', mastered: 'var(--mas)', leech: 'var(--bad)', hid: 'var(--sub)', later: 'var(--accent)' };
export function Ring({ st, s = 16 }: { st: string; s?: number }) {
  const c = RC[st] || 'var(--sub)'; const r = 6.5;
  return (
    <svg width={s} height={s} viewBox="0 0 20 20" aria-label={st} role="img" style={{ flex: 'none' }}>
      {st === 'new' && <circle cx="10" cy="10" r={r} fill="none" stroke={c} strokeWidth="1.6" strokeDasharray="2.4 2.2" />}
      {st === 'learning' && <><circle cx="10" cy="10" r={r} fill="none" stroke={c} strokeWidth="1.6" /><path d="M10 10V3.500A6.500 6.500 0 0116.500 10z" fill={c} /></>}
      {st === 'review' && <><circle cx="10" cy="10" r={r} fill="none" stroke={c} strokeWidth="1.6" /><path d="M10 3.500A6.500 6.500 0 0110 16.500z" fill={c} /></>}
      {st === 'mastered' && <><circle cx="10" cy="10" r="7.600" fill={c} /><path d="M6.800 10.200l2.200 2.200 4.200-4.400" fill="none" stroke="var(--canvas)" strokeWidth="1.700" strokeLinecap="round" /></>}
      {st === 'leech' && <><path d="M16.200 7.200A6.500 6.500 0 1112 3.700" fill="none" stroke={c} strokeWidth="1.700" strokeLinecap="round" /><circle cx="15" cy="5" r="1.500" fill={c} /></>}
      {st === 'hid' && <><circle cx="10" cy="10" r={r} fill="none" stroke={c} strokeWidth="1.600" /><path d="M5 15L15 5" stroke={c} strokeWidth="1.600" /></>}
      {st === 'later' && <><circle cx="10" cy="10" r={r} fill="none" stroke={c} strokeWidth="1.600" /><path d="M8 6.500h4v7l-2-1.500-2 1.500z" fill={c} /></>}
    </svg>
  );
}
export function DiffDots({ D }: { D: number }) { const n = Math.max(1, Math.min(5, Math.round((D - 55) / 9))); return <span className="inline-flex gap-[3px]" title={`难度 ${D}`} aria-label={`难度 ${n}/5`}>{[0, 1, 2, 3, 4].map((i) => <i key={i} className="dot" style={{ width: 5, height: 5, background: i < n ? 'var(--ink)' : 'var(--line)' }} />)}</span>; }
export function DimDots({ dims, names, size = 9 }: { dims: number[]; names: string[]; size?: number }) {
  return <span className="inline-flex gap-1.5">{names.map((nm, i) => <span key={nm} title={`${nm} ${Math.round(dims[i] * 100)}%`} className="inline-flex flex-col items-center gap-0.5"><i className="dot" style={{ width: size, height: size, background: `color-mix(in srgb, var(--accent) ${Math.round(Math.max(0.1, Math.min(1, dims[i])) * 100)}%, var(--line))` }} /></span>)}</span>;
}
export function Prog({ v, w = 'w-full', h = 4, c = 'var(--accent)' }: { v: number; w?: string; h?: number; c?: string }) { return <div className={`${w} rounded-full overflow-hidden`} style={{ height: h, background: 'var(--line)' }}><div style={{ width: `${Math.max(0, Math.min(100, v * 100))}%`, height: '100%', background: c, borderRadius: 999, transition: 'width 240ms var(--ease)' }} /></div>; }
export function BigRing({ v, s = 56, c = 'var(--accent)', children, w = 6 }: { v: number; s?: number; c?: string; children?: ReactNode; w?: number }) {
  const r = (s - w) / 2; const L = 2 * Math.PI * r;
  return <span className="relative inline-flex items-center justify-center" style={{ width: s, height: s }}><svg width={s} height={s} style={{ position: 'absolute', transform: 'rotate(-90deg)' }}><circle cx={s / 2} cy={s / 2} r={r} fill="none" stroke="var(--line)" strokeWidth={w} /><circle cx={s / 2} cy={s / 2} r={r} fill="none" stroke={c} strokeWidth={w} strokeLinecap="round" strokeDasharray={L} strokeDashoffset={L * (1 - Math.max(0, Math.min(1, v)))} style={{ transition: 'stroke-dashoffset 600ms var(--ease)' }} /></svg><span className="relative">{children}</span></span>;
}

/* ---------------- 基础控件 ---------------- */
export function Btn({ v = 'p', lg, children, onClick, disabled, why, className = '', wait, done, style, type }: { v?: 'p' | 's' | 't' | 'd'; lg?: boolean; children: ReactNode; onClick?: (e: any) => void; disabled?: boolean; why?: string; className?: string; wait?: boolean; done?: boolean; style?: CSSProperties; type?: 'button' | 'submit' }) {
  const [shake, setShake] = useState(false); const [msg, setMsg] = useState('');
  const lp = useRef<any>(null);
  const toks = className.split(/\s+/).filter(Boolean); const isL = (t: string) => /^(w-full|flex-.+|m[btlr]-.+|self-.+)$/.test(t);
  const lay = toks.filter(isL).join(' '); const rest = toks.filter((t) => !isL(t)).join(' ') + (toks.includes('w-full') || /flex-/.test(lay) ? ' w-full' : '');
  return (
    <span className={`relative inline-flex ${lay}`} style={style}>
      <button type={type || 'button'} className={`btn btn-${v} ${lg ? 'lg' : ''} ${disabled ? 'dis' : ''} ${shake ? 'shake' : ''} ${wait ? 'wait' : ''} ${rest}`} aria-disabled={disabled}
        onClick={(e) => { if (disabled) { setShake(true); setMsg(why || '现在还不能用'); setTimeout(() => { setShake(false); setMsg(''); }, 1600); return; } haptic(8); onClick?.(e); }}
        onPointerDown={() => { lp.current = null; }}>{done ? <Icon n="check" s={18} /> : children}</button>
      {msg && <span className="absolute left-0 top-full mt-1 text-xs whitespace-nowrap text-sub fade-in z-10" role="status" aria-live="polite">{msg}</span>}
    </span>
  );
}
export function Chip({ on, children, onClick, sm, x }: { on?: boolean; children: ReactNode; onClick?: () => void; sm?: boolean; x?: boolean }) { return <button type="button" className={`chip ${sm ? 'sm' : ''} ${on ? 'on' : ''}`} onClick={onClick} aria-pressed={on}>{children}{x && <Icon n="x" s={12} />}</button>; }
export function Seg<T extends string>({ v, opts, onChange, cls = '' }: { v: T; opts: [T, string][]; onChange: (v: T) => void; cls?: string }) { return <div className={`seg ${cls}`} role="tablist">{opts.map(([k, l]) => <button key={k} role="tab" aria-selected={v === k} className={v === k ? 'on' : ''} onClick={() => { haptic(6); onChange(k); }}>{l}</button>)}</div>; }
export function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) { return <button role="switch" aria-checked={on} aria-label={label} onClick={() => { haptic(8); onChange(!on); }} className="relative flex-none rounded-full tap" style={{ width: 40, height: 22, background: on ? 'var(--accent)' : 'var(--line)', transition: 'background 160ms' }}><i className="absolute top-[2px] rounded-full" style={{ width: 18, height: 18, left: on ? 20 : 2, background: on ? 'var(--acc-ink)' : 'var(--sub)', transition: 'left 160ms var(--ease)' }} /></button>; }
export function Slider({ v, min, max, step = 1, onChange, label }: { v: number; min: number; max: number; step?: number; onChange: (n: number) => void; label: string }) { return <input type="range" aria-label={label} value={v} min={min} max={max} step={step} onChange={(e) => onChange(+e.target.value)} className="w-32" style={{ accentColor: 'var(--accent)' }} />; }
export function Empty({ icon, text, action, onAction }: { icon: string; text: string; action?: string; onAction?: () => void }) { return <div className="flex flex-col items-center gap-3 py-10 text-center"><Icon n={icon} s={40} c="var(--sub)" /><p className="text-sub">{text}</p>{action && <Btn v="s" onClick={onAction}>{action}</Btn>}</div>; }
export function Label({ children }: { children: ReactNode }) { return <div className="text-xs font-semibold text-sub mb-1 tracking-wide">{children}</div>; }
export const Hair = () => <div style={{ height: 1, background: 'var(--line)' }} />;

/* ---------------- 回执(联动看得见,原位一行,可撤销) ---------------- */
export function ReceiptLine({ scope }: { scope?: string }) {
  const s = useS(); const r = s.receipts[0]; const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!r) return;
    const remaining = 6000 - (Date.now() - r.ts);
    if (remaining <= 0) { setNow(Date.now()); return; }
    const timer = window.setTimeout(() => setNow(Date.now()), remaining + 20);
    return () => window.clearTimeout(timer);
  }, [r?.id, r?.ts]);
  if (!r || now - r.ts > 6000) return null;
  if (scope && r.scope && r.scope !== scope && scope !== '*') return null;
  return (
    <div className="flex items-center gap-2 text-[13px] px-2 py-1 rounded-lg fade-in" style={{ background: 'var(--accsoft)', color: 'var(--accent)' }} role="status" aria-live="polite">
      <span className="inkdot" /><span className="font-medium flex-1 truncate">{r.text}</span>
      {r.patch && <button className="font-semibold underline underline-offset-2" onClick={() => undoReceipt(r.id)}>撤销</button>}
      {r.link && <button className="opacity-90" onClick={() => { location.hash = r.link!; }}>查看 ›</button>}
    </div>
  );
}

/* ---------------- 字体渲染卡 ---------------- */
const TOPIC_H = [215, 340, 150, 200, 8, 42, 262, 180, 305, 28, 285, 95, 55];
export const topicTint = (t: number) => `color-mix(in srgb, hsl(${TOPIC_H[t % 13]} 60% 55%) 8%, var(--surface))`;
const SEGC: Record<string, string> = { p: 'var(--accent)', r: 'var(--pos-v)', s: 'var(--sub)' };
export type Size = 'inline' | 'list' | 'mini' | 'card' | 'hero';
export function WordHead({ w, size, color = false, maxW }: { w: Word; size: number; color?: boolean; maxW?: number }) {
  const letters: { ch: string; segc?: string; under: boolean; gap: boolean }[] = [];
  const segs = color && w.seg.length && w.seg.map((s) => s[0]).join('') === w.w ? w.seg : null;
  const segIdx: number[] = []; if (segs) segs.forEach((s, i) => { for (let k = 0; k < s[0].length; k++) segIdx.push(i); });
  let pos = 0;
  w.sy.forEach((sy, si) => { for (let k = 0; k < sy.length; k++) { letters.push({ ch: sy[k], segc: segs ? (si >= 0 ? SEGC[segs[segIdx[pos]][1]] : undefined) : undefined, under: si === w.st && w.sy.length > 1, gap: k === sy.length - 1 && si < w.sy.length - 1 }); pos++; } });
  const fs = Math.max(size > 40 ? 32 : 18, Math.min(size * Math.min(1, 10 / Math.max(10, w.w.length * 0.9)), maxW ? maxW / (w.w.length * 0.5) : 999));
  // 按音节分组,长词在音节点处换行
  const groups: typeof letters[] = []; let cur: typeof letters = [];
  letters.forEach((l) => { cur.push(l); if (l.gap) { groups.push(cur); cur = []; } }); if (cur.length) groups.push(cur);
  return (
    <span className="f-head inline-flex flex-wrap items-baseline" style={{ fontSize: fs, lineHeight: 1.0 }} aria-label={w.w}>
      {groups.map((g, gi) => (
        <span key={gi} className="whitespace-nowrap inline-flex items-baseline">
          <span style={{ borderBottom: g[0].under ? `${Math.max(2, fs / 24)}px solid var(--ink)` : undefined, paddingBottom: g[0].under ? 1 : 0 }}>{g.map((l, i) => <span key={i} style={{ color: l.segc }}>{l.ch}</span>)}</span>
          {gi < groups.length - 1 && <i className="dot" style={{ width: 3, height: 3, background: 'var(--sub)', margin: `0 ${Math.max(2, fs / 14)}px`, alignSelf: 'center', opacity: .8 }} />}
        </span>
      ))}
    </span>
  );
}
const ROLEC: Record<string, string> = { v: 'var(--pos-v)', n: 'var(--pos-n)', p: 'var(--pos-p)' };
const SLOTH: Record<string, string> = { sth: '事物', sb: '某人', X: 'X', Y: 'Y', Z: 'Z', '…': '内容' };
export function PhraseHead({ p, size, roles = true }: { p: Phrase; size: number; roles?: boolean }) {
  return (
    <span className="f-head" style={{ fontSize: size, lineHeight: 1.08 }}>
      {p.tk.map((t, i) => {
        const slot = p.rl[i] === 's' || SLOTH[t]; const sp = i > 0 && !/^[,.?]$/.test(t) ? ' ' : '';
        return <span key={i}>{sp}{slot ? <span className="slot" style={{ fontSize: Math.max(11, Math.min(13, size / 2.6)) }}>〔{SLOTH[t] || '内容'}〕</span> : <span style={roles && ROLEC[p.rl[i]] ? { borderBottom: `${size > 24 ? 2 : 1.5}px solid ${ROLEC[p.rl[i]]}`, paddingBottom: 1 } : undefined}>{t}</span>}</span>;
      })}
    </span>
  );
}
export function SpeakBtn({ text, lang, slow, label, tone }: { text: string; lang?: string; slow?: boolean; label?: string; tone?: string }) {
  return <button className="ibtn tap" aria-label={label || '发音'} onClick={(e) => { e.stopPropagation(); speak(text, lang, slow ? 0.55 : 0.95); haptic(8); }} style={{ color: tone }}><Icon n={slow ? 'slow' : 'speaker'} s={18} /></button>;
}
export function RegLine({ v }: { v: number }) { return <span className="inline-flex items-center gap-1 text-[11px] text-sub" aria-label="语域"><span>口</span><span className="relative inline-block" style={{ width: 48, height: 2, background: 'var(--line)' }}><i className="dot absolute" style={{ left: `calc(${v * 100}% - 3px)`, top: -2, background: 'var(--accent)' }} /></span><span>书</span></span>; }
export function FontCard({ k, size = 'card', onClick, dblFav = true, showMeaning = true }: { k: string; size?: Size; onClick?: () => void; dblFav?: boolean; showMeaning?: boolean }) {
  const s = useS(); const ph = isPhraseKey(k); const st = stateOf(k); const clicks = useRef(0); const timer = useRef<any>(null);
  const w = ph ? null : getWord(keyId(k)); const p = ph ? getPhrase(keyId(k)) : null;
  const big = typeof window !== 'undefined' && window.innerWidth >= 768; const ws = ({ S: 0.85, M: 1, L: 1.15, XL: 1.3 } as any)[s.settings.wordSize] || 1;
  const click = () => { clicks.current++; clearTimeout(timer.current); timer.current = setTimeout(() => { const n = clicks.current; clicks.current = 0; if (n >= 2 && dblFav) { toggleFlag(k, 'fav'); } else { speak(ph ? p!.p : w!.w, undefined); onClick?.(); } }, 230); };
  if (size === 'inline') return <span className="f-body">{ph ? p!.p : w!.w}</span>;
  if (size === 'list') return <span className="inline-flex items-center gap-2 min-w-0"><span className="dot" style={{ background: ph ? 'var(--pos-p)' : POS_COLOR[w!.p], flex: 'none' }} />{ph ? <PhraseHead p={p!} size={17} roles={false} /> : <span className="f-head truncate" style={{ fontSize: 18 }}>{w!.w}</span>}</span>;
  if (size === 'mini') return <div className="flex items-center gap-2 flex-wrap">{ph ? <PhraseHead p={p!} size={26} /> : <WordHead w={w!} size={28} />}{!ph && <span className="f-ipa text-sub text-[15px]">/{w!.ipa}/</span>}<SpeakBtn text={ph ? p!.p : w!.w} /></div>;
  const hero = size === 'hero'; const fsz = (hero ? (big ? 72 : 48) : (big ? 44 : 36)) * ws; const pz = hero ? (big ? 44 : 30) : big ? 40 : 30;
  const tint = ph ? topicTint(5 + p!.t) : topicTint(w!.topic);
  const cover = s.settings.cover === 'image' ? `radial-gradient(circle at 88% 16%, color-mix(in srgb, var(--accent) 40%, transparent) 0 18%, transparent 19%), radial-gradient(circle at 94% 108%, ${tint} 0 34%, transparent 35%), linear-gradient(135deg, color-mix(in srgb, var(--accent) 18%, var(--surface)), var(--card))` : tint;
  return (
    <div className="relative rounded-2xl select-none tap" style={{ background: cover, padding: hero ? '20px 18px 16px' : '14px 14px 12px', border: '1px solid var(--line)' }} onClick={click} role="button" aria-label={`${ph ? p!.p : w!.w},单击发音,双击收藏`}>
      <div className="absolute top-3 right-3 flex items-center gap-2">{!ph && !hero ? <DiffDots D={w!.D} /> : null}<Ring st={st} s={hero ? 20 : 17} />{s.items[k]?.fav ? <Icon n="starOn" s={15} c="var(--warn)" /> : null}</div>
      <div className="pr-16" style={{ minHeight: hero ? 56 : 44 }}>{ph ? <PhraseHead p={p!} size={pz * ws} /> : <WordHead w={w!} size={fsz} color maxW={hero ? (typeof window !== 'undefined' && window.innerWidth >= 1024 ? 235 : Math.min(560, (typeof window !== 'undefined' ? window.innerWidth : 390) - 110)) : 230} />}</div>
      {!ph && hero && <div className="flex items-center gap-3 mt-3 text-sub"><DiffDots D={w!.D} /><span className="text-xs">{TIER_NAMES[w!.tier]} · {w!.cefr} · D{w!.D}</span></div>}
      {ph && <div className="flex items-center gap-3 mt-2.5 text-sub text-xs"><span className="inline-flex items-center gap-1.5"><Icon n="list" s={14} />{PTYPE_NAMES[p!.t]}</span><RegLine v={p!.rg} />{hero && <span>{TIER_NAMES[p!.tier]}</span>}</div>}
      {!ph && !hero && showMeaning && <div className="mt-1.5 text-sm text-sub f-zh" style={{ fontWeight: 500 }}>{w!.zh}</div>}
    </div>
  );
}
export function Freq({ w }: { w: Word }) { return <div className="text-xs text-sub">通用语料第 {w.frq.toLocaleString('en-US').replace(/,/g, ' ')} 位{w.ac ? ' · 学术词表' : ''}</div>; }

/* ---------------- 句子:句中任意词可点 → 内联迷你卡 ---------------- */
export function MiniCard({ k, onClose }: { k: string; onClose?: () => void }) {
  const ph = isPhraseKey(k); const st = stateOf(k); const it = item(k);
  const w = ph ? null : getWord(keyId(k)); const p = ph ? getPhrase(keyId(k)) : null;
  const add = () => { const patch = snap([k]); mutate((s) => { const x = s.items[k] || (s.items[k] = { st: 'new', due: 0, S: 0, dif: 5, reps: 0, lap: 0, err: 0, sp: 0, spRecent: 0, dims: [0, 0, 0, 0, 0], h: '', last: 0, cons: 0 }); x.later = 1; delete x.hid; }); receipt('已加入今日', { patch, scope: 'mini' }); };
  return (
    <div className="card p-3 my-2 fade-in" style={{ background: 'var(--accsoft)', borderColor: 'transparent' }}>
      <div className="flex items-start justify-between gap-2"><FontCard k={k} size="mini" /><button className="ibtn" onClick={onClose} aria-label="收起"><Icon n="x" s={16} /></button></div>
      <div className="mt-1 f-zh text-[17px]">{ph ? p!.g : <><span className="font-semibold italic text-xs mr-1.5" style={{ color: POS_COLOR[w!.p], fontFamily: 'var(--f-body)' }}>{POS_SHORT[w!.p]}</span>{w!.zh}</>}</div>
      <div className="flex items-center gap-1 mt-2"><Ring st={st} s={15} /><span className="text-xs text-sub mr-auto">{it.fav ? '已收藏 · ' : ''}{ph ? PTYPE_NAMES[p!.t] : TIER_NAMES[w!.tier]}</span>
        <Btn v="t" onClick={() => toggleFlag(k, 'fav')}>{it.fav ? '已收藏' : '收藏'}</Btn>
        {st === 'new' && <Btn v="t" onClick={add}>加入学习</Btn>}
        <Btn v="t" onClick={() => { setUI({ drawer: { type: 'obj', key: k } }); }}>打开 ›</Btn></div>
      <ReceiptLine scope="mini" />
    </div>
  );
}
export function Sent({ en, zh, target, forms, g, size = 17, showZh = true, locked, tts = true }: { en: string; zh?: string; target?: string; forms?: string[]; g?: number; size?: number; showZh?: boolean; locked?: boolean; tts?: boolean }) {
  const [open, setOpen] = useState<string | null>(null); const fm = formMap();
  const tg = new Set([target, ...(forms || [])].filter(Boolean).map((x) => x!.toLowerCase()));
  const parts = en.split(/(\b[A-Za-z][A-Za-z'’-]*\b)/);
  return (
    <div>
      <div className="flex items-start gap-1">
        <p className="f-body flex-1" style={{ fontSize: size }}>
          {parts.map((t, i) => {
            const lw = t.toLowerCase(); const id = fm.get(lw); const isT = tg.has(lw);
            if (!/^[A-Za-z]/.test(t)) return <span key={i}>{t}</span>;
            if (locked || (!id && !isT)) return <span key={i} className={isT ? 'uline' : ''}>{t}</span>;
            return <span key={i} className={`wlink ${isT ? 'hit' : ''}`} onClick={(e) => { e.stopPropagation(); setOpen(open === 'w' + id ? null : 'w' + id!); }}>{t}</span>;
          })}
        </p>
        {tts && <SpeakBtn text={en} label="朗读句子" />}
      </div>
      {g ? <div className="text-[11px] text-sub mt-0.5">句型示意</div> : null}
      {showZh && <div className={`text-sm zh-note mt-0.5 ${zh ? 'text-sub' : 'text-sub/70'}`}>{zh?.trim() || '暂无中文译文'}</div>}
      {open && <MiniCard k={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

/* ---------------- L1 抽屉 ---------------- */
export function DrawerShell({ title, children, onClose, wide }: { title: ReactNode; children: ReactNode; onClose: () => void; wide?: boolean }) {
  const y0 = useRef<number | null>(null); const [dy, setDy] = useState(0);
  return (
    <div className="fixed inset-0 z-40 flex md:justify-end items-end md:items-stretch" role="dialog" aria-modal="true">
      <div className="absolute inset-0 scrim fade-in" onClick={onClose} />
      <div className="pop relative drawer-in flex flex-col w-full md:w-[460px] max-h-[88vh] md:max-h-none md:h-full rounded-t-[20px] md:rounded-none md:rounded-l-[20px]" style={{ boxShadow: 'var(--shadow2)', transform: dy ? `translateY(${dy}px)` : undefined, maxWidth: wide ? 560 : undefined }}>
        <div className="flex items-center gap-2 px-4 pt-3 pb-2 touch-none" onPointerDown={(e) => { y0.current = e.clientY; (e.target as any).setPointerCapture?.(e.pointerId); }} onPointerMove={(e) => { if (y0.current != null) setDy(Math.max(0, e.clientY - y0.current)); }} onPointerUp={() => { if (dy > 90) onClose(); setDy(0); y0.current = null; }}>
          <span className="md:hidden absolute left-1/2 -translate-x-1/2 top-1.5 w-9 h-1 rounded-full" style={{ background: 'var(--line)' }} />
          <div className="font-semibold flex-1 truncate">{title}</div><button className="ibtn" onClick={onClose} aria-label="关闭"><Icon n="x" /></button>
        </div>
        <div className="scroll flex-1 px-4 pb-6">{children}</div>
      </div>
    </div>
  );
}
export function useVV() {
  const [h, setH] = useState(typeof window !== 'undefined' ? window.innerHeight : 800);
  useEffect(() => { const v = window.visualViewport; if (!v) return; const f = () => setH(v.height); f(); v.addEventListener('resize', f); return () => v.removeEventListener('resize', f); }, []);
  return h;
}
export const batch = { keys: [] as string[] };
export { META, wk, pk };
