import { useEffect, useMemo, useRef, useState } from 'react';
import { getWord, getPhrase, isPhraseKey, keyId, keyLabel, POS_COLOR, POS_SHORT, wk, WORDS, PTYPE_NAMES, formMap } from '../lib/data';
import { useS, mutate, item, ensure, toggleFlag, snap, receipt, applyPatch, haptic, flushNow, today, Session, Task, bump, syncSys, dueKeys } from '../lib/store';
import { makeQ, recordAnswer, judgeSpell, speak, sfx, finishLearn, buildFromKeys, buildReview, startSession, QT_NAMES, SRC_NAMES, TRAIN_INFO } from '../lib/engine';
import { Icon, Btn, Chip, FontCard, Ring, Sent, SpeakBtn, ReceiptLine, Prog, BigRing, setUI, openObj, useUI, useVV, PhraseHead } from './kit';

const CAUSES: [string, string][] = [['nolisten', '没听清'], ['spell', '拼错'], ['confuse', '混淆'], ['unknown', '完全不会']];

export function SessionRunner({ ses, setSes, embedded, onExit, onDone }: { ses: Session; setSes: (f: (s: Session) => Session) => void; embedded?: boolean; onExit: () => void; onDone?: (ok: boolean) => void }) {
  const st = useS(); const ui = useUI(); const vvh = useVV(); const drawerOpen = useRef(false); drawerOpen.current = !!ui.drawer;
  const tasks = ses.tasks; const t = tasks[ses.i] as Task | undefined;
  const q = useMemo(() => (t && t.kind === 'q' ? makeQ(t) : null), [t?.seed, t?.key, t?.qt, ses.i]);
  const started = useRef(Date.now()); const undoStack = useRef<{ patch: any; i: number; resLen: number }[]>([]);
  const advancedAt = useRef<number | null>(null); const hoverPause = useRef(false); const pauseUntil = useRef(0); const hiddenAt = useRef<number | null>(null); const forceManual = useRef(false);
  const [timer, setTimer] = useState<{ total: number; left: number } | null>(null); const [choiceLock, setChoiceLock] = useState(false);
  const [reveal, setReveal] = useState(!st.settings.predict); const [detailOpened, setDetailOpened] = useState(false); const [selfTxt, setSelfTxt] = useState(''); const [checks, setChecks] = useState<boolean[]>([false, false, false]); const [hintN, setHintN] = useState(0);
  const [menu, setMenu] = useState(false); const [wrongRun, setWrongRun] = useState(0); const [rest, setRest] = useState(false); const [exp, setExp] = useState(false); const inRef = useRef<HTMLInputElement>(null);
  const typing = q?.mode === 'type' && ses.phase === 'ask';
  useEffect(() => { started.current = Date.now(); setReveal(!st.settings.predict); setDetailOpened(false); setSelfTxt(''); setChecks([false, false, false]); setHintN(0); setExp(false); advancedAt.current = null; forceManual.current = false; hoverPause.current = false; pauseUntil.current = 0; setTimer(null); }, [ses.i]);
  useEffect(() => { setExp(st.settings.feedback === 'high'); }, [ses.i, st.settings.feedback]);
  useEffect(() => { if (q?.speak && ses.phase === 'ask' && (q.qt === 'listen' || q.qt === 'dictation' || q.qt === 'pdictate')) { const id = setTimeout(() => speak(q.speak!), 250); return () => clearTimeout(id); } }, [ses.i]);
  useEffect(() => { if (ses.i === 0) return; setChoiceLock(true); const id = window.setTimeout(() => setChoiceLock(false), 150); return () => clearTimeout(id); }, [ses.i]);
  useEffect(() => { setUI({ input: !!typing }); return () => setUI({ input: false }); }, [typing]);
  useEffect(() => { if (typing) setTimeout(() => inRef.current?.focus(), 60); }, [ses.i, typing]);
  // 学习内计时:仅前台活动
  useEffect(() => { const id = setInterval(() => { if (!document.hidden) setSes((s) => ({ ...s, active: s.active + 1 })); }, 1000); return () => clearInterval(id); }, []);
  useEffect(() => { const f = () => { if (document.hidden) mutate(() => { }); }; document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f); }, []);

  const next = (extra: Partial<Session> = {}) => { setDetailOpened(false); setSes((s) => ({ ...s, i: s.i + 1, phase: 'ask', typed: '', sel: -1, last: Date.now(), fb: undefined, tries: 0, ...extra })); };
  const advance = () => {
    if (t?.kind === 'card') { markSeen(t.key); }
    next();
  };
  const markSeen = (key: string) => mutate((s) => { const it = ensure(s, key); if (it.st === 'new') { it.st = 'learning'; it.due = Date.now(); } syncSys(s); });
  const answer = (ok: boolean, o: { near?: boolean; sel?: string; typed?: string; ms?: number; selfGrade?: number }) => {
    if (!t || !q || ses.phase !== 'ask') return;
    const ms = Date.now() - started.current; const patch = snap([t.key]);
    undoStack.current.push({ patch, i: ses.i, resLen: ses.res.length });
    let cause: string | undefined;
    if (!ok && !o.near) cause = q.qt === 'listen' ? 'nolisten' : q.qt === 'spell' || q.qt === 'dictation' || q.qt === 'pdictate' ? 'spell' : q.qt === 'confuse' || q.qt === 'zh2en' ? 'confuse' : undefined;
    const r = recordAnswer(ses, t.key, q.qt, ok, { ms, hint: q.mode === 'type' ? hintN : 0, near: o.near, cause, sel: o.sel });
    const newWrong = ok || o.near ? 0 : wrongRun + 1; setWrongRun(newWrong);
    sfx(ok ? 'ok' : o.near ? 'soft' : 'bad'); haptic(ok ? 20 : [30, 40, 30]);
    setSes((s) => ({ ...s, phase: 'fb', fb: { ok, grade: r.grade, near: o.near }, typed: o.typed ?? s.typed, sel: s.sel, res: [...s.res, { key: t.key, qt: q.qt, ok: ok || !!o.near, ms, grade: o.selfGrade ?? r.grade, hint: q.mode === 'type' ? hintN : 0, cause }], tray: [...new Set([...s.tray, ...r.notes])], last: Date.now() }));
    advancedAt.current = null;
    if (newWrong >= 5 && !rest) setRest(true);
  };
  const advanceQ = () => {
    if (ses.phase !== 'fb' || advancedAt.current === ses.i) return;
    advancedAt.current = ses.i;
    setSes((s) => s.i === ses.i && s.phase === 'fb' ? ({ ...s, i: s.i + 1, phase: 'ask', typed: '', sel: -1, last: Date.now(), fb: undefined }) : s);
  };
  useEffect(() => {
    if (ses.phase === 'fb' && Date.now() - ses.last > 60000) { forceManual.current = true; setTimer(null); return; }
    const lastAnswer = ses.res[ses.res.length - 1];
    const eligible = ses.phase === 'fb' && !!ses.fb?.ok && !ses.fb?.near && (ses.fb?.grade || 0) > 2 && !lastAnswer?.hint && t?.kind === 'q' && q?.mode !== 'self'
      && ses.kind !== 'learn' && ses.kind !== 'test' && st.settings.tempo !== 'manual' && !st.settings.reduceMotion && !rest && !forceManual.current;
    if (!eligible || !t || !q) { setTimer(null); return; }
    const word = isPhraseKey(t.key) ? null : getWord(keyId(t.key));
    const phrase = isPhraseKey(t.key) ? getPhrase(keyId(t.key)) : null;
    const gloss = word?.zh || phrase?.g || '';
    const example = word?.ex.find((e) => !e.g) || word?.ex[0] || phrase?.ex[0];
    const han = [...gloss].length + [...(example?.zh || '')].length * 0.6;
    const englishWords = (example?.en.match(/[A-Za-z]+(?:['’-][A-Za-z]+)*/g) || []).length;
    let ms = Math.max(ses.fb?.grade === 4 ? 1200 : 2000, Math.min(6000, 800 + (han / 9 + englishWords / 3.5) * 1000));
    if (ses.fb?.grade !== 4) ms *= ses.fb?.grade === 2 ? 1.5 : 1;
    if (q.mode === 'type') ms *= 1.2;
    if (st.settings.tempo === 'quick') ms = Math.max(1200, ms * 0.55);
    ms = Math.min(6000, ms);
    setTimer({ total: ms, left: ms });
    let left = ms; let previous = Date.now(); const startAt = previous + 600;
    const tick = window.setInterval(() => {
      const now = Date.now();
      const paused = now < startAt || document.hidden || !document.hasFocus() || hoverPause.current || now < pauseUntil.current
        || forceManual.current || drawerOpen.current || ('speechSynthesis' in window && window.speechSynthesis.speaking);
      if (!paused) left -= Math.max(0, now - previous);
      previous = now;
      if (left <= 0) { setTimer({ total: ms, left: 0 }); advanceQ(); }
      else setTimer((old) => old && old.total === ms ? { ...old, left } : old);
    }, 50);
    const onScroll = () => { pauseUntil.current = Date.now() + 1500; };
    const onVisibility = () => {
      if (document.hidden) hiddenAt.current = Date.now();
      else if (hiddenAt.current && Date.now() - hiddenAt.current > 60000) { forceManual.current = true; }
      if (!document.hidden) hiddenAt.current = null;
    };
    const onBlur = () => { hoverPause.current = true; };
    const onFocus = () => { hoverPause.current = false; pauseUntil.current = Date.now() + 1500; };
    document.addEventListener('scroll', onScroll, true);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('blur', onBlur); window.addEventListener('focus', onFocus);
    return () => { clearInterval(tick); document.removeEventListener('scroll', onScroll, true); document.removeEventListener('visibilitychange', onVisibility); window.removeEventListener('blur', onBlur); window.removeEventListener('focus', onFocus); };
  }, [ses.i, ses.phase, ses.fb?.ok, ses.fb?.near, ses.fb?.grade, ses.kind, t?.key, q?.mode, st.settings.tempo, st.settings.reduceMotion, rest]);
  useEffect(() => {
    if (st.settings.feedback !== 'low' && ses.phase === 'fb' && (ses.kind === 'learn' || (ses.fb?.grade || 0) <= 2 || item(t?.key || '').leech)) setExp(true);
  }, [ses.i, ses.phase, ses.fb?.grade, ses.kind, t?.key, st.settings.feedback]);
  const pinFeedback = () => { forceManual.current = true; };
  const undo = () => {
    const u = undoStack.current.pop(); if (!u) return; advancedAt.current = null; forceManual.current = true; setTimer(null);
    applyPatch(u.patch); setSes((s) => ({ ...s, i: u.i, phase: 'ask', typed: '', sel: -1, fb: undefined, res: s.res.slice(0, u.resLen) })); receipt('已撤销上一题', { scope: 'sess' });
  };
  const pick = (i: number) => { if (!q || ses.phase !== 'ask' || q.mode !== 'choice' || choiceLock) return; haptic(10); setSes((s) => ({ ...s, sel: i })); const o = q.opts[i]; answer(o.ok, { sel: o.label }); };
  const submitType = () => {
    if (!q || !t) return; const txt = ses.typed.trim(); if (!txt) return;
    const target = q.answer;
    if (isPhraseKey(t.key)) { const ok = txt.toLowerCase().replace(/[^a-z ]/g, '').replace(/\s+/g, ' ') === target.toLowerCase().replace(/[^a-z ]/g, '').replace(/\s+/g, ' '); answer(ok, { typed: txt }); return; }
    const j = judgeSpell(txt, target); answer(j.ok, { near: j.near, typed: txt });
  };
  // 键盘
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (ui.drawer || ui.cmd) return; const tg = e.target as HTMLElement; const inInput = tg?.tagName === 'INPUT' || tg?.tagName === 'TEXTAREA';
      if (typing || inInput) { if (e.key === 'Enter' && typing) { e.preventDefault(); submitType(); } else if (e.key === 'Tab' && typing && q?.hintText !== undefined) { e.preventDefault(); setHintN((h) => h + 1); } return; }
      if (!t) return;
      if (e.key === 'z' || e.key === 'Z') { undo(); return; }
      if (e.key === 'p' || e.key === 'P') { forceManual.current = true; return; }
      const choiceKeys = st.settings.keymap === 'vim' ? ['h', 'j', 'k', 'l'] : st.settings.keymap === 'single' ? (st.settings.hand === 'left' ? ['a', 's', 'd', 'f'] : ['j', 'k', 'l', ';']) : ['1', '2', '3', '4'];
      const choiceIndex = choiceKeys.indexOf(e.key.toLowerCase());
      if (t.kind === 'q' && ses.phase === 'ask' && q?.mode === 'choice' && choiceIndex >= 0) { pick(choiceIndex); return; }
      if (e.key === 'Enter') { if (t.kind === 'card') advance(); else if (t.kind === 'sum') return; else if (ses.phase === 'fb') advanceQ(); }
      if (e.key === ' ') { e.preventDefault(); speak(keyLabel(t.key).replace(/…/g, '')); }
      if (e.key === 'ArrowLeft' && ses.i > 0 && ses.phase === 'ask' && t.kind === 'card') setSes((s) => ({ ...s, i: Math.max(0, s.i - 1) }));
    };
    window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f);
  });
  const total = tasks.length - (tasks[tasks.length - 1]?.kind === 'sum' ? 1 : 0);
  const finished = ses.i >= tasks.length;
  const rootStyle = embedded ? {} : { height: vvh };
  useEffect(() => { if (finished && embedded) { const last = ses.res[ses.res.length - 1]; onDone?.(!!last?.ok); } }, [finished]);

  /* ---------- 休息 ---------- */
  if (rest) return (
    <div className="flex flex-col items-center justify-center gap-4 py-10 text-center" style={rootStyle}>
      <div className="breathe rounded-full" style={{ width: 120, height: 120, background: 'var(--accsoft)', border: '2px solid var(--accent)' }} />
      <p className="text-lg">吸 4 秒 · 呼 6 秒</p><p className="text-sub text-sm">连错几题很正常,缩小一点再来。</p>
      <Btn onClick={() => { setRest(false); setWrongRun(0); setSes((s) => { const keep = s.tasks.slice(s.i, s.i + 4); return { ...s, tasks: [...s.tasks.slice(0, s.i), ...keep, ...s.tasks.slice(-1)] }; }); }}>继续</Btn>
    </div>
  );
  if (finished) return <div className="py-10 text-center space-y-3"><Icon n="check" s={36} c="var(--ok)" /><p>{embedded ? `${ses.res.filter((r) => r.ok).length}/${ses.res.length} 题答对` : '已完成'}</p><Btn onClick={onExit}>{embedded ? '关闭' : '回到今日'}</Btn></div>;
  if (!t) return null;
  if (t.kind === 'sum') return <Summary ses={ses} onExit={onExit} setSes={setSes} embedded={embedded} />;

  const it = item(t.key); const ph = isPhraseKey(t.key);
  const recent = [...new Set(ses.res.map((r) => r.key).reverse())].slice(0, 5);
  const top = (
    <div className="flex items-center gap-2 px-3 pt-2 pb-1">
      {!embedded && <Btn v="t" onClick={() => { flushNow(); onExit(); }}><Icon n="pause" s={18} />暂存</Btn>}
      <div className="flex-1 flex gap-[2px] items-center" role="progressbar" aria-valuenow={ses.i} aria-valuemax={total}>{Array.from({ length: Math.min(total, 60) }).map((_, i) => <i key={i} style={{ flex: 1, height: 3, borderRadius: 2, background: i < ses.i * Math.min(total, 60) / total ? 'var(--accent)' : 'var(--line)', transition: 'background 220ms' }} />)}</div>
      {ses.res.length > 0 && <button className="ibtn" aria-label="撤销上一题" onClick={undo}><Icon n="undo" s={18} /></button>}
      <button className="ibtn" aria-label="更多" onClick={() => setMenu(!menu)}><Icon n="more" /></button>
    </div>
  );
  const menuRow = menu && !embedded && (
    <div className="flex gap-1 px-3 pb-1 fade-in text-sm"><Chip onClick={() => { setUI({ drawer: { type: 'queue' } }); setMenu(false); }}>本组队列</Chip><Chip onClick={() => { setMenu(false); mutate((s) => { if (s.session) s.session = { ...s.session, i: s.session.tasks.length - 1 }; }); }}>结束本轮</Chip><Chip onClick={() => setMenu(false)}>收起</Chip></div>
  );
  const srcTag = ses.kind !== 'mini' && <span className="text-[11px] text-sub inline-flex items-center gap-1"><span className="inkdot" style={{ width: 5, height: 5 }} />{SRC_NAMES[t.src] || ''}{t.step && !/^[tpw]\d?$/.test(t.step) ? ' · ' + t.step : ''}</span>;

  /* ---------- 识记卡 ---------- */
  if (t.kind === 'card') {
    const w = ph ? null : getWord(keyId(t.key)); const p = ph ? getPhrase(keyId(t.key)) : null;
    const known = (a: boolean) => {
      markSeen(t.key); haptic(10);
      if (a) { setSes((s) => ({ ...s, known: { ...s.known, [t.key]: 1 } })); next(); return; }
      setReveal(true); setDetailOpened(true); openObj(t.key);
    };
    return (
      <div className="flex flex-col" style={rootStyle}>
        {top}{menuRow}
        <div className="flex-1 scroll px-4 pb-3"><div className="max-w-[720px] mx-auto">
          <div className="flex items-center justify-between my-1">{srcTag}<span className="text-xs text-sub">识记卡</span></div>
          <FontCard k={t.key} size="hero" />
          {!reveal ? <div className="mt-6 text-center"><p className="text-sub mb-3">先猜一猜 · 你认识它吗?</p><Btn v="s" onClick={() => setReveal(true)}>看释义</Btn></div> : (
            <div className="mt-3 space-y-3 fade-in">
              {w && <div className="flex items-center gap-1 text-sm"><span className="f-ipa">/{w.ipa}/</span><SpeakBtn text={w.w} lang="en-GB" label="英音" /><SpeakBtn text={w.w} lang="en-US" label="美音" /></div>}
              <div className="flex items-baseline gap-2"><span className="italic text-[13px] font-semibold" style={{ color: w ? POS_COLOR[w.p] : 'var(--sub)', fontFamily: 'var(--f-body)' }}>{w ? POS_SHORT[w.p] : PTYPE_NAMES[p!.t]}</span><span className="f-zh text-[20px]">{w ? w.zh : p!.g}</span></div>
              {w && (w.ex[0] ? <Sent en={w.ex[0].en} zh={w.ex[0].zh} target={w.w} forms={w.forms} g={w.ex[0].g} /> : null)}
              {p && (p.ex[0] ? <Sent en={p.ex[0].en} zh={p.ex[0].zh} target={p.tk[0]} forms={p.tk} /> : <div className="text-sm text-sub">结构示意:<span className="f-body text-ink">{p.p}</span></div>)}
              {w && w.ph[0] && <div className="text-sm"><span className="text-sub">搭配 </span><span className="f-body">{getPhrase(w.ph[0]).p}</span></div>}
              {w?.sp[0] && <div className="text-sm"><span className="text-sub">拼写 </span>注意 {w.sp[0][3]}</div>}
              {it.leech && w?.mn && <div className="text-sm card p-2">助记 · {w.mn}</div>}
              {it.note && <div className="text-sm card p-2">笔记 · {it.note}</div>}
            </div>)}
        </div></div>
        <div className="p-3 safe-b flex gap-2 max-w-[720px] w-full mx-auto" style={{ flexDirection: st.settings.hand === 'left' ? 'row-reverse' : 'row' }}>
          {detailOpened ? <><Btn v="s" lg className="flex-[1]" onClick={() => openObj(t.key)}>再看详解</Btn><Btn lg className="flex-[2]" onClick={() => next()}>开始小测</Btn></> : <><Btn v="s" lg className="flex-[1]" onClick={() => known(false)}>不会 · 看详解</Btn><Btn lg className="flex-[2]" onClick={() => known(true)}>会 · 开始小测</Btn></>}
        </div>
      </div>
    );
  }
  if (!q) return null;
  const fb = ses.phase === 'fb'; const ok = !!ses.fb?.ok; const near = !!ses.fb?.near;
  const w = ph ? null : getWord(keyId(t.key)); const p = ph ? getPhrase(keyId(t.key)) : null;
  const inferred = ses.res[ses.res.length - 1]?.cause; const marked = (ses.marked || []).includes(t.key);
  const ex = w ? w.ex.find((e) => !e.g) || w.ex[0] : p?.ex[0];

  /* ---------- 题干 ---------- */
  const stem = (
    <div className="text-center py-3">
      {(q.qt === 'listen' || q.qt === 'dictation' || q.qt === 'pdictate') ? <div className="flex flex-col items-center gap-2"><button className="rounded-full tap flex items-center justify-center" style={{ width: 72, height: 72, background: 'var(--accsoft)', color: 'var(--accent)' }} onClick={() => speak(q.speak!)} aria-label="播放"><Icon n="speaker" s={32} /></button><button className="text-xs text-sub" onClick={() => speak(q.speak!, undefined, 0.55)}>慢速</button></div>
        : q.qt === 'en2zh' ? <div className="flex flex-col items-center gap-1"><div className="w-full text-left"><FontCard k={t.key} size="card" dblFav={false} showMeaning={false} /></div></div>
        : q.qt === 'reorder' ? <div className="f-zh text-[22px]">{q.stem}</div>
        : q.qt === 'cloze' || q.qt === 'pcloze' || q.qt === 'collocate' ? <div><p className="f-body text-[20px] leading-snug">{q.stem}</p>{q.cn && fb && <p className="text-sub text-sm mt-1">{q.cn}</p>}{q.sub && <p className="text-sub text-sm mt-2 f-zh" style={{ fontWeight: 500 }}>{q.sub}</p>}</div>
        : q.qt === 'confuse' ? <div><p className="f-body text-[19px]">{q.stem}</p><p className="f-zh text-sub mt-1">{q.sub}</p></div>
        : <div><div className={q.qt === 'zh2en' || q.qt === 'spell' || q.qt === 'upgrade' || q.qt === 'produce' ? 'f-zh text-[26px]' : 'f-head text-[40px]'}>{q.stem}</div>{q.sub && <div className="text-sub text-sm mt-1">{q.sub}</div>}</div>}
    </div>
  );
  const typed = ses.typed; const tgt = q.answer;
  const lineMode = q.mode === 'type' && (isPhraseKey(t.key) || tgt.length > 14 || st.settings.boxMode === 'line');
  const choiceKeyLabels = st.settings.keymap === 'vim' ? ['h', 'j', 'k', 'l'] : st.settings.keymap === 'single' ? (st.settings.hand === 'left' ? ['a', 's', 'd', 'f'] : ['j', 'k', 'l', ';']) : ['1', '2', '3', '4'];
  const diffBoxes = fb && q.mode === 'type' && !isPhraseKey(t.key);
  const answerArea = q.mode === 'choice' ? (
    <div className="space-y-1.5">
      {q.opts.map((o, i) => {
        const cls = fb ? (o.ok ? 'ok' : ses.sel === i ? 'bad' : 'dim') : ses.sel === i ? 'sel' : '';
        return <button key={i} className={`opt ${cls}`} disabled={fb || choiceLock} onClick={() => pick(i)} aria-label={`选项 ${i + 1} ${o.label}`}>{st.settings.showKeys && <span className="keycap">{choiceKeyLabels[i]}</span>}<span className={`flex-1 ${q.qt === 'en2zh' || q.qt === 'upgrade' ? 'f-zh' : 'f-body'} text-[17px]`} style={q.qt === 'en2zh' ? { fontWeight: 500 } : undefined}>{o.label}</span>{fb && o.ok && <Icon n="check" c="var(--ok)" />}{fb && !o.ok && ses.sel === i && <Icon n="x" c="var(--bad)" />}</button>;
      })}
    </div>
  ) : q.mode === 'type' ? (
    <div className="text-center" onClick={() => inRef.current?.focus()}>
      {!lineMode ? <div className="flex flex-wrap justify-center gap-1.5 py-2">{[...tgt].map((c, i) => {
        const ch = typed[i] || (i === 0 && q.hintText && !fb ? q.hintText : ''); const hinted = i === 0 && q.hintText && !typed[i] && !fb;
        const cls = fb ? (typed[i]?.toLowerCase() === c.toLowerCase() ? 'ok' : 'bad') : i === typed.length ? 'cur' : '';
        return <span key={i} className={`letter ${cls}`} style={hinted ? { color: 'var(--sub)' } : undefined}>{fb && diffBoxes ? c : ch}</span>;
      })}</div> : null}
      <input ref={inRef} value={typed} autoCapitalize="off" autoCorrect="off" spellCheck={false} autoComplete="off" inputMode="text" aria-label="输入答案" disabled={fb}
        onChange={(e) => setSes((s) => ({ ...s, typed: e.target.value.slice(0, lineMode ? 80 : tgt.length + 4) }))}
        className={lineMode ? 'w-full rounded-xl px-3 h-12 f-mono text-xl text-center' : 'absolute opacity-0 w-px h-px'} style={lineMode ? { background: 'var(--card)', border: '1.5px solid var(--accent)' } : undefined} placeholder={lineMode ? '输入' + (isPhraseKey(t.key) ? '短语' : '单词') : ''} />
      {fb && diffBoxes && typed && <div className="text-sm text-sub mt-1 font-mono">你写的:{[...typed].map((c, i) => <span key={i} style={{ color: c.toLowerCase() === tgt[i]?.toLowerCase() ? 'var(--ink)' : 'var(--bad)', textDecoration: c.toLowerCase() === tgt[i]?.toLowerCase() ? 'none' : 'underline' }}>{c}</span>)}</div>}
    </div>
  ) : q.mode === 'reorder' ? (
    <ReorderArea q={q} ses={ses} setSes={setSes} fb={fb} />
  ) : (
    <div className="space-y-2">
      <textarea value={selfTxt} onChange={(e) => setSelfTxt(e.target.value)} onFocus={() => setUI({ input: true })} onBlur={() => setUI({ input: false })} disabled={fb} placeholder="写一句或在心里说一遍" rows={3} className="w-full rounded-xl p-3 f-body" style={{ background: 'var(--card)', border: '1px solid var(--line)', fontSize: 16 }} />
      {fb && <div className="space-y-1.5 fade-in"><div className="card p-2.5"><div className="text-xs text-sub mb-0.5">范例</div><div className="f-body">{q.sentence || q.answer}</div></div>
        {['形式正确', '介词对', '语域合适'].map((c, i) => <label key={c} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={checks[i]} onChange={() => setChecks(checks.map((x, j) => (j === i ? !x : x)))} style={{ accentColor: 'var(--accent)' }} />{c}</label>)}</div>}
    </div>
  );
  const diffMsg = near ? '差一点 · 不扣错次' : ok ? ses.kind === 'learn' ? '记住了 · 再写一遍?' : `对了 · ${keyLabel(t.key).slice(0, 10)}` : '答错了';
  const showCause = fb && !ok && !near;
  const timerPaused = hoverPause.current || Date.now() < pauseUntil.current || document.hidden || !document.hasFocus() || drawerOpen.current || forceManual.current || ('speechSynthesis' in window && window.speechSynthesis.speaking);
  const feedback = fb && q.mode !== 'self' && (
    <div className="mt-3 space-y-2 fade-in rise" aria-live="polite" style={timer && timer.left <= 300 ? { opacity: 0.8, transition: 'opacity 200ms' } : undefined} onPointerEnter={() => { hoverPause.current = true; }} onPointerLeave={() => { hoverPause.current = false; pauseUntil.current = Date.now() + 1500; }} onClickCapture={pinFeedback} onFocusCapture={pinFeedback}>
      <div className="flex items-center gap-2"><Icon n={ok ? 'check' : near ? 'check' : 'x'} c={ok ? 'var(--ok)' : near ? 'var(--warn)' : 'var(--bad)'} sw={2.2} /><b style={{ color: ok ? 'var(--ok)' : near ? 'var(--warn)' : 'var(--bad)' }}>{diffMsg}</b>{!ok && <span className="text-sm text-sub">正确:</span>}{!ok && <b className="f-body text-[17px]">{q.answer}</b>}</div>
      {it.leech && !ok && w?.mn && <div className="text-sm card p-2">助记 · {w.mn}</div>}
      {q.qt === 'synonym' && w ? (() => {
        // 答后才对照中文:近义词释义查词库,查不到标“词库外”,绝不借用目标词中文冒充。
        const ans = q.opts.find((o) => o.ok)?.label || '';
        const gloss = WORDS.find((z) => z.w.toLowerCase() === ans.toLowerCase())?.zh || '词库外近义词';
        return <div className="card p-2.5 space-y-1.5"><div className="text-[11px] text-sub font-semibold">词义对照</div><div className="f-zh text-sm"><b className="f-body">{w.w}</b><span className="text-sub"> · </span>{w.zh}</div><div className="f-zh text-sm"><b className="f-body">{ans}</b><span className="text-sub"> · </span>{gloss}</div></div>;
      })() : <div className="f-zh text-[17px]">{w ? <><span className="italic text-xs mr-1" style={{ color: POS_COLOR[w.p] }}>{POS_SHORT[w.p]}</span>{w.zh}</> : p!.g}</div>}
      {ex && (!ok || exp) && (st.settings.feedback !== 'low' || exp) ? <Sent en={ex.en} zh={ex.zh} target={w?.w || p?.tk[0]} forms={w ? w.forms : p?.tk} g={ex.g} size={15} /> : ex ? <Sent en={ex.en} zh="" target={w?.w || p?.tk[0]} forms={w ? w.forms : p?.tk} g={ex.g} size={15} showZh={false} /> : null}
      {it.note && <div className="text-sm text-sub">笔记 · {it.note}</div>}
      <div className="flex items-center gap-1 flex-wrap"><button className="text-sm px-2 py-1 rounded-lg" aria-pressed={marked} onClick={() => setSes((s) => ({ ...s, marked: marked ? (s.marked || []).filter((k) => k !== t.key) : [...new Set([...(s.marked || []), t.key]) ] }))}>{marked ? '⚑ 已标记' : '⚑ 回头看'}</button><button className="ibtn" aria-label="收藏" onClick={() => toggleFlag(t.key, 'fav')}><Icon n={it.fav ? 'starOn' : 'star'} c={it.fav ? 'var(--warn)' : undefined} /></button><SpeakBtn text={keyLabel(t.key)} /><button className="ibtn" aria-label="笔记" onClick={() => setUI({ drawer: { type: 'notes', key: t.key } })}><Icon n="note" /></button><button className="ibtn" aria-label="再练这个" onClick={() => setUI({ drawer: { type: 'mini', key: t.key } })}><Icon n="drill" /></button><button className="text-sm text-sub px-2" onClick={() => setExp(!exp)}>{exp ? '收起' : '展开 ›'}</button>
        <button className="text-sm px-2" style={{ color: 'var(--accent)' }} onClick={() => openObj(t.key)}>词条</button></div>
      {exp && w && <div className="text-sm space-y-1 fade-in">{w.syn.length > 0 && <div><span className="text-sub">近义 </span>{w.syn.join(' · ')}</div>}{w.ph[0] && <div><span className="text-sub">搭配 </span><span className="f-body">{getPhrase(w.ph[0]).p}</span></div>}{w.mn && <div><span className="text-sub">助记 </span>{w.mn}</div>}</div>}
      {showCause && <div className="flex flex-wrap items-center gap-1.5"><span className="text-xs text-sub">原因</span>{CAUSES.map(([id, l]) => <Chip key={id} sm on={inferred === id} onClick={() => { mutate((s) => { const x = ensure(s, t.key); x.cause = [...(x.cause || []).slice(0, -1), id]; if (id === 'confuse' && w) { const sel = q.opts[ses.sel]?.label; const o = sel && WORDS.find((z) => z.w === sel); if (o) { s.confuse.push([w.id, o.id]); } } }); setSes((s) => ({ ...s, res: s.res.map((r, i) => (i === s.res.length - 1 ? { ...r, cause: id } : r)) })); if (id === 'confuse') receipt('已记入易混对', { scope: 'sess' }); }}>{l}</Chip>)}</div>}
      <ReceiptLine scope="sess" />
      {timer && <div className="h-[2px] overflow-hidden" role="progressbar" aria-label="自动继续倒计时" aria-valuemin={0} aria-valuemax={timer.total} aria-valuenow={Math.round(timer.left)}><div style={{ width: `${Math.max(0, timer.left / timer.total * 100)}%`, height: '100%', background: timerPaused ? 'var(--sub)' : 'var(--accent)', transition: 'width 50ms linear' }} /></div>}
    </div>
  );
  const typeBar = q.mode === 'type' && !fb;
  const bottom = (
    <div className="px-3 pb-3 pt-2 safe-b max-w-[720px] w-full mx-auto" style={{ borderTop: typeBar ? '1px solid var(--line)' : undefined, background: typeBar ? 'var(--canvas)' : undefined }}>
      {typeBar ? <div className="flex gap-2" style={{ flexDirection: st.settings.hand === 'left' ? 'row-reverse' : 'row' }}>
        <Btn v="s" lg className="flex-1" disabled={t.hint === 9 || !q.hintText && hintN > 2} why="本题无提示" onClick={() => setHintN(hintN + 1)}>提示{hintN ? ` ${hintN}` : ''}</Btn>
        <Btn lg className="flex-[2]" disabled={!typed.trim()} why="先写点什么" onClick={submitType}>确认</Btn></div>
        : q.mode === 'reorder' && !fb ? <Btn lg className="w-full" disabled={!ses.typed} why="先点选语块" onClick={() => { const ord = ses.typed.split(',').filter(Boolean).map(Number).map((i) => q.chunks![i]).join(' '); answer(ord === q.answer, { typed: ses.typed }); }}>确认</Btn>
        : q.mode === 'self' && !fb ? <Btn lg className="w-full" onClick={() => answer(true, { selfGrade: 3 })}>看范例</Btn>
        : q.mode === 'self' && fb ? <div className="flex gap-2"><Btn v="s" lg className="flex-1" onClick={() => { grade(false); }}>困难</Btn><Btn lg className="flex-[2]" onClick={() => grade(true)}>良好</Btn></div>
        : fb ? <Btn lg className="w-full" onClick={advanceQ}>{ses.i >= total - 1 ? '完成' : ok ? '继续' : '知道了 · 继续'}</Btn>
        : <div className="h-12" />}
    </div>
  );
  function grade(good: boolean) {
    // 自评产出:recordAnswer 已在“看范例”时计入一次维度与调度,这里只用自评
    // 修正连续正确计数,避免重复加 dims 导致产出维度虚高。
    if (!t) return;
    mutate((s) => { const x = ensure(s, t.key); if (!good) x.cons = 0; });
    advanceQ();
  }
  return (
    <div className="flex flex-col" style={rootStyle}>
      {top}{menuRow}
      <div className="flex-1 scroll px-4"><div className="max-w-[720px] mx-auto">
        <div className="flex items-center justify-between mt-1 mb-0.5">{srcTag}<span className="text-[11px] text-sub">{QT_NAMES[q.qt]}</span></div>
        {stem}
        <div className="mt-1">{answerArea}</div>
        {feedback}
        {q.mode === 'self' && fb && <ReceiptLine scope="sess" />}
        <div style={{ height: 12 }} />
      </div></div>
      {!typing && recent.length > 0 && !embedded && <div className="px-3 pb-1 max-w-[720px] w-full mx-auto"><div className="flex items-center gap-1.5 overflow-x-auto nosb"><span className="text-[11px] text-sub flex-none">回看</span>{recent.map((k) => <button key={k} className="chip sm flex-none" onClick={() => openObj(k)}>{keyLabel(k).slice(0, 14)}</button>)}</div></div>}
      {bottom}
    </div>
  );
}

