import { useSyncExternalStore } from 'react';
import { WORDS, PHRASES, wk, pk, isPhraseKey, keyId, getWord, getPhrase, keyLabel, WORD_RANGE, PHRASE_RANGE } from './data';

export type Dim = 0 | 1 | 2 | 3 | 4; // 识别 回忆 听力 拼写 运用 (短语: 识别 补全 产出)
export const DIM_NAMES = ['识别', '回忆', '听力', '拼写', '运用'];
export const PDIM_NAMES = ['识别', '补全', '产出'];
export type Item = {
  st: 'new' | 'learning' | 'review' | 'mastered';
  fav?: 1; later?: 1; hid?: 1; leech?: 1;
  due: number; S: number; dif: number; reps: number; lap: number; err: number; sp: number; spRecent: number;
  dims: number[]; h: string; note?: string; last: number; cons: number; stable?: number; pend?: number; chk?: number; ts?: number; mn?: 1;
  cause?: string[];
};
export type PlanDrill = 'recall' | 'listen' | 'spell' | 'use' | 'confuse' | 'wrong';
export const PLAN_DRILLS: { id: PlanDrill; label: string; desc: string }[] = [
  { id: 'recall', label: '认忆', desc: '词义提取' }, { id: 'listen', label: '听辨', desc: '听音辨词' },
  { id: 'spell', label: '默写', desc: '拼写回忆' }, { id: 'use', label: '语境运用', desc: '例句填空与搭配' },
  { id: 'confuse', label: '易混辨析', desc: '区分相近词' }, { id: 'wrong', label: '错题重练', desc: '回顾近期错误' },
];
export type Settings = {
  theme: 'ink' | 'paper' | 'black' | 'contrast'; accent: string; fontPack: 'classic' | 'modern' | 'easy'; density: 'compact' | 'std' | 'loose'; lineAdj: number;
  cover: 'font' | 'image'; dailyNew: number; dailyPhrase: number; retention: number; inlineSpell: 'on' | 'hard' | 'off'; tempo: 'smart' | 'manual' | 'quick'; focus: 'balanced' | 'writing' | 'speaking';
  feedback: 'low' | 'std' | 'high'; hand: 'right' | 'left'; keymap: 'default' | 'single' | 'vim'; intel: 'suggest' | 'auto'; groupSize: number; phraseGroup: number; predict: boolean; sound: boolean; haptic: boolean;
  accent2: 'en-GB' | 'en-US'; night: boolean; reduceMotion: boolean; showAll: boolean; wordSize: 'S' | 'M' | 'L' | 'XL'; dailyReview: number; scheduler: 'fsrs' | 'classic' | 'sm2';
  leechAt: number; masterCheck: boolean; showKeys: boolean; swipeR: 'fav' | 'later'; boxMode: 'boxes' | 'line'; preset: 'relax' | 'std' | 'sprint' | 'custom';
  hidden: string[]; pinned: string[]; collapse: boolean; planDrills: PlanDrill[];
};
export const DEFAULTS: Settings = {
  theme: 'ink', accent: 'blue', fontPack: 'classic', density: 'std', lineAdj: 0, cover: 'font', dailyNew: 20, dailyPhrase: 8, retention: 90, inlineSpell: 'on', tempo: 'smart',
  focus: 'balanced', feedback: 'std', hand: 'right', keymap: 'default', intel: 'suggest', groupSize: 6, phraseGroup: 4, predict: true, sound: true, haptic: true, accent2: 'en-GB', night: true,
  reduceMotion: false, showAll: false, wordSize: 'M', dailyReview: 220, scheduler: 'fsrs', leechAt: 4, masterCheck: true, showKeys: false, swipeR: 'fav', boxMode: 'boxes', preset: 'std',
  hidden: [], pinned: [], collapse: false, planDrills: [],
};
export type Task = { key: string; kind: 'card' | 'q' | 'sum'; qt?: string; seed: number; src: string; step?: string; grp?: number; hint?: number };
export type Session = {
  id: string; kind: 'learn' | 'review' | 'train' | 'test' | 'mini' | 'light' | 'stage'; title: string; tasks: Task[]; i: number; phase: 'ask' | 'fb'; typed: string; sel: number; known: Record<string, number>;
  res: { key: string; qt: string; ok: boolean; ms: number; grade: number; hint: number; cause?: string }[]; start: number; active: number; paused?: number; box?: number; tray: string[]; sync: number; last: number;
  fb?: { ok: boolean; grade: number; near?: boolean }; ret?: string; tries?: number; repeat?: number; sumDots?: number[]; marked?: string[];
};
export type Receipt = { id: string; text: string; ts: number; patch?: Patch; link?: string; scope?: string; log?: boolean };
export type Patch = { items?: Record<string, Item | null>; lists?: List[]; settings?: Partial<Settings>; plan?: Plan };
export type List = { id: string; name: string; keys: string[]; smart?: string; sys?: 1; daily?: number };
export type Plan = { target: string; exam: string; focus: 'balanced' | 'writing' | 'speaking'; dailyMin: number; start: number; known: number[]; tested?: boolean; light?: string };
export type DayStat = { nw: number; np: number; rv: number; ms: number; ok: number; n: number; sp?: number; sps?: number };
export type State = {
  ver: number; items: Record<string, Item>; lists: List[]; settings: Settings; plan: Plan; days: Record<string, DayStat>; session: Session | null;
  receipts: Receipt[]; log: { t: number; k: string; d?: string }[]; confuse: [number, number][]; flags: Record<string, number>; recent: string[]; schemes: { name: string; s: Partial<Settings> }[];
  hints: Record<string, number>; created: number; lastOpen: number; suggestions: Record<string, number>; hidSuggest: Record<string, number>; lastDay?: string;
};

