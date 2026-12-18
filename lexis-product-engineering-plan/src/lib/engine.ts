import { WORDS, PHRASES, Phrase, getWord, getPhrase, wordDistractors, mulberry, lev, formMap, wk, pk, isPhraseKey, keyId, META, keyLabel } from './data';
import { getS, mutate, ensure, item, receipt, snap, bump, dayKey, DAY, Task, Session, State, Item, syncSys, rangeN, counts, dueKeys, today, newItem } from './store';

/* ================= 语音与音效 ================= */
let voices: SpeechSynthesisVoice[] = [];
if ('speechSynthesis' in window) { const f = () => (voices = speechSynthesis.getVoices()); f(); speechSynthesis.onvoiceschanged = f; }
export function speak(text: string, lang?: string, rate = 0.95) {
  const s = getS().settings; if (!s.sound || !('speechSynthesis' in window)) return;
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text.replace(/…|\bsth\b|\bsb\b/g, ' '));
    u.lang = lang || s.accent2; u.rate = rate;
    const v = voices.find((x) => x.lang.replace('_', '-') === u.lang) || voices.find((x) => x.lang.startsWith('en'));
    if (v) u.voice = v;
    speechSynthesis.speak(u);
  } catch { /* */ }
}
let actx: AudioContext | null = null;
export function sfx(kind: 'ok' | 'bad' | 'soft' | 'chord') {
  const s = getS().settings; if (!s.sound) return;
  try {
    actx = actx || new (window.AudioContext || (window as any).webkitAudioContext)();
    const seq = kind === 'ok' ? [[880, 0, .09]] : kind === 'bad' ? [[220, 0, .16]] : kind === 'soft' ? [[660, 0, .05]] : [[523, 0, .3], [659, .02, .3], [784, .04, .3]];
    for (const [f, d, l] of seq) {
      const o = actx.createOscillator(), g = actx.createGain(); o.type = 'sine'; o.frequency.value = f; g.gain.value = 0.0001;
      o.connect(g); g.connect(actx.destination); const t = actx.currentTime + d;
      g.gain.exponentialRampToValueAtTime(0.05, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + l); o.start(t); o.stop(t + l + 0.02);
    }
  } catch { /* */ }
}

/* ================= 调度与记忆(五维度 + 学分转移) ================= */
const TRANSFER = [[1, 0, 0, 0, 0], [.6, 1, 0, 0, 0], [.4, 0, 1, 0, 0], [.6, .8, .3, 1, 0], [.5, .5, 0, 0, 1]];
export const QT_WORD = ['en2zh', 'zh2en', 'listen', 'dictation', 'spell', 'cloze', 'synonym', 'confuse', 'morph'];
export const QT_PHRASE = ['pcloze', 'collocate', 'reorder', 'upgrade', 'pdictate', 'produce'];
export const QT_NAMES: Record<string, string> = { en2zh: '英选中', zh2en: '中选英', listen: '听音选词', dictation: '听写', spell: '默写', cloze: '例句填空', synonym: '同义替换', confuse: '易混辨析', morph: '词形转换', pcloze: '短语·补全', collocate: '短语·搭配', reorder: '短语·重组', upgrade: '短语·升级', pdictate: '短语·听写', produce: '短语·产出' };
const WORD_BY_TEXT = new Map(WORDS.map((w) => [w.w.toLowerCase(), w]));
const QDIM: Record<string, number> = { en2zh: 0, zh2en: 1, listen: 2, dictation: 3, spell: 3, cloze: 4, synonym: 4, confuse: 0, morph: 0 };
const PQDIM: Record<string, number> = { pcloze: 1, collocate: 1, reorder: 1, upgrade: 0, pdictate: 1, produce: 2 };
export const qDim = (key: string, qt: string) => (isPhraseKey(key) ? PQDIM[qt] ?? 0 : QDIM[qt] ?? 0);

export function credit(it: Item, key: string, qt: string, ok: boolean, hint: number, ev = 1) {
  const phrase = isPhraseKey(key); const d = qDim(key, qt);
  const g = 0.28 * (hint ? 0.7 : 1) * ev;
  if (!ok) { it.dims[d] = Math.max(0, it.dims[d] * 0.7); return; }
  if (phrase) {
    const t = d === 2 ? [.6, .7, 1] : d === 1 ? [.6, 1, 0] : [1, 0, 0];
    for (let i = 0; i < 3; i++) it.dims[i] += g * t[i] * (1 - it.dims[i]);
  } else for (let i = 0; i < 5; i++) it.dims[i] += g * TRANSFER[d][i] * (1 - it.dims[i]);
}
function interval(S: number, ret: number) { return S * Math.log(ret / 100) / Math.log(0.9); }
export function applyGrade(it: Item, grade: number, due: boolean, st: State) {
  const now = Date.now(); const R = Math.max(70, Math.min(97, st.settings.retention));
  if (grade === 1) {
    it.lap++; it.S = Math.max(0.3, it.S * 0.35); it.due = now + 10 * 60000; it.dif = Math.min(10, it.dif + 0.6); if (it.st === 'mastered') it.st = 'review'; it.cons = 0;
    delete it.stable; return;
  }
  it.cons++; it.dif = Math.max(1, it.dif - (grade === 4 ? 0.3 : grade === 3 ? 0.1 : -0.2));
  let ns = it.S === 0 ? (grade === 4 ? 3 : grade === 3 ? 1.5 : 0.8) : it.S * (grade === 2 ? 1.15 : grade === 3 ? 1.9 + (6 - it.dif) * 0.12 : 2.8);
  if (st.settings.scheduler === 'classic') {
    // 经典阶梯:找 S 所在档;S 超过最大档(60)时 findIndex 返回 -1,必须钳到末档,
    // 否则会回落到 0.007 天造成“已掌握词次日重现”的灾难性重置。
    const L = [0.007, 1, 2, 4, 7, 15, 30, 60];
    let idx = L.findIndex((x) => x >= it.S);
    if (idx < 0) idx = L.length - 1;
    ns = L[Math.min(L.length - 1, idx + (grade >= 3 ? 1 : 0))];
  }
  if (!due && it.S > 0) ns = Math.min(ns, it.S * 1.25);
  it.S = +ns.toFixed(2);
  const jitter = 1 + (Math.random() - 0.5) * 0.1;
  it.due = now + Math.max(10 * 60000, interval(it.S, R) * DAY * jitter);
  if (it.S >= 7 && !it.stable) it.stable = now;
}