function ReorderArea({ q, ses, setSes, fb }: { q: ReturnType<typeof makeQ>; ses: Session; setSes: (f: (s: Session) => Session) => void; fb: boolean }) {
  const order = ses.typed.split(',').filter(Boolean).map(Number);
  const toggle = (i: number) => { if (fb) return; haptic(8); setSes((s) => ({ ...s, typed: (order.includes(i) ? order.filter((x) => x !== i) : [...order, i]).join(',') })); };
  return (
    <div className="space-y-3">
      <div className="min-h-[52px] rounded-xl p-2 flex flex-wrap gap-1.5 items-center dash" style={{ borderColor: 'var(--line)', borderStyle: 'dashed' }}>{order.length ? order.map((i) => <button key={i} className="chip f-body" style={{ height: 34, fontSize: 16, color: 'var(--ink)' }} onClick={() => toggle(i)}>{q.chunks![i]}</button>) : <span className="text-sub text-sm">按顺序点选语块</span>}</div>
      <div className="flex flex-wrap gap-1.5">{q.chunks!.map((c, i) => <button key={i} disabled={order.includes(i)} className="chip f-body" style={{ height: 34, fontSize: 16, color: order.includes(i) ? 'var(--line)' : 'var(--ink)' }} onClick={() => toggle(i)}>{c}</button>)}</div>
    </div>
  );
}