const KEY = 'lexis.v14.state';
export const DAY = 86400000;
export function dayKey(t = Date.now()) { return new Date(t - 4 * 3600000).toISOString().slice(0, 10); }
export const newItem = (): Item => ({ st: 'new', due: 0, S: 0, dif: 5, reps: 0, lap: 0, err: 0, sp: 0, spRecent: 0, dims: [0, 0, 0, 0, 0], h: '', last: 0, cons: 0 });

function initial(): State {
  const sys: List[] = [
    { id: 'sys-recent', name: '最近学过', keys: [], sys: 1 }, { id: 'sys-leech', name: '顽固词', keys: [], sys: 1 },
    { id: 'sys-later', name: '稍后', keys: [], sys: 1 }, { id: 'sys-spell', name: '默写巩固', keys: [], sys: 1 },
    { id: 'sm-week', name: '本周易错', keys: [], sys: 1, smart: 'errors:>0' }, { id: 'sm-forget', name: '即将遗忘', keys: [], sys: 1, smart: 'due:<2' },
  ];
  return {
    ver: 1, items: {}, lists: sys, settings: { ...DEFAULTS }, plan: { target: '6.5', exam: '', focus: 'balanced', dailyMin: 65, start: Date.now(), known: [0, 0, 0, 0] },
    days: {}, session: null, receipts: [], log: [], confuse: [], flags: {}, recent: [], schemes: [], hints: {}, created: Date.now(), lastOpen: Date.now(), suggestions: {}, hidSuggest: {},
  };
}
function normalizeSettings(saved: Partial<Settings> & { autoAdv?: number } = {}): Settings {
  const next = { ...DEFAULTS, ...saved, tempo: saved.tempo || (saved.autoAdv === 0 ? 'manual' : 'smart') } as Settings & { autoAdv?: number };
  delete next.autoAdv;
  next.planDrills = Array.isArray(saved.planDrills) ? saved.planDrills.filter((id): id is PlanDrill => PLAN_DRILLS.some((drill) => drill.id === id)) : [];
  return next;
}
function load(): State {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) { const s = JSON.parse(raw); const b = initial(); return { ...b, ...s, settings: normalizeSettings(s.settings), plan: { ...b.plan, ...s.plan } }; }
  } catch { /* ignore */ }
  return initial();
}
let S: State = load();
const subs = new Set<() => void>();
let saveT: any = 0;
function persist() { clearTimeout(saveT); saveT = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* quota */ } }, 250); }
export function flushNow() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* */ } }
export function getS() { return S; }
export function mutate(fn: (s: State) => void) { fn(S); S = { ...S, ver: S.ver + 1 }; persist(); subs.forEach((f) => f()); }
export function useS(): State { return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => S); }
window.addEventListener('beforeunload', flushNow);
document.addEventListener('visibilitychange', () => { if (document.hidden) flushNow(); });

export function item(k: string): Item { return S.items[k] || newItem(); }
export function ensure(s: State, k: string): Item { return s.items[k] || (s.items[k] = newItem()); }