export type AnswerRes = { notes: string[]; grade: number; near: boolean };
export function spellVariants(w: string) {
  const v = new Set([w]);
  const r: [RegExp, string][] = [[/ise\b/, 'ize'], [/ize\b/, 'ise'], [/our\b/, 'or'], [/or\b/, 'our'], [/yse\b/, 'yze'], [/re\b/, 'er'], [/ence\b/, 'ense'], [/ll\b/, 'l'], [/ae/, 'e'], [/ogue\b/, 'og']];
  for (const [a, b] of r) if (a.test(w)) v.add(w.replace(a, b));
  return v;
}
export function judgeSpell(input: string, target: string, alts: string[] = []) {
  const a = input.trim().toLowerCase(); const t = target.toLowerCase();
  const ok = spellVariants(t).has(a) || alts.some((x) => x.toLowerCase() === a);
  if (ok) return { ok: true, near: false };
  const d = lev(a, t);
  return { ok: false, near: d === 1 && t.length >= 6 };
}

/* 记录一次作答:写入同一份记忆、联动 #1 #2 #9 #10 #11 */
export function recordAnswer(_sess: Session, key: string, qt: string, ok: boolean, o: { ms: number; hint: number; near?: boolean; cause?: string; sel?: string }): AnswerRes {
  const notes: string[] = [];
  const phrase = isPhraseKey(key);
  let grade = ok ? 3 : 1;
  const med = 6000;
  if (ok && (o.hint > 0 || o.ms > med * 2)) grade = 2; else if (ok && o.ms < 2500 && !o.hint) grade = 4;
  if (!ok && o.near) grade = 2;
  const real = ok || o.near;
  mutate((s) => {
    const it = ensure(s, key); const now = Date.now(); const wasDue = it.due <= now && it.st !== 'new';
    it.reps++; it.last = now; it.h = (it.h + (real ? 'y' : 'n')).slice(-5);
    credit(it, key, qt, !!real, o.hint, ok ? 1 : 0.4);
    if (!real) {
      it.err++;
      if (qt === 'spell' || qt === 'dictation' || qt === 'pdictate') { it.sp++; it.spRecent++; if (it.sp === 2) notes.push('已加入默写巩固'); }
      if (o.cause) (it.cause = it.cause || []).push(o.cause);
      if (o.cause === 'confuse' && !phrase && o.sel) {
        const sw = formMap().get(o.sel) || WORDS.find((w) => w.w === o.sel)?.id;
        if (sw && sw !== keyId(key)) { s.confuse.push([keyId(key), sw]); notes.push('已记入易混对'); }
      }
      if (it.err >= s.settings.leechAt && !it.leech) { it.leech = 1; notes.push('已标为顽固词'); }
    } else {
      if (it.leech && it.cons >= 3) { delete it.leech; notes.push('顽固词已摆脱'); }
      if ((qt === 'spell' || qt === 'dictation') && it.spRecent > 0 && ok) it.spRecent = Math.max(0, it.spRecent - 1);
    }
    // 长期调度:同项同日只更新一次;学习阶段不动 S
    const fresh = it.st === 'new' || it.st === 'learning';
    if (!fresh && (wasDue || now - (it.ts || 0) > 6 * 3600000)) {
      const before = it.S; applyGrade(it, grade, wasDue, s); it.ts = now;
      if (!before || before < 7) { if (it.S >= 7 && !phrase) { const n = unlockCount(keyId(key)); if (n) notes.push(`解锁${n}条搭配短语`); } }
      if (it.st === 'review' && it.S >= 60 && it.dims[0] > 0.8 && it.dims[1] > 0.8 && /yyy$/.test(it.h) && (!s.settings.masterCheck || now - (it.stable || now) >= 30 * DAY)) { it.st = 'mastered'; notes.push('已掌握'); }
    } else if (fresh && !real) it.due = now;
    // 联动 2/锚词:短语答对 -> 锚词运用加分
    if (phrase && real && (qt === 'pcloze' || qt === 'produce' || qt === 'collocate')) {
      const ph = getPhrase(keyId(key));
      for (const a of ph.anc) { const wi = ensure(s, wk(a)); const gain = qt === 'produce' ? 0.5 : 0.6; wi.dims[4] += 0.18 * gain * (1 - wi.dims[4]); wi.dims[0] += 0.18 * 0.2 * (1 - wi.dims[0]); }
      if (ph.anc.length) notes.push('锚词运用加分');
    }
    if (!phrase && real && (qt === 'spell' || qt === 'dictation' || qt === 'zh2en')) {
      for (const pid of getWord(keyId(key)).ph.slice(0, 3)) { const pi = s.items[pk(pid)]; if (pi) pi.dims[0] += 0.18 * 0.3 * (1 - pi.dims[0]); }
    }
    bump(s, { ok: real ? 1 : 0, n: 1, ms: o.ms, rv: fresh ? 0 : 1 });
    s.recent = [key, ...s.recent.filter((x) => x !== key)].slice(0, 30);
    syncSys(s);
  });
  return { notes, grade, near: !!o.near };
}
function unlockCount(wid: number) { const w = getWord(wid); return w.ph.length; }

/* 学习组完成:次日清晨安排首轮复习，低正确率项可更早到期 */
export function finishLearn(keys: string[], acc: Record<string, number>) {
  const completedAt = Date.now();
  const nextMorning = new Date(completedAt); nextMorning.setDate(nextMorning.getDate() + 1); nextMorning.setHours(4, 0, 0, 0);
  mutate((s) => {
    for (const k of keys) {
      const it = ensure(s, k); if (it.st !== 'new' && it.st !== 'learning') continue;
      const a = acc[k] ?? 1; const phrase = isPhraseKey(k);
      it.st = 'review'; it.S = a >= 0.99 ? 2 : a >= 0.6 ? 1.2 : 0.7; it.due = Math.min(nextMorning.getTime(), completedAt + (a >= 0.6 ? DAY : 0.5 * DAY)); it.ts = completedAt;
      delete it.later; if (!it.leech) it.cons = Math.max(it.cons, 1);
      bump(s, phrase ? { np: 1 } : { nw: 1 });
    }
    syncSys(s);
  });
}