/* ---------- 小结 ---------- */
function Summary({ ses, onExit, setSes, embedded }: { ses: Session; onExit: () => void; setSes: (f: (s: Session) => Session) => void; embedded?: boolean }) {
  const s = useS(); const res = ses.res; const okN = res.filter((r) => r.ok).length;
  const done = useRef(false);
  const byKey: Record<string, { ok: number; n: number; steps: string[] }> = {}; res.forEach((r) => { const b = (byKey[r.key] = byKey[r.key] || { ok: 0, n: 0, steps: [] }); b.n++; if (r.ok) b.ok++; });
  const learnKeys = [...new Set(ses.tasks.filter((x) => x.kind === 'card').map((x) => x.key))];
  useEffect(() => {
    if (done.current) return; done.current = true;
    if (ses.kind === 'learn') { const acc: Record<string, number> = {}; learnKeys.forEach((k) => { const b = byKey[k]; acc[k] = b ? b.ok / b.n : ses.known[k] ? 1 : 0.5; }); finishLearn(learnKeys, acc); sfx('chord'); haptic([20, 40, 60]); }
    if (ses.kind === 'test') {
      const tiers = [0, 0, 0, 0], cnt = [0, 0, 0, 0];
      ses.tasks.forEach((tk, i) => { const m = tk.step?.match(/^t(\d)$/); const r = res[i]; if (m && r?.key === tk.key && r.qt === tk.qt) { cnt[+m[1]]++; if (r.ok) tiers[+m[1]]++; } });
      mutate((st) => { st.plan.known = tiers.map((v, i) => (cnt[i] ? (v / cnt[i] >= 0.9 ? 0.9 : v / cnt[i] >= 0.75 ? 0.5 : 0) : 0)); st.plan.tested = true; st.flags.placementDone = 1; });
      receipt('已按体检校准起点', { scope: 'sum' });
    }
    mutate((st) => { const w = Object.keys(st.items).filter((k) => !isPhraseKey(k) && st.items[k].st !== 'new').length; const b = Math.floor(w / 500); if (b >= 1 && !st.flags['stage' + b]) { st.flags['stage' + b] = 1; st.log.push({ t: Date.now(), k: '系统决策', d: `学满 ${b * 500} 词·阶段检测` }); } bump(st, {}); });
  }, []);
  const spellWrong = res.filter((r) => !r.ok && (r.qt === 'spell' || r.qt === 'dictation' || r.qt === 'pdictate')).map((r) => r.key);
  const wrong = [...new Set(res.filter((r) => !r.ok).map((r) => r.key))];
  const markedKeys = [...new Set(ses.marked || [])];
  const slowOrHint = [...new Set(res.filter((r) => r.ok && (r.ms > 6000 || r.hint > 0 || r.grade <= 2) && !wrong.includes(r.key)).map((r) => r.key))];
  const seenReview = new Set([...wrong, ...slowOrHint]);
  const markedOnly = markedKeys.filter((k) => !seenReview.has(k)); markedOnly.forEach((k) => seenReview.add(k));
  const allCorrect = [...new Set(res.filter((r) => r.ok).map((r) => r.key))].filter((k) => !seenReview.has(k));
  const reviewGroups = [{ title: '答错', keys: wrong }, { title: '答对但慢或用了提示', keys: slowOrHint }, { title: '回头看', keys: markedOnly }, { title: '其他答对', keys: allCorrect }].filter((g) => g.keys.length);
  const times: Record<string, number[]> = {}; res.forEach((r) => (times[r.qt] = [...(times[r.qt] || []), r.ms]));
  const maxT = Math.max(1, ...Object.values(times).map((v) => v.reduce((a, b) => a + b, 0) / v.length));
  const suggest = spellWrong.length >= 3 ? { t: `拼写错 ${spellWrong.length} 个`, a: '加入错题默写', run: () => { setUI({ drawer: { type: 'lists', key: spellWrong[0] } }); } } : wrong.length ? { t: `${wrong.length} 个答错`, a: '再练这些', run: () => { setUI({ drawer: { type: 'mini', key: wrong[0] } }); } } : { t: '全部答对', a: '', run: () => { } };
  const acc = res.length ? okN / res.length : 0;
  const lightDots = ses.kind === 'learn' ? learnKeys.filter((k) => !isPhraseKey(k)) : [];
  const near = learnKeys.filter((k) => byKey[k] && byKey[k].ok / byKey[k].n < 0.75);
  const cat = (qts: string[]) => { const r = res.filter((x) => qts.includes(x.qt)); return `${r.filter((x) => x.ok).length}`; };
  // 复习做满一轮配额后若仍有到期,提供续练入口(避免“每天量太少”又不强迫一次刷完)
  const remainingDue = (ses.kind === 'review' || ses.kind === 'light') && !embedded ? dueKeys(Date.now(), s).length : 0;
  return (
    <div className="px-4 py-4 max-w-[720px] mx-auto text-center space-y-4 scroll" style={{ height: embedded ? undefined : '100%' }}>
      <h2 className="text-xl font-semibold">{ses.kind === 'learn' ? '这一组完成了' : ses.kind === 'test' ? '体检完成' : ses.title + '完成'}</h2>
      {ses.kind === 'learn' ? <>
        <div className="flex justify-center gap-3 py-2">{lightDots.map((k, i) => { const b = byKey[k]; const a = b ? b.ok / b.n : 1; return <i key={k} className="dot lightdot" style={{ width: 16, height: 16, background: a >= 0.9 ? 'var(--ok)' : a >= 0.6 ? 'var(--warn)' : 'var(--bad)', animationDelay: `${i * 100}ms` }} />; })}</div>
        <p className="text-sub">认 {cat(['en2zh', 'zh2en', 'listen', 'confuse'])} · 写 {cat(['spell', 'dictation'])} · 用 {cat(['cloze', 'synonym', 'pcloze', 'collocate', 'reorder', 'upgrade'])}</p>
      </> : <div className="flex justify-center py-2"><BigRing v={acc} s={96} w={9} c={acc >= 0.8 ? 'var(--ok)' : 'var(--warn)'}><b className="text-xl">{Math.round(acc * 100)}%</b></BigRing></div>}
      {ses.kind !== 'learn' && ses.kind !== 'test' && <div className="text-left space-y-1.5 max-w-sm mx-auto">{Object.entries(times).map(([qt, v]) => <div key={qt} className="flex items-center gap-2 text-xs"><span className="w-20 text-sub">{QT_NAMES[qt]}</span><div className="flex-1"><Prog v={v.reduce((a, b) => a + b, 0) / v.length / maxT} h={5} /></div><span className="w-10 text-right text-sub">{(v.reduce((a, b) => a + b, 0) / v.length / 1000).toFixed(1)}s</span></div>)}</div>}
      {ses.kind === 'test' && <p className="text-sub">已按结果校准起点,计划已更新。</p>}
      {ses.kind === 'test' && <div className="text-left space-y-3 max-w-xl mx-auto">{reviewGroups.map((g) => <section key={g.title}><h3 className="text-sm font-semibold mb-1">{g.title} · {g.keys.length}</h3><div className="space-y-1">{g.keys.map((k) => <button key={k} className="row hv w-full text-left px-2 rounded-lg" onClick={() => openObj(k)}><span className="f-head text-lg">{keyLabel(k)}</span><span className="text-sm text-sub truncate">{isPhraseKey(k) ? getPhrase(keyId(k)).g : getWord(keyId(k)).zh}</span><span className="text-accent">›</span></button>)}</div></section>)}</div>}
      {markedKeys.length > 0 && <div className="flex items-center justify-center gap-2"><span className="text-sm text-sub">回头看 · {markedKeys.length}</span><Btn v="s" onClick={() => startSession(buildFromKeys(markedKeys, '回头看复习'))}>复习标记项</Btn></div>}
      {near.length > 0 && <div><div className="text-xs text-sub mb-1">差一点的词</div><div className="flex gap-2 overflow-x-auto nosb justify-center">{near.map((k) => <div key={k} className="flex-none w-44"><FontCard k={k} size="card" dblFav={false} onClick={() => { }} /></div>)}</div></div>}
      {ses.tray.length > 0 && <div className="flex flex-wrap justify-center gap-1.5">{ses.tray.map((n) => <Chip key={n} sm on>{n}</Chip>)}</div>}
      {suggest.a && <div className="flex items-center justify-center gap-2 text-sm"><span className="text-sub">下一步 · {suggest.t}</span><Btn v="s" onClick={suggest.run}>{suggest.a}</Btn></div>}
      {remainingDue > 0 && <div className="flex items-center justify-center gap-2 text-sm"><span className="text-sub">仍有 {remainingDue} 项到期</span><Btn v="s" onClick={() => startSession(buildReview())}>继续复习</Btn></div>}
      <ReceiptLine scope="*" />
      <div className="flex gap-2 justify-center pt-1 pb-4 safe-b">
        {ses.kind === 'learn' && near.length > 0 && <Btn v="s" onClick={() => { const k = near[0]; setUI({ drawer: { type: 'sess', key: k } }); }}>再写一遍</Btn>}
        <Btn lg onClick={() => { mutate((st) => { if (!embedded && st.session?.id === ses.id) st.session = null; }); void setSes; void s; onExit(); }}>{ses.kind === 'learn' ? '继续' : '完成'}</Btn>
      </div>
    </div>
  );
}

/* ---------- 全屏学习页(存储驱动) ---------- */
export function SessionPage() {
  const s = useS(); const ses = s.session;
  useEffect(() => { if (!ses) location.hash = '#/'; }, [ses]);
  if (!ses) return null;
  const setSes = (f: (x: Session) => Session) => mutate((st) => { if (st.session) st.session = f(st.session); });
  return (
    <div className="fixed inset-0 z-30" style={{ background: 'var(--canvas)' }}>
      <div className="h-full max-w-[760px] mx-auto"><SessionRunner ses={ses} setSes={setSes} onExit={() => { location.hash = '#/'; }} /></div>
    </div>
  );
}
export { TRAIN_INFO, PhraseHead, formMap, wk, Ring, today };