/* ---------- 回执与撤销 ---------- */
export function snap(keys: string[]): Patch { const items: Record<string, Item | null> = {}; for (const k of keys) items[k] = S.items[k] ? JSON.parse(JSON.stringify(S.items[k])) : null; return { items, lists: JSON.parse(JSON.stringify(S.lists)) }; }
export function receipt(text: string, o: { patch?: Patch; link?: string; scope?: string } = {}) {
  const r: Receipt = { id: Math.random().toString(36).slice(2), text: text.slice(0, 14), ts: Date.now(), ...o };
  mutate((s) => { s.receipts = [r, ...s.receipts].slice(0, 40); s.log.push({ t: Date.now(), k: '系统决策', d: text }); if (s.log.length > 600) s.log.splice(0, 100); });
}
export function applyPatch(p: Patch) {
  mutate((s) => {
    if (p.items) for (const [k, v] of Object.entries(p.items)) { if (v) s.items[k] = v; else delete s.items[k]; }
    if (p.lists) s.lists = p.lists;
    if (p.settings) s.settings = { ...s.settings, ...p.settings };
    if (p.plan) s.plan = p.plan;
  });
}
export function undoReceipt(id: string) {
  const r = S.receipts.find((x) => x.id === id);
  if (r?.patch) { applyPatch(r.patch); mutate((s) => { s.receipts = s.receipts.filter((x) => x.id !== id); s.log.push({ t: Date.now(), k: '撤销', d: r.text }); }); }
}

/* ---------- 对象动作(一个对象、一套动作) ---------- */
export type Act = 'fav' | 'later' | 'master' | 'relearn' | 'hide';
export function toggleFlag(k: string, f: 'fav' | 'later' | 'hid') {
  const patch = snap([k]); const was = !!item(k)[f];
  mutate((s) => { const it = ensure(s, k); if (it[f]) delete it[f]; else it[f] = 1; if (f === 'later' && it.later) delete it.hid; if (f === 'hid' && it.hid) delete it.later; syncSys(s); });
  const txt = f === 'fav' ? (was ? '已取消收藏' : '已收藏') : f === 'later' ? (was ? '已取消稍后' : '已放入稍后·优先排入') : was ? '已取消隐藏' : '已隐藏';
  receipt(txt, { patch, link: f === 'fav' ? '#/lib?seg=lists' : undefined, scope: 'act' });
  haptic(12);
}
export function syncSys(s: State) {
  const by = (id: string) => s.lists.find((l) => l.id === id)!;
  const ks = Object.keys(s.items);
  by('sys-later').keys = ks.filter((k) => s.items[k].later);
  by('sys-leech').keys = ks.filter((k) => s.items[k].leech);
  by('sys-spell').keys = ks.filter((k) => s.items[k].sp >= 2 && !isPhraseKey(k) && s.items[k].spRecent > 0);
  by('sys-recent').keys = s.recent.slice(0, 40);
  by('sm-week').keys = ks.filter((k) => s.items[k].err > 0 && Date.now() - s.items[k].last < 7 * DAY);
  by('sm-forget').keys = ks.filter((k) => s.items[k].st !== 'new' && s.items[k].due < Date.now() + 2 * DAY && s.items[k].due > 0).slice(0, 200);
}
export function setNote(k: string, note: string) { mutate((s) => { const it = ensure(s, k); if (note.trim()) it.note = note.trim(); else delete it.note; }); }
export function relearn(k: string) {
  const patch = snap([k]);
  mutate((s) => { const it = ensure(s, k); it.st = 'learning'; it.S = 0.5; it.due = Date.now(); it.dims = it.dims.map((d) => d * 0.4); it.cons = 0; delete it.pend; delete it.chk; });
  receipt('已重学·今日复习', { patch, scope: 'act' });
}
export function addToList(listId: string, keys: string[]) {
  const patch = snap([]); let added = 0;
  mutate((s) => { const l = s.lists.find((x) => x.id === listId); if (!l || l.sys) return; for (const k of keys) if (!l.keys.includes(k)) { l.keys.push(k); added++; } });
  receipt(added ? `已加入清单 ${added}` : '已在清单中', { patch, link: '#/lib?seg=lists', scope: 'act' });
}
export function newList(name: string, keys: string[] = [], smart?: string) {
  const id = 'l' + Date.now().toString(36);
  mutate((s) => { s.lists.push({ id, name: name.slice(0, 12) || '新清单', keys: [...keys], smart }); });
  return id;
}
export function haptic(ms: number | number[]) { if (S.settings.haptic && 'vibrate' in navigator) try { navigator.vibrate(ms); } catch { /* */ } }
export function touchRecent(k: string) { mutate((s) => { s.recent = [k, ...s.recent.filter((x) => x !== k)].slice(0, 30); }); }