/* ================= 队列构建器 ================= */
let seedCtr = Math.floor(Math.random() * 1e6);
const sd = () => ++seedCtr * 7919 + Date.now() % 997;
export function currentUnit(s = getS()) { let u = 1; for (const k of Object.keys(s.items)) if (!isPhraseKey(k) && s.items[k].st !== 'new') u = Math.max(u, getWord(keyId(k)).unit); return u; }
function tierKnown(s: State, tier: number) { return (s.plan.known[tier] || 0) >= 0.9; }
export function pickNewWords(n: number, s = getS()): number[] {
  const rn = rangeN(s.plan).w; const out: number[] = []; const later: number[] = [];
  for (const k of Object.keys(s.items)) if (!isPhraseKey(k) && s.items[k].later && s.items[k].st === 'new') later.push(keyId(k));
  later.sort((a, b) => a - b); for (const id of later.slice(0, 3)) if (!s.items[wk(id)].hid) out.push(id);
  for (let id = 1; id <= rn && out.length < n; id++) {
    const w = WORDS[id - 1]; const it = s.items[wk(id)];
    if ((it && (it.st !== 'new' || it.hid)) || out.includes(id) || tierKnown(s, w.tier)) continue;
    out.push(id);
  }
  return out;
}
export function unlockedPhrases(s = getS()): Phrase[] {
  const rn = rangeN(s.plan).p; const cu = currentUnit(s); const res: Phrase[] = [];
  for (const p of PHRASES) {
    if (p.id > rn * 2.4) { /* 范围按单元进度,不按 id */ }
    const it = s.items[pk(p.id)]; if (it && (it.st !== 'new' || it.hid)) continue;
    if (it?.later) { res.push(p); continue; }
    if (p.k === 'a') { if (p.anc.some((a) => { const wi = s.items[wk(a)]; return wi && (wi.S >= 7 || wi.stable); })) res.push(p); }
    else if (p.unit <= cu) res.push(p);
  }
  return res;
}
export function pickNewPhrases(n: number, s = getS()): number[] {
  const pool = unlockedPhrases(s); const rnd = mulberry(sd());
  const weight = (p: Phrase) => (s.items[pk(p.id)]?.later ? 6 : 1) * (s.settings.focus === 'writing' && [1, 2, 3].includes(p.t) ? 1.5 : s.settings.focus === 'speaking' && [4, 5, 0].includes(p.t) ? 1.5 : 1) * (0.6 + rnd());
  return pool.map((p) => [p, weight(p)] as [Phrase, number]).sort((a, b) => b[1] - a[1]).slice(0, n).map(([p]) => p.id);
}
function weakestDim(it: Item, phrase: boolean) { const n = phrase ? 3 : 5; let m = 0; for (let i = 1; i < n; i++) if (it.dims[i] < it.dims[m]) m = i; return m; }
export function qtForReview(key: string, rnd: () => number): string {
  const it = item(key);
  if (isPhraseKey(key)) { const d = weakestDim(it, true); const p = getPhrase(keyId(key)); if (d === 2 && rnd() < 0.6) return 'produce'; const opts = ['pcloze', 'collocate', 'upgrade', 'reorder'].filter((q) => q !== 'collocate' || p.rl[0] === 'v'); return opts[Math.floor(rnd() * opts.length)]; }
  const w = getWord(keyId(key));
  const pick = (a: string[]) => a[Math.floor(rnd() * a.length)];
  const dd = weakestDim(it, false);
  // 50% 针对最弱维度(自适应),50% 随机维度(保持交错与覆盖,避免只练一维)
  switch (rnd() < 0.5 ? dd : Math.floor(rnd() * 5)) {
    case 0: return pick(['en2zh', 'confuse']); case 1: return 'zh2en'; case 2: return pick(['listen', 'dictation']);
    case 3: return 'spell'; default: return w.ex.some((e) => !e.g) ? pick(['cloze', 'synonym']) : 'en2zh';
  }
}
function mk(key: string, kind: Task['kind'], qt: string | undefined, src: string, extra: Partial<Task> = {}): Task { return { key, kind, qt, seed: sd(), src, ...extra }; }
export const SRC_NAMES: Record<string, string> = { plan: '计划', due: '到期', err: '错题', later: '稍后', list: '清单', unlock: '短语解锁', spell: '默写巩固', train: '训练', weak: '弱点' };

export function buildLearn(opts: { words?: number[]; phrases?: number[]; box?: number } = {}): Session {
  const s = getS(); const gs = s.settings.groupSize;
  const ws = opts.words || pickNewWords(gs); const ps = opts.phrases || pickNewPhrases(s.settings.phraseGroup);
  const tasks: Task[] = []; const rnd = mulberry(sd());
  ws.forEach((id, i) => {
    const k = wk(id); const src = s.items[k]?.later ? 'later' : 'plan';
    tasks.push(mk(k, 'card', undefined, src, { grp: i }));
    tasks.push(mk(k, 'q', 'en2zh', src, { step: '认' }));
    if (s.settings.inlineSpell !== 'off') {
      const w = getWord(id); const hard = w.D >= 78 || w.w.length >= 9 || (s.items[k]?.sp || 0) > 0;
      if (s.settings.inlineSpell === 'on' || hard) tasks.push(mk(k, 'q', 'spell', src, { step: '写' }));
    }
  });
  // 间隔重现 2/5/10 题穿插
  const re: Task[] = [];
  ws.forEach((id, i) => { const w = getWord(id); const t = ['listen', 'cloze', 'spell'][i % 3]; re.push(mk(wk(id), 'q', t === 'cloze' && !w.ex.some((e) => !e.g) ? 'listen' : t, 'plan', { step: '重现' })); });
  for (let i = re.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [re[i], re[j]] = [re[j], re[i]]; }
  tasks.push(...re);
  ps.forEach((id) => { tasks.push(mk(pk(id), 'card', undefined, 'plan')); tasks.push(mk(pk(id), 'q', getPhrase(id).t >= 3 ? 'upgrade' : 'pcloze', 'plan', { step: '补全' })); });
  ps.slice(0, 2).forEach((id) => tasks.push(mk(pk(id), 'q', getPhrase(id).rl[0] === 'v' && getPhrase(id).tk.length > 2 ? 'collocate' : 'reorder', 'plan', { step: '搭配' })));
  ws.slice(0, 2).forEach((id) => tasks.push(mk(wk(id), 'q', getWord(id).ex.some((e) => !e.g) ? 'cloze' : 'synonym', 'plan', { step: '用' })));
  if (ps.length) tasks.push(mk(pk(ps[0]), 'q', 'produce', 'plan', { step: '产出' }));
  tasks.push(mk(wk(ws[0] || 1), 'sum', undefined, 'plan'));
  return newSession('learn', '学新内容', tasks, opts.box);
}
/**
 * 复习队列:默认做满每日配额(dailyReview),而不是固定 30/40 题。
 * 科学依据:FSRS 类调度下,每日复习量应约为新词量的 7~10 倍(20 新词 → 140~200 复习);
 * 旧版把 limit 写死为 30、调用方再钳到 40,导致到期积压越滚越大、遗忘曲线失控。
 * 优先级 = 逾期天数 + 范围内加权 + 顽固词 + 历史错误;短语占比软上限 30%,
 * 但某一类不足时用另一类补满,保证每轮都做满配额(除非到期本身不足)。
 */
