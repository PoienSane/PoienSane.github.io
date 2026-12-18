import wordsRaw from '../data/words.json?raw';
import phrasesRaw from '../data/phrases.json?raw';
import metaRaw from '../data/meta.json?raw';
import lockRaw from '../data/lock.json?raw';

export type Ex = { en: string; zh: string; g?: number };
export type Word = {
  id: number; w: string; ipa: string; ipaUS: string; sy: string[]; st: number; p: 'n' | 'v' | 'a' | 'd';
  zh: string; zhAll: { p: string; t: string }[]; en: string; D: number; tier: number; unit: number; topic: number;
  cefr: string; frq: number; ac: number; seg: [string, string][]; mn: string; lv: number; ex: Ex[]; exg: number;
  syn: string[]; ant: string[]; sp: [number, number, number, string][]; forms: string[]; ph: number[];
};
export type Phrase = {
  id: number; p: string; g: string; t: number; D: number; tier: number; unit: number; k: 'a' | 'f'; anc: number[]; rel: number[];
  tk: string[]; rl: string[]; rg: number; ex: Ex[]; use: string;
};
export const WORDS: Word[] = JSON.parse(wordsRaw);
export const PHRASES: Phrase[] = JSON.parse(phrasesRaw);
export const META: { topics: string[]; spellTypes: string[]; tiers: { n: string; words: number; units: number; lo: number; hi: number }[]; phraseTypes: string[] } = JSON.parse(metaRaw);
export const LOCK: { words: number; phrases: number; units: number; hash: string } = JSON.parse(lockRaw);

export const TIER_NAMES = ['基础', '核心', '进阶', '拓展'];
export const POS_NAMES: Record<string, string> = { n: '名词', v: '动词', a: '形容词', d: '副词' };
export const POS_SHORT: Record<string, string> = { n: 'n.', v: 'v.', a: 'adj.', d: 'adv.' };
export const POS_COLOR: Record<string, string> = { n: 'var(--pos-n)', v: 'var(--pos-v)', a: 'var(--pos-a)', d: 'var(--pos-d)' };
export const PTYPE_NAMES = META.phraseTypes;
export const PTYPE_SHORT = ['动短', '搭配', '介搭', '句式', '口语', '标记'];

export const wk = (id: number) => 'w' + id;
export const pk = (id: number) => 'p' + id;
export const isPhraseKey = (k: string) => k[0] === 'p';
export const keyId = (k: string) => +k.slice(1);
export const getWord = (id: number) => WORDS[id - 1];
export const getPhrase = (id: number) => PHRASES[id - 1];
export const wordByText = new Map<string, Word>();
WORDS.forEach((w) => wordByText.set(w.w, w));

let FORM: Map<string, number> | null = null;
export function formMap() {
  if (FORM) return FORM;
  FORM = new Map();
  for (const w of WORDS) { FORM.set(w.w, w.id); for (const f of w.forms) if (!FORM.has(f)) FORM.set(f, w.id); }
  return FORM;
}
export function keyLabel(k: string) { return isPhraseKey(k) ? getPhrase(keyId(k)).p : getWord(keyId(k)).w; }
export function keyGloss(k: string) { return isPhraseKey(k) ? getPhrase(keyId(k)).g : getWord(keyId(k)).zh; }
export function keyD(k: string) { return isPhraseKey(k) ? getPhrase(keyId(k)).D : getWord(keyId(k)).D; }

export const WORD_RANGE = { '6.0': 2500, '6.5': 3500, '7.0': 4500, '7.5': 5200, '8.0': 6000 } as Record<string, number>;
export const PHRASE_RANGE = { '6.0': 1000, '6.5': 1450, '7.0': 1900, '7.5': 2150, '8.0': 2400 } as Record<string, number>;

/* 干扰项:同层 ±1、同词性,按拼写/释义相似度选取(运行时,种子可复现) */
export function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => { a += 0x6d2b79f5; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function lev(a: string, b: string) {
  const m = a.length, n = b.length; if (!m) return n; if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}
export function wordDistractors(w: Word, n: number, rnd: () => number, mode: 'any' | 'spell' = 'any'): Word[] {
  const out: Word[] = [];
  const lo = Math.max(1, w.id - 260), hi = Math.min(6000, w.id + 260);
  const pool: Word[] = [];
  for (let i = lo; i <= hi; i++) { const c = WORDS[i - 1]; if (c.id !== w.id && c.p === w.p && Math.abs(c.tier - w.tier) <= 1) pool.push(c); }
  if (mode === 'spell') {
    // 拼写干扰:只在同词性/同层候选中按编辑距离排序,候选池先按长度过滤,
    // 避免对 6000 词全量计算 lev(移动端每题数百毫秒)。取最近 8 个随机抽 n 个。
    const cand = pool.filter((c) => Math.abs(c.w.length - w.w.length) <= 3 && c.zh !== w.zh);
    cand.sort((a, b) => lev(a.w, w.w) - lev(b.w, w.w));
    const near = cand.slice(0, 8);
    while (out.length < n && near.length) out.push(near.splice(Math.floor(rnd() * near.length), 1)[0]);
  }
  while (out.length < n && pool.length) {
    const c = pool.splice(Math.floor(rnd() * pool.length), 1)[0];
    if (!out.includes(c) && c.zh !== w.zh) out.push(c);
  }
  return out;
}