/* ---------- 统计 ---------- */
export function today(s = S): DayStat { return s.days[dayKey()] || { nw: 0, np: 0, rv: 0, ms: 0, ok: 0, n: 0 }; }
export function bump(s: State, f: Partial<DayStat>) { const k = dayKey(); const d = s.days[k] || (s.days[k] = { nw: 0, np: 0, rv: 0, ms: 0, ok: 0, n: 0 }); for (const [a, b] of Object.entries(f)) (d as any)[a] = ((d as any)[a] || 0) + (b as number); }
export function counts(s = S) {
  const c = { w: { new: 0, learning: 0, review: 0, mastered: 0, leech: 0, later: 0, hid: 0, fav: 0 }, p: { new: 0, learning: 0, review: 0, mastered: 0, leech: 0, later: 0, hid: 0, fav: 0 } };
  let wl = 0, pl = 0;
  for (const [k, it] of Object.entries(s.items)) {
    const t = isPhraseKey(k) ? c.p : c.w; if (isPhraseKey(k)) { if (it.st !== 'new') pl++; } else if (it.st !== 'new') wl++;
    if (it.st !== 'new') (t as any)[it.st]++; if (it.leech) t.leech++; if (it.later) t.later++; if (it.hid) t.hid++; if (it.fav) t.fav++;
  }
  c.w.new = 6000 - wl; c.p.new = 2400 - pl;
  return c;
}
export function dueKeys(now = Date.now(), s = S): string[] {
  return Object.keys(s.items).filter((k) => { const it = s.items[k]; return (it.st === 'review' || it.st === 'learning' || it.st === 'mastered') && it.due <= now && !it.hid; })
    .sort((a, b) => s.items[a].due - s.items[b].due);
}
export function rangeN(plan = S.plan) { return { w: WORD_RANGE[plan.target] || 3500, p: PHRASE_RANGE[plan.target] || 1450 }; }
export function stateOf(k: string): 'new' | 'learning' | 'review' | 'mastered' | 'leech' | 'hid' | 'later' {
  const it = S.items[k]; if (!it) return 'new'; if (it.hid) return 'hid'; if (it.leech) return 'leech'; if (it.later && it.st === 'new') return 'later'; return it.st;
}
export const STATE_NAMES: Record<string, string> = { new: '新词', learning: '学习中', review: '复习', mastered: '已掌握', leech: '顽固', hid: '隐藏', later: '稍后' };
export function exportData() { return JSON.stringify(S); }
export function importData(txt: string) {
  const data: unknown = JSON.parse(txt);
  const record = (value: unknown): value is Record<string, any> => !!value && typeof value === 'object' && !Array.isArray(value);
  if (!record(data) || !record(data.settings) || !record(data.plan) || !record(data.items) || !Array.isArray(data.lists)) throw new Error('备份结构不完整');
  if (data.settings.planDrills !== undefined && (!Array.isArray(data.settings.planDrills) || data.settings.planDrills.some((id: unknown) => !PLAN_DRILLS.some((drill) => drill.id === id)))) throw new Error('备份中的计划训练设置无效');
  const settings = normalizeSettings(data.settings);
  const enums: [keyof Settings, string[]][] = [
    ['theme', ['ink', 'paper', 'black', 'contrast']], ['accent', ['blue', 'cyan', 'green', 'amber', 'rose', 'purple']],
    ['fontPack', ['classic', 'modern', 'easy']], ['density', ['compact', 'std', 'loose']],
    ['tempo', ['smart', 'manual', 'quick']], ['keymap', ['default', 'single', 'vim']],
    ['scheduler', ['fsrs', 'classic', 'sm2']], ['boxMode', ['boxes', 'line']], ['cover', ['font', 'image']],
    ['inlineSpell', ['on', 'hard', 'off']], ['focus', ['balanced', 'writing', 'speaking']], ['feedback', ['low', 'std', 'high']],
    ['hand', ['right', 'left']], ['intel', ['suggest', 'auto']], ['accent2', ['en-GB', 'en-US']],
    ['wordSize', ['S', 'M', 'L', 'XL']], ['swipeR', ['fav', 'later']], ['preset', ['relax', 'std', 'sprint', 'custom']],
  ];
  for (const [key, values] of enums) if (!values.includes(String(settings[key]))) throw new Error(`备份中的设置无效：${key}`);
  for (const [key, min, max] of [['dailyNew', 5, 80], ['dailyPhrase', 2, 32], ['retention', 70, 97], ['dailyReview', 60, 500], ['groupSize', 4, 10], ['phraseGroup', 2, 8], ['leechAt', 3, 8]] as const) {
    if (!Number.isFinite(settings[key]) || settings[key] < min || settings[key] > max) throw new Error(`备份中的数值超出范围：${key}`);
  }
  if (!Number.isFinite(settings.lineAdj) || settings.lineAdj < -0.06 || settings.lineAdj > 0.1 || !Array.isArray(settings.hidden) || !Array.isArray(settings.pinned) || [...settings.hidden, ...settings.pinned].some((id) => typeof id !== 'string')) throw new Error('备份中的界面设置格式有误');
  if (!Array.isArray(settings.planDrills) || settings.planDrills.some((id) => !PLAN_DRILLS.some((drill) => drill.id === id))) throw new Error('备份中的计划训练设置无效');
  for (const key of ['predict', 'sound', 'haptic', 'night', 'reduceMotion', 'showAll', 'masterCheck', 'showKeys', 'collapse'] as const) if (typeof settings[key] !== 'boolean') throw new Error(`备份中的开关设置无效：${key}`);
  const validKey = (key: unknown) => { if (typeof key !== 'string') return false; const match = key.match(/^([wp])(\d+)$/); return !!match && +match[2] >= 1 && +match[2] <= (match[1] === 'w' ? 6000 : 2400); };
  const numericItemFields = ['due', 'S', 'dif', 'reps', 'lap', 'err', 'sp', 'spRecent', 'last', 'cons'];
  if (Object.keys(data.items).length > 8400 || Object.entries(data.items).some(([key, value]) => !validKey(key) || !record(value) || !['new', 'learning', 'review', 'mastered'].includes(value.st) || numericItemFields.some((field) => !Number.isFinite(value[field])) || !Array.isArray(value.dims) || value.dims.length < 3 || value.dims.some((n: unknown) => !Number.isFinite(n)))) throw new Error('备份中的学习记录格式有误');
  for (const key of ['days', 'flags', 'suggestions', 'hidSuggest', 'hints'] as const) if (data[key] !== undefined && !record(data[key])) throw new Error(`备份中的统计数据格式有误：${key}`);
  for (const key of ['receipts', 'log', 'confuse', 'recent'] as const) if (data[key] !== undefined && !Array.isArray(data[key])) throw new Error(`备份中的记录格式有误：${key}`);
  if (data.schemes !== undefined && (!Array.isArray(data.schemes) || data.schemes.length > 8 || data.schemes.some((scheme: unknown) => !record(scheme) || typeof scheme.name !== 'string' || !record(scheme.s)))) throw new Error('备份中的方案格式有误');
  const requiredLists = ['sys-recent', 'sys-leech', 'sys-later', 'sys-spell', 'sm-week', 'sm-forget'];
  if (data.lists.length > 100 || data.lists.some((list: unknown) => !record(list) || typeof list.id !== 'string' || typeof list.name !== 'string' || !Array.isArray(list.keys) || list.keys.some((key: unknown) => !validKey(key))) || requiredLists.some((id) => !data.lists.some((list: any) => list.id === id))) throw new Error('备份中的清单格式有误');
  const base = initial();
  const plan = { ...base.plan, ...data.plan };
  if (!['6.0', '6.5', '7.0', '7.5', '8.0'].includes(plan.target) || !['balanced', 'writing', 'speaking'].includes(plan.focus) || typeof plan.exam !== 'string' || (plan.exam && !/^\d{4}-\d{2}-\d{2}$/.test(plan.exam)) || !Number.isFinite(plan.dailyMin) || plan.dailyMin < 5 || plan.dailyMin > 600 || !Array.isArray(plan.known)) throw new Error('备份中的学习计划格式有误');
  if (data.session !== null && data.session !== undefined && (!record(data.session) || !Array.isArray(data.session.tasks) || !Number.isInteger(data.session.i) || data.session.i < 0 || data.session.i > data.session.tasks.length || !data.session.tasks.every((task: unknown) => record(task) && validKey(task.key) && ['card', 'q', 'sum'].includes(task.kind)))) throw new Error('备份中的学习进度格式有误');
  S = { ...base, ...data, settings, plan, items: data.items, lists: data.lists } as State;
  flushNow(); subs.forEach((f) => f());
}
export function resetAll() { S = initial(); flushNow(); subs.forEach((f) => f()); }
export function flag(name: string, v = 1) { if (!S.flags[name]) mutate((s) => { s.flags[name] = v; }); }
export function labelOf(k: string) { return keyLabel(k); }
export { WORDS, PHRASES, wk, pk, isPhraseKey, keyId, getWord, getPhrase };