export function buildReview(limit?: number, keys?: string[], light = false): Session {
  const s = getS(); const now = Date.now(); const rnd = mulberry(sd());
  const cap = s.settings.dailyReview;
  const lim = Math.max(1, Math.min(limit ?? cap, cap));
  let due = keys || dueKeys(now, s);
  const nearExam = examDays(s) <= 14 && examDays(s) >= 0;
  // 关键度 = 遗忘风险 × 范围
  const rn = rangeN(s.plan);
  const score = (k: string) => { const it = s.items[k]; const od = (now - it.due) / DAY; const inR = isPhraseKey(k) ? keyId(k) <= rn.p : keyId(k) <= rn.w; return od + (inR ? 2 : 0) + (it.leech ? 2 : 0) + (it.err ? 0.5 : 0); };
  due = [...due].sort((a, b) => score(b) - score(a));
  const phraseCap = Math.floor(lim * 0.3);
  const wAll = due.filter((k) => !isPhraseKey(k));
  const pAll = due.filter((k) => isPhraseKey(k));
  // 先按 30% 软上限取短语,再用词补满;词不足时短语突破上限补满(避免整轮缩水)
  const pPicked = pAll.slice(0, phraseCap);
  let picked = [...wAll.slice(0, lim - pPicked.length), ...pPicked];
  if (picked.length < lim) {
    const used = new Set(picked);
    for (const k of [...pAll, ...wAll]) {
      if (picked.length >= lim) break;
      if (!used.has(k)) { picked.push(k); used.add(k); }
    }
  }
  picked = picked.slice(0, lim);
  if (light) picked = picked.slice(0, 10);
  // Fisher-Yates 打散(旧版 sort(()=>rnd()-0.5) 有偏,靠前位置概率不均)
  for (let i = picked.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [picked[i], picked[j]] = [picked[j], picked[i]]; }
  const tasks = picked.map((k) => mk(k, 'q', nearExam && !isPhraseKey(k) && rnd() < 0.4 ? 'spell' : qtForReview(k, rnd), s.items[k].leech ? 'err' : 'due'));
  tasks.push(mk(picked[0] || 'w1', 'sum', undefined, 'due'));
  return newSession(light ? 'light' : 'review', light ? '轻量日' : '复习', tasks);
}
export type TrainKind = 'recall' | 'listen' | 'spell' | 'use' | 'confuse' | 'wrong';
export const TRAIN_INFO: { id: TrainKind; name: string; desc: string; qts: string[] }[] = [
  { id: 'recall', name: '认忆', desc: '看英想中,看中想英', qts: ['en2zh', 'zh2en'] },
  { id: 'listen', name: '听辨', desc: '听音辨词,听写', qts: ['listen', 'dictation'] },
  { id: 'spell', name: '默写', desc: '看中文拼出单词', qts: ['spell'] },
  { id: 'use', name: '运用', desc: '在句中用对词与短语', qts: ['cloze', 'synonym', 'morph', 'pcloze', 'collocate', 'reorder', 'upgrade', 'produce'] },
  { id: 'confuse', name: '辨析', desc: '区分易混与近义', qts: ['confuse', 'synonym'] },
  { id: 'wrong', name: '错题', desc: '近期答错项重练', qts: [] },
];
export const SCOPES = ['弱点', '今日已学', '错题', '顽固词', '稍后', '清单', '单元'];
export function scopeKeys(scope: string, s = getS(), listId?: string, unit?: number): string[] {
  const ks = Object.keys(s.items).filter((k) => !s.items[k].hid && s.items[k].st !== 'new');
  const todayStart = new Date(dayKey() + 'T04:00:00').getTime();
  switch (scope) {
    case '今日已学': return ks.filter((k) => s.items[k].last > todayStart);
    case '错题': return ks.filter((k) => s.items[k].err > 0 && Date.now() - s.items[k].last < 14 * DAY);
    case '顽固词': return ks.filter((k) => s.items[k].leech);
    case '稍后': return Object.keys(s.items).filter((k) => s.items[k].later);
    case '清单': return s.lists.find((l) => l.id === listId)?.keys || [];
    case '单元': return ks.filter((k) => (isPhraseKey(k) ? getPhrase(keyId(k)).unit : getWord(keyId(k)).unit) === unit);
    default: return ks.sort((a, b) => Math.min(...s.items[a].dims.slice(0, 3)) - Math.min(...s.items[b].dims.slice(0, 3)));
  }
}
export function buildTrain(kind: TrainKind, scope: string, n: number, hint: string, keysIn?: string[]): Session {
  const s = getS(); const info = TRAIN_INFO.find((t) => t.id === kind)!; const rnd = mulberry(sd());
  let keys = keysIn || scopeKeys(scope, s);
  if (kind === 'wrong') keys = scopeKeys('错题', s);
  if (kind === 'spell' || kind === 'confuse') keys = keys.filter((k) => !isPhraseKey(k));
  // Never silently widen an empty scope: a selected list/unit with no eligible items should stay empty.
  keys = [...new Set(keys)].filter((k) => s.items[k] && s.items[k].st !== 'new' && !s.items[k].hid);
  const dimFor = (k: string) => {
    if (kind === 'listen') return 2;
    if (kind === 'spell') return 3;
    if (kind === 'use') return isPhraseKey(k) ? 2 : 4;
    if (kind === 'recall' || kind === 'confuse') return 1;
    return weakestDim(s.items[k], isPhraseKey(k));
  };
  const pairIds = new Set(s.confuse.flatMap(([a, b]) => [wk(a), wk(b)]));
  const priority = (k: string) => {
    const it = s.items[k]; const dim = Math.min(dimFor(k), it.dims.length - 1);
    const recentWrong = it.h ? it.h.slice(-6).split('').filter((x) => x !== 'y').length / Math.min(6, it.h.length) : 0;
    const overdue = it.due > 0 ? Math.max(0, Math.min(3, (Date.now() - it.due) / DAY)) : 0;
    const spellRisk = !isPhraseKey(k) ? Math.min(1, (it.spRecent || 0) / 3) : 0;
    const confusionRisk = pairIds.has(k) ? 1 : 0;
    return (1 - (it.dims[dim] || 0)) * 3 + recentWrong * 2.2 + Math.min(it.err, 5) * 0.22 + overdue * 0.18 + (it.leech ? 0.8 : 0) + (kind === 'spell' ? spellRisk : 0) + (kind === 'confuse' ? confusionRisk * 2 : 0) + rnd() * 0.16;
  };
  const ranks = new Map(keys.map((k) => [k, priority(k)]));
  keys.sort((a, b) => ranks.get(b)! - ranks.get(a)!).splice(Math.max(0, n));
  const tasks = keys.map((k) => {
    const ph = isPhraseKey(k); let qt: string;
    if (kind === 'wrong') qt = rnd() < 0.4 ? (ph ? 'pdictate' : 'spell') : qtForReview(k, rnd);
    else if (ph) qt = kind === 'use' ? ['pcloze', 'collocate', 'reorder', 'upgrade', 'produce'][Math.floor(rnd() * 5)] : kind === 'listen' ? 'pdictate' : 'pcloze';
    else { const pool = info.qts.filter((q) => !QT_PHRASE.includes(q)); qt = pool[Math.floor(rnd() * pool.length)]; if (kind === 'use' && !getWord(keyId(k)).ex.some((e) => !e.g) && qt === 'cloze') qt = 'synonym'; }
    return mk(k, 'q', qt, 'train', { hint: hint === '更多' ? 1 : hint === '无' ? 9 : 0 });
  });
  tasks.push(mk(keys[0] || 'w1', 'sum', undefined, 'train'));
  return newSession('train', info.name + '训练', tasks);
}
export function buildMini(key: string): Session {
  const tasks: Task[] = []; const ph = isPhraseKey(key);
  const keys = [key]; if (!ph) for (const id of getWord(keyId(key)).ph.slice(0, 2)) keys.push(pk(id)); else for (const a of getPhrase(keyId(key)).anc.slice(0, 1)) keys.push(wk(a));
  const rnd = mulberry(sd());
  for (const k of keys) { tasks.push(mk(k, 'q', qtForReview(k, rnd), 'train')); }
  if (!ph) tasks.push(mk(key, 'q', 'spell', 'train', { step: '写' })); else tasks.push(mk(key, 'q', 'pdictate', 'train'));
  tasks.splice(5);
  return newSession('mini', '小练', tasks);
}
export function buildSpell(key: string): Session { return newSession('mini', '默写一下', [mk(key, 'q', isPhraseKey(key) ? 'pdictate' : 'spell', 'spell', { hint: 9 })]); }
export function buildFromKeys(keys: string[], title = '学这些'): Session {
  const s = getS(); const newW = keys.filter((k) => !isPhraseKey(k) && (!s.items[k] || s.items[k].st === 'new')).map(keyId).slice(0, 12);
  const newP = keys.filter((k) => isPhraseKey(k) && (!s.items[k] || s.items[k].st === 'new')).map(keyId).slice(0, 6);
  if (newW.length || newP.length) { const ses = buildLearn({ words: newW, phrases: newP }); ses.title = title; return ses; }
  const ses = buildReview(s.settings.dailyReview, keys.filter((k) => s.items[k]).slice(0, s.settings.dailyReview)); ses.title = title; return ses;
}
export function buildPlacement(): Session {
  const rnd = mulberry(sd()); const tasks: Task[] = [];
  for (let t = 0; t < 4; t++) { const pool = WORDS.filter((w) => w.tier === t); for (let i = 0; i < 8; i++) tasks.push(mk(wk(pool[Math.floor(rnd() * pool.length)].id), 'q', i < 7 ? 'en2zh' : 'spell', 'plan', { step: 't' + t })); }
  for (let i = 0; i < 4; i++) tasks.push(mk(pk(PHRASES[Math.floor(rnd() * 600)].id), 'q', 'pcloze', 'plan', { step: 'p' }));
  for (let i = 0; i < 4; i++) tasks.push(mk(wk(WORDS[Math.floor(rnd() * 3000)].id), 'q', 'spell', 'plan', { step: 'w' }));
  for (let i = tasks.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [tasks[i], tasks[j]] = [tasks[j], tasks[i]]; }
  tasks.push(mk('w1', 'sum', undefined, 'plan'));
  return newSession('test', '3 分钟体检', tasks);
}
function newSession(kind: Session['kind'], title: string, tasks: Task[], box?: number): Session {
  return { id: 's' + Date.now().toString(36), kind, title, tasks, i: 0, phase: 'ask', typed: '', sel: -1, known: {}, res: [], start: Date.now(), active: 0, box, tray: [], sync: Date.now(), last: Date.now() };
}
export function startSession(ses: Session) { mutate((s) => { s.session = ses; }); location.hash = '#/session'; }
export function estMinutes(newW: number, newP: number, rev: number, revP = 0) { return Math.max(1, Math.round((newW * 75 + newP * 50 + rev * 10 + revP * 12) / 60)); }
export function examDays(s = getS()): number { if (!s.plan.exam) return 9999; return Math.ceil((new Date(s.plan.exam + 'T00:00:00').getTime() - Date.now()) / DAY); }

/* ================= 题目生成 ================= */
export type Opt = { label: string; sub?: string; ok: boolean; id?: number };
export type Q = {
  qt: string; mode: 'choice' | 'type' | 'reorder' | 'self'; key: string; label: string; stem: string; sub?: string; opts: Opt[]; answer: string; boxes?: number; hintText?: string; blank?: string; speak?: string; chunks?: string[]; sentence?: string; cn?: string;
};
const shuffle = <T,>(a: T[], r: () => number) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
function maskSentence(en: string, forms: string[]) {
  let out = en; let hit = '';
  for (const f of forms) { const re = new RegExp(`\\b${f}\\b`, 'i'); const m = out.match(re); if (m) { hit = m[0]; out = out.replace(re, '_____'); break; } }
  return { out, hit };
}
export function makeQ(task: Task): Q {
  const rnd = mulberry(task.seed); const key = task.key; const ph = isPhraseKey(key);
  if (ph) return makePQ(task, rnd);
  const w = getWord(keyId(key)); let qt = task.qt || 'en2zh';
  const ex = w.ex.find((e) => !e.g && new RegExp(`\\b${w.w}\\b`, 'i').test(e.en));
  if (qt === 'cloze' && !ex) qt = 'synonym';
  if (qt === 'synonym' && !w.syn.length) qt = 'confuse';
  if (qt === 'morph' && w.seg.length < 2) qt = 'confuse';
  const base: Q = { qt, mode: 'choice', key, label: w.w, stem: '', opts: [], answer: w.w };
  const dis = (n: number, mode: 'any' | 'spell' = 'any') => wordDistractors(w, n, rnd, mode);
  if (qt === 'en2zh') {
    const d = dis(3); return { ...base, stem: w.w, sub: `${w.ipa ? '/' + w.ipa + '/' : ''}`, opts: shuffle([{ label: w.zh, ok: true }, ...d.map((x) => ({ label: x.zh, ok: false }))], rnd), answer: w.zh, speak: w.w };
  }
  if (qt === 'zh2en') {
    const d = dis(3, 'spell'); return { ...base, stem: w.zh, sub: w.p === 'n' ? '名词' : w.p === 'v' ? '动词' : w.p === 'a' ? '形容词' : '副词', opts: shuffle([{ label: w.w, ok: true }, ...d.map((x) => ({ label: x.w, ok: false }))], rnd) };
  }
  if (qt === 'listen') {
    const d = dis(3, 'spell'); return { ...base, stem: '', speak: w.w, opts: shuffle([{ label: w.w, ok: true }, ...d.map((x) => ({ label: x.w, ok: false }))], rnd) };
  }
  if (qt === 'dictation') return { ...base, mode: 'type', stem: '', speak: w.w, boxes: w.w.length, hintText: task.hint === 9 ? '' : w.w[0] };
  if (qt === 'spell') {
    const it = item(key); const lv = task.hint === 9 ? 3 : task.hint === 1 ? 1 : it.dims[3] < 0.25 ? 1 : it.dims[3] < 0.6 ? 2 : 3;
    return { ...base, mode: 'type', stem: w.zh, sub: (w.p === 'n' ? 'n. ' : w.p === 'v' ? 'v. ' : w.p === 'a' ? 'adj. ' : 'adv. ') + (lv < 3 ? w.en.slice(0, 60) : ''), boxes: w.w.length, hintText: lv === 1 ? w.w[0] : '', speak: undefined, sentence: String(lv) };
  }
  if (qt === 'cloze' && ex) {
    // 例句填空:题干只给英文例句(中文译文 cn 仅在答后反馈展示),不标目标词中文,
    // 否则变成“看中文选词”的匹配题,测不到语境提取。词义在反馈区统一呈现。
    const { out, hit } = maskSentence(ex.en, [w.w]); const d = dis(3, 'spell');
    return { ...base, stem: out, cn: ex.zh, sub: w.p === 'n' ? '名词' : w.p === 'v' ? '动词' : w.p === 'a' ? '形容词' : '副词', answer: hit || w.w, opts: shuffle([{ label: w.w, ok: true }, ...d.map((x) => ({ label: x.w, ok: false }))], rnd) };
  }
  if (qt === 'synonym') {
    // 同义替换:纯英文→英文,作答前绝不出现任何中文(题干/选项均不标释义),
    // 否则学生只需做中文匹配即可蒙对,测不到词义辨析。中文对照只在答后反馈展示。
    // 优先选词库内近义词(反馈时有准确释义);词库外近义词不再借用目标词中文冒充。
    const inDict = w.syn.filter((s) => WORD_BY_TEXT.has(s.toLowerCase()));
    const s0 = inDict[0] || w.syn[0];
    const d = dis(3).filter((x) => !w.syn.includes(x.w));
    return { ...base, stem: `与 ${w.w} 意思最接近`, sub: w.p === 'n' ? '名词' : w.p === 'v' ? '动词' : w.p === 'a' ? '形容词' : '副词', answer: s0, opts: shuffle([{ label: s0, ok: true }, ...d.slice(0, 3).map((x) => ({ label: x.w, ok: false }))], rnd) };
  }
  if (qt === 'morph') {
    const roots = w.seg.filter((s) => s[1] === 'r').map((s) => s[0]); const ans = roots[0] || w.seg[0][0];
    const decoys = shuffle(['tion', 'ment', 'able', 'pre', 'ous', 'ize', 'dis', 'ness', 'ive'].filter((x) => x !== ans && !w.w.includes(x)), rnd).slice(0, 3);
    return { ...base, stem: w.w, sub: '这个词的词根是哪一段?', answer: ans, opts: shuffle([{ label: ans, ok: true }, ...decoys.map((x) => ({ label: x, ok: false }))], rnd) };
  }
  // confuse 易混辨析:题干给英文定义,作答前不标中文(同 synonym/cloze 的防泄露原则);
  // 无英文定义时退化为“选出符合中文释义的词”,此时题干本身即中文,sub 只标词性。
  const d = dis(3, 'spell');
  const hasEn = !!w.en;
  return { ...base, qt: 'confuse', stem: hasEn ? w.en : w.zh, sub: hasEn ? (w.p === 'n' ? '名词' : w.p === 'v' ? '动词' : w.p === 'a' ? '形容词' : '副词') : undefined, opts: shuffle([{ label: w.w, ok: true }, ...d.map((x) => ({ label: x.w, ok: false }))], rnd) };
}
function makePQ(task: Task, rnd: () => number): Q {
  const p = getPhrase(keyId(task.key)); let qt = task.qt || 'pcloze';
  const base: Q = { qt, mode: 'choice', key: task.key, label: p.p, stem: '', opts: [], answer: p.p };
  const sameType = () => shuffle(PHRASES.filter((x) => x.t === p.t && x.id !== p.id && Math.abs(x.tier - p.tier) <= 1), rnd);
  if (qt === 'collocate' && !(p.rl[0] === 'v' && p.tk.length > 2)) qt = 'pcloze';
  if (qt === 'reorder' && (p.tk.length < 3 || p.tk.length > 7 || p.p.includes('…'))) qt = 'pcloze';
  if (qt === 'pcloze') {
    const idx = p.tk.map((t, i) => [t, i] as [string, number]).filter(([t, i]) => (p.rl[i] === 'n' || p.rl[i] === 'v') && /^[a-z]+$/i.test(t) && t.length > 2).sort((a, b) => b[0].length - a[0].length)[0];
    if (!idx) return { ...base, qt: 'upgrade', ...upgradeQ(p, rnd, sameType) };
    const [tok, i] = idx; const pool = shuffle(PHRASES.filter((x) => x.id !== p.id && x.tk.some((t, j) => x.rl[j] === p.rl[i] && t.length > 2 && /^[a-z]+$/i.test(t))), rnd).slice(0, 12);
    const ds: string[] = []; for (const x of pool) { const c = x.tk.find((t, j) => x.rl[j] === p.rl[i] && t.length > 2 && /^[a-z]+$/i.test(t) && !p.tk.includes(t)); if (c && !ds.includes(c.toLowerCase())) ds.push(c.toLowerCase()); if (ds.length >= 3) break; }
    const shown = p.tk.map((t, j) => (j === i ? '_____' : t)).join(' ').replace(/ ([,.?])/g, '$1');
    return { ...base, qt, stem: shown, sub: p.g, answer: tok, opts: shuffle([{ label: tok, ok: true }, ...ds.map((x) => ({ label: x, ok: false }))], rnd) };
  }
  if (qt === 'collocate') {
    const pool = shuffle(PHRASES.filter((x) => x.id !== p.id && x.rl[0] === 'v' && x.tk.length > 2 && x.tk[0] !== p.tk[0]), rnd); const ds: string[] = [];
    for (const x of pool) { if (!ds.includes(x.tk[0])) ds.push(x.tk[0]); if (ds.length >= 3) break; }
    return { ...base, qt, stem: '_____ ' + p.tk.slice(1).join(' '), sub: p.g, answer: p.tk[0], opts: shuffle([{ label: p.tk[0], ok: true }, ...ds.map((x) => ({ label: x, ok: false }))], rnd) };
  }
  if (qt === 'reorder') return { ...base, qt, mode: 'reorder', stem: p.g, chunks: shuffle(p.tk, rnd), answer: p.tk.join(' ') };
  if (qt === 'upgrade') return { ...base, qt, ...upgradeQ(p, rnd, sameType) };
  if (qt === 'pdictate') return { ...base, qt, mode: 'type', speak: p.p, boxes: p.p.length, hintText: task.hint === 9 ? '' : p.tk[0][0], answer: p.p };
  return { ...base, qt: 'produce', mode: 'self', stem: p.g, sub: '用这个意思写一句或说一句', answer: p.p, sentence: p.ex[0]?.en };
}
function upgradeQ(p: Phrase, rnd: () => number, same: () => Phrase[]): Partial<Q> {
  const ds = same().slice(0, 3);
  return { stem: p.g, sub: '哪个表达最贴切?', answer: p.p, opts: shuffle([{ label: p.p, ok: true }, ...ds.map((x) => ({ label: x.p, ok: false }))], rnd) };
}

/* ================= 计划与统计 ================= */
export function planCalc(s = getS()) {
  const rn = rangeN(s.plan); let remW = 0, remP = 0;
  for (let id = 1; id <= rn.w; id++) { const it = s.items[wk(id)]; if (!it || it.st === 'new') remW += 1 - (s.plan.known[WORDS[id - 1].tier] || 0); }
  for (let id = 1; id <= rn.p; id++) { const it = s.items[pk(id)]; if (!it || it.st === 'new') remP += 1; }
  const dw = Math.max(1, s.settings.dailyNew), dp = Math.max(1, s.settings.dailyPhrase);
  const days = Math.ceil(Math.max(remW / dw, remP / dp));
  const finish = new Date(Date.now() + days * DAY);
  const ed = examDays(s);
  const need = ed > 0 && ed < 9999 ? { w: Math.ceil((remW / ed) * 1.15), p: Math.ceil((remP / ed) * 1.15) } : null;
  const reviewDaily = Math.round(dw * 7.5 + dp * 5);
  const minutes = Math.round((dw * 75 + dp * 50 + reviewDaily * 10.5) / 60);
  return { remW: Math.round(remW), remP, days, finish, need, ed, reviewDaily, minutes, rn };
}
export function weakSpots(s = getS()) {
  const dimSum = [0, 0, 0, 0, 0]; let n = 0; const topic: Record<number, [number, number]> = {}; const pos: Record<string, [number, number]> = {};
  for (const [k, it] of Object.entries(s.items)) {
    if (isPhraseKey(k) || it.st === 'new' || !it.reps) continue; n++; const w = getWord(keyId(k));
    for (let i = 0; i < 5; i++) dimSum[i] += it.dims[i];
    const acc = it.h ? it.h.split('').filter((c) => c === 'y').length / it.h.length : 0.5;
    (topic[w.topic] = topic[w.topic] || [0, 0]); topic[w.topic][0] += acc; topic[w.topic][1]++;
    (pos[w.p] = pos[w.p] || [0, 0]); pos[w.p][0] += acc; pos[w.p][1]++;
  }
  const dims = dimSum.map((d) => (n ? d / n : 0));
  const topics = Object.entries(topic).filter(([, v]) => v[1] >= 3).map(([t, v]) => ({ t: +t, acc: v[0] / v[1], n: v[1] })).sort((a, b) => a.acc - b.acc);
  const poss = Object.entries(pos).filter(([, v]) => v[1] >= 3).map(([p, v]) => ({ p, acc: v[0] / v[1], n: v[1] })).sort((a, b) => a.acc - b.acc);
  const causes: Record<string, number> = {};
  for (const it of Object.values(s.items)) for (const c of it.cause || []) causes[c] = (causes[c] || 0) + 1;
  return { dims, n, topics, poss, causes };
}
export function trainRecommend(s = getS()) {
  const weak = weakSpots(s);
  const spellN = Object.values(s.items).filter((i) => i.sp > 0 && i.spRecent > 0).length;
  const wrongN = scopeKeys('错题', s).length;
  const dim = weak.dims; const confidence = weak.n >= 3 ? 1 : 0;
  const known = scopeKeys('弱点', s);
  const options = ([
    { kind: 'recall', evidence: 0.3 + confidence * ((1 - (dim[0] || 0)) + (1 - (dim[1] || 0))) / 2, label: '认忆提取', count: known.length },
    { kind: 'listen', evidence: 0.2 + confidence * (1 - (dim[2] || 0)), label: '听辨', count: known.filter((k) => !isPhraseKey(k)).length },
    { kind: 'spell', evidence: 0.2 + confidence * (1 - (dim[3] || 0)) + Math.min(1.5, spellN / 8), label: '拼写回忆', count: known.filter((k) => !isPhraseKey(k)).length },
    { kind: 'use', evidence: 0.2 + confidence * (1 - (dim[4] || 0)) + (s.settings.focus === 'writing' || s.settings.focus === 'speaking' ? 0.12 : 0), label: '语境运用', count: known.length },
    { kind: 'confuse', evidence: Math.min(1.8, s.confuse.length / 5) + (s.confuse.length ? 0.35 : 0), label: '易混辨析', count: known.filter((k) => !isPhraseKey(k)).length },
    { kind: 'wrong', evidence: Math.min(2, wrongN / 6) + 0.2, label: '错题重练', count: wrongN },
  ] satisfies { kind: TrainKind; evidence: number; label: string; count: number }[]).filter((x) => x.count > 0);
  if (!options.length) return { kind: 'recall' as TrainKind, text: '从认忆开始热身', n: 0 };
  // Combine weak-skill evidence with actionable item volume. Saturation prevents one large backlog
  // from permanently winning, while recent spelling misses and errors remain explicit signals.
  const best = options.map((x) => ({ ...x, score: x.evidence + Math.min(0.65, Math.log1p(x.count) / 8) + (x.kind === 'wrong' ? wrongN * 0.025 : 0) + (x.kind === 'spell' ? spellN * 0.035 : 0) }))
    .sort((a, b) => b.score - a.score)[0];
  const detail = best.kind === 'wrong' ? `近期错题 ${wrongN} 个` : best.kind === 'spell' && spellN ? `${spellN} 个待巩固默写` : `${best.label}较弱 · ${best.count} 项可练`;
  return { kind: best.kind, text: detail, n: best.count };
}
export type ActionId = 'continue' | 'yesterday' | 'placement' | 'review' | 'learn' | 'spell' | 'stage' | 'done';
export function nextAction(s = getS()): { id: ActionId; label: string; sub: string } {
  const ses = s.session; const now = Date.now();
  if (ses && now - ses.last < DAY) return { id: 'continue', label: '继续', sub: `${Math.min(ses.i, ses.tasks.length - 1)}/${ses.tasks.length - 1} · 约 ${Math.max(1, Math.round((ses.tasks.length - ses.i) * 0.45))} 分钟` };
  if (ses) return { id: 'yesterday', label: '处理昨日', sub: `还剩 ${Math.max(0, ses.tasks.length - 1 - ses.i)} 题` };
  if (!s.flags.placementDone && !Object.keys(s.items).length) return { id: 'learn', label: '开始学习', sub: '直接学第一组 · 也可先做体检' };
  const crit = dueKeys(now, s).length;
  const t = today(s);
  if (crit > 0) {
    const round = Math.min(crit, s.settings.dailyReview);
    const backlog = crit > round ? ` · 积压 ${crit - round} 项明日继续` : '';
    return { id: 'review', label: '先复习', sub: `${crit} 项到期 · 本轮 ${round} 项 · 约 ${estMinutes(0, 0, round)} 分钟${backlog}` };
  }
  if (t.nw < s.settings.dailyNew && examDays(s) > 7) return { id: 'learn', label: '学新内容', sub: `${Math.min(s.settings.groupSize, s.settings.dailyNew - t.nw)} 词 + ${s.settings.phraseGroup} 短语 · 约 ${estMinutes(s.settings.groupSize, s.settings.phraseGroup, 0)} 分钟` };
  const sp = Object.values(s.items).filter((i) => i.sp >= 2 && i.spRecent > 0).length;
  if (sp >= 3) return { id: 'spell', label: '巩固默写', sub: `${sp} 个 · 约 ${Math.max(2, Math.round(sp * 0.4))} 分钟` };
  const learned = counts(s).w; const lw = learned.learning + learned.review + learned.mastered;
  if (lw >= 500 && !s.flags['stage' + Math.floor(lw / 500)]) return { id: 'stage', label: '阶段检测', sub: '看看你到哪了' };
  return { id: 'done', label: '今日完成', sub: '加学 / 休息 / 回顾' };
}

/* ================= 查询语法(词库与命令面板共用) ================= */
export type Term = { k: string; v: string; neg?: boolean; bad?: boolean };
export function parseQuery(q: string): { terms: Term[]; text: string } {
  const terms: Term[] = []; const text: string[] = [];
  for (const raw of q.trim().split(/\s+/).filter(Boolean)) {
    const m = raw.match(/^(-?)([a-z]+):(.*)$/i);
    if (m && QKEYS.includes(m[2].toLowerCase())) terms.push({ k: m[2].toLowerCase(), v: m[3], neg: !!m[1], bad: !m[3] }); else if (m && m[1] === '' && /^[a-z]+$/.test(m[2])) terms.push({ k: m[2].toLowerCase(), v: m[3], bad: true }); else text.push(raw);
  }
  return { terms, text: text.join(' ').toLowerCase() };
}
export const QKEYS = ['is', 'kind', 'pos', 'topic', 'tier', 'unit', 'level', 'freq', 'due', 'errors', 'stability', 'cause', 'list', 'fav', 'spell', 'type', 'use', 'reg', 'anchor'];
function cmp(v: string, n: number) { const m = v.match(/^(<=|>=|<|>|=)?(-?\d+(?:\.\d+)?)(?:-(\d+(?:\.\d+)?))?$/); if (!m) return true; const a = +m[2]; if (m[3]) return n >= a && n <= +m[3]; switch (m[1]) { case '<': return n < a; case '>': return n > a; case '<=': return n <= a; case '>=': return n >= a; default: return n === a; } }
const TIER_ALIAS: Record<string, number> = { base: 0, core: 1, adv: 2, ext: 3, 基础: 0, 核心: 1, 进阶: 2, 拓展: 3 };
export function matchTerm(key: string, t: Term, s = getS()): boolean {
  const it = s.items[key]; const ph = isPhraseKey(key); const id = keyId(key);
  const w = ph ? null : getWord(id); const p = ph ? getPhrase(id) : null;
  const st = it?.st || 'new'; let r = true; const v = t.v.toLowerCase();
  switch (t.k) {
    case 'is': r = v === 'new' || v === '新词' ? st === 'new' : v === 'learning' || v === '学习中' ? st === 'learning' : v === 'review' || v === '复习' ? st === 'review' : v === 'mastered' || v === '已掌握' ? st === 'mastered' : v === 'leech' || v === '顽固' ? !!it?.leech : v === 'later' || v === '稍后' ? !!it?.later : v === 'hidden' || v === '隐藏' ? !!it?.hid : true; break;
    case 'kind': r = v === 'phrase' || v === '短语' ? ph : v === 'word' || v === '词' ? !ph : true; break;
    case 'pos': {
      // 显式映射,避免 v[0] 误判:旧版 pos:adv 因 v[0]='a' 会把形容词也算进来。
      const posMap: Record<string, string> = { n: 'n', noun: 'n', 名词: 'n', v: 'v', verb: 'v', 动词: 'v', a: 'a', adj: 'a', adjective: 'a', 形容词: 'a', d: 'd', adv: 'd', adverb: 'd', 副词: 'd' };
      const want = posMap[v];
      r = ph ? false : want !== undefined ? w!.p === want : w!.p === v[0];
      break;
    }
    case 'topic': r = ph ? false : META.topics[w!.topic].includes(t.v); break;
    case 'tier': r = (ph ? p!.tier : w!.tier) === TIER_ALIAS[v]; break;
    case 'unit': r = cmp(v, ph ? p!.unit : w!.unit); break;
    case 'level': r = ph ? false : (v === 'pro' || v === '精品' ? w!.lv === 2 : v === 'plus' || v === '增强' ? w!.lv === 1 : w!.lv === 0); break;
    case 'freq': r = ph ? false : cmp(v, w!.frq); break;
    case 'due': r = !!it && st !== 'new' && cmp(v, (it.due - Date.now()) / DAY); break;
    case 'errors': r = cmp(v, it?.err || 0); break;
    case 'stability': r = cmp(v, it?.S || 0); break;
    case 'cause': r = !!it?.cause?.includes(v); break;
    case 'list': r = !!s.lists.find((l) => l.name === t.v || l.id === t.v)?.keys.includes(key); break;
    case 'fav': r = !!it?.fav === (v !== '0'); break;
    case 'spell': r = ph ? false : !!w!.sp.find((x) => META.spellTypes[x[2]] === t.v) || (v === 'any' && w!.sp.length > 0); break;
    case 'type': r = ph ? PTYPE_MATCH(p!.t, t.v) : false; break;
    case 'use': r = ph ? p!.use.includes(t.v) : false; break;
    case 'reg': r = ph ? (v === 'spoken' || v === '口语' ? p!.rg < 0.4 : p!.rg >= 0.4) : false; break;
    case 'anchor': r = ph ? p!.anc.some((a) => getWord(a).w === v) : false; break;
  }
  return t.neg ? !r : r;
}
const PTYPE_MATCH = (t: number, v: string) => META.phraseTypes[t].includes(v) || String(t) === v;
export function matchQuery(key: string, q: { terms: Term[]; text: string }, s = getS()) {
  for (const t of q.terms) if (!t.bad && !matchTerm(key, t, s)) return false;
  if (q.text) { const lab = keyLabel(key).toLowerCase(); const g = isPhraseKey(key) ? getPhrase(keyId(key)).g : getWord(keyId(key)).zh + ' ' + getWord(keyId(key)).zhAll.map((x) => x.t).join(' '); if (!lab.includes(q.text) && !g.includes(q.text)) return false; }
  return true;
}
export { newItem, snap, receipt };
