import { styledMove, ENGINE_STYLES } from "./lib/engineStyle";
import { useOffline } from "./lib/useOffline";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Chess } from "chess.js";
import Board, { PieceImg, type Arrow } from "./components/Board";
import Icon from "./components/Icon";
import AnalysisPanel from "./components/AnalysisPanel";
import MovesPanel from "./components/MovesPanel";
import SettingsPanel from "./components/SettingsPanel";
import EditorModal from "./components/EditorModal";
import { EvalBar } from "./components/widgets";
import { getPlayerEngine, getAnalyzerEngine, getReviewEngine, resetEngines, type InfoLine, type SearchHandle } from "./engine/uci";
import type { Color, EvalRec, Line, Ply, Settings } from "./lib/types";
import {
  START_FEN,
  fenKey,
  fenToPieces,
  gameStatus,
  isPromotionMove,
  materialInfo,
  replay,
  sqToIdx,
  sanOf,
  tryMove,
  tryUci,
  turnOf,
  COLOR_ZH,
  validateFenStrict,
} from "./lib/chessutil";
import { ANALYSIS_LEVELS, DEFAULT_SETTINGS, LEVELS, PACE_MUL, levelProfile } from "./lib/config";
import { hasSearchDepth, wdlForWhite, evalWords, scoreStr, terminalRec, winPct, CLS_META, classifyRootPair, type PlyReview } from "./lib/analysis";
import { useStableEvaluation } from "./lib/useStableEvaluation";
import { hasPairedDepth, planThink, SearchHesitation, smoothSearchBudget, type ThinkPlan } from "./lib/humanlike";
import { openingName } from "./lib/openings";
import { playSound } from "./lib/sound";
import { parseSavedGame, SESSION_KEY } from "./lib/session";
import { reviewKey, snapshotAnalysis } from "./lib/sessionAnalysis";
import { CLOCKS, clockText, useChessClock } from "./lib/useChessClock";

type Human = Color | "both" | "ai";
const opp = (c: Color): Color => (c === "w" ? "b" : "w");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem("chess-sf-settings-v1");
    if (raw) {
      const saved = JSON.parse(raw) as Partial<Settings>;
      const s = { ...DEFAULT_SETTINGS, ...saved };
      if (!ENGINE_STYLES.some(style => style.value === s.engineStyle)) s.engineStyle = DEFAULT_SETTINGS.engineStyle;

      if (!Number.isInteger(s.level) || s.level < 0 || s.level >= LEVELS.length) s.level = DEFAULT_SETTINGS.level;
      if (!Number.isInteger(s.analysisLevel) || s.analysisLevel < 0 || s.analysisLevel >= ANALYSIS_LEVELS.length) s.analysisLevel = DEFAULT_SETTINGS.analysisLevel;
      if (![0, 1, 2].includes(s.pace)) s.pace = DEFAULT_SETTINGS.pace;
      for (const key of ["aiWhiteLevel", "aiBlackLevel"] as const) if (!Number.isInteger(s[key]) || s[key] < 0 || s[key] >= LEVELS.length) s[key] = DEFAULT_SETTINGS[key];
      if (!["w", "b", "r", "both", "ai"].includes(s.side)) s.side = DEFAULT_SETTINGS.side;
      if (!Number.isFinite(s.depthCap) || s.depthCap < 1 || s.depthCap > 99) s.depthCap = DEFAULT_SETTINGS.depthCap;
      if (![10, 12, 14, 16, 18, 20, 22, 24, 28, 32].includes(s.reviewDepth)) s.reviewDepth = DEFAULT_SETTINGS.reviewDepth;
      if (![1, 3].includes(s.arrowCount)) s.arrowCount = DEFAULT_SETTINGS.arrowCount;
      if (![32, 64, 128].includes(s.hashMb)) s.hashMb = DEFAULT_SETTINGS.hashMb;
      if (![500, 850, 1400].includes(s.previewMs)) s.previewMs = DEFAULT_SETTINGS.previewMs;
      if (typeof s.moveAnimation !== "boolean") s.moveAnimation = DEFAULT_SETTINGS.moveAnimation;
      if (!Number.isFinite(s.fixedMs) || s.fixedMs < 100 || s.fixedMs > 120000) s.fixedMs = DEFAULT_SETTINGS.fixedMs;      for (const side of ["White", "Black"] as const) {
        const style = `ai${side}Style` as const, human = `ai${side}HumanLike` as const, pace = `ai${side}Pace` as const, fixed = `ai${side}FixedMs` as const;
        if (!ENGINE_STYLES.some(x => x.value === saved[style])) s[style] = s.engineStyle;
        if (typeof saved[human] !== 'boolean') s[human] = s.humanLike;
        if (![0,1,2].includes(saved[pace] as number)) s[pace] = s.pace;
        if (!Number.isFinite(saved[fixed]) || saved[fixed]! < 100 || saved[fixed]! > 120000) s[fixed] = s.fixedMs;
      }
      return s;
    }
  } catch {
    /* ignore */
  }
  return DEFAULT_SETTINGS;
}

type Theme = "light" | "dark";
function loadTheme(): Theme {
  try {
    const saved = localStorage.getItem("chess-theme-v1");
    if (saved === "light" || saved === "dark") return saved;
    return window.matchMedia?.("(prefers-color-scheme: light)").matches ? "light" : "dark";
  } catch { return "dark"; }
}

export default function App() {
  const offline = useOffline();
  const timer = useChessClock();
  const [customClockMinutes, setCustomClockMinutes] = useState(5);
  const [customClockIncrement, setCustomClockIncrement] = useState(0);
  const [engineGeneration, setEngineGeneration] = useState(0);
  const [theme, setTheme] = useState<Theme>(loadTheme);
  useEffect(() => { try { localStorage.setItem("chess-theme-v1", theme); } catch { /* 可继续使用 */ } }, [theme]);
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const sRef = useRef(settings);
  sRef.current = settings;
  const set = useCallback((p: Partial<Settings>) => setSettings((s) => ({ ...s, ...p })), []);
  useEffect(() => {
    try {
      localStorage.setItem("chess-sf-settings-v1", JSON.stringify(settings));
    } catch {
      /* ignore */
    }
  }, [settings]);

  const [recoverable, setRecoverable] = useState(() => { try { const raw = localStorage.getItem(SESSION_KEY); return raw ? parseSavedGame(raw) : null; } catch { return null; } });
  const [resumeRequired, setResumeRequired] = useState(false);
  const [startFen, setStartFen] = useState(START_FEN);
  const [plies, setPlies] = useState<Ply[]>([]);
  const [redo, setRedo] = useState<Ply[]>([]);
  const [view, setView] = useState<number | null>(null);
  const [humanColor, setHumanColor] = useState<Human>(() => {
    const s = loadSettings().side;
    return s === "r" ? (Math.random() < 0.5 ? "w" : "b") : s;
  });
  const [aiPaused, setAiPaused] = useState(() => loadSettings().side === "ai");
  const aiStep = useRef(false);
  const [forced, setForced] = useState<{ text: string; winner: Color | "draw" } | null>(null);
  const [tab, setTab] = useState<"analysis" | "moves" | "settings">("analysis");
  const [editor, setEditor] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [promo, setPromo] = useState<{ from: string; to: string } | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [focusLine, setFocusLine] = useState<{ fen: string; uci: string } | null>(null);
  const [thinking, setThinking] = useState<null | { start: number; plan?: ThinkPlan }>(null);
  const [nowT, setNowT] = useState(0);
  const [engineReady, setEngineReady] = useState(false);
  const [engineErr, setEngineErr] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [reviewing, setReviewing] = useState<null | { done: number; total: number; depth: number; target: number; nps: number }>(null);
  const [tick, setTick] = useState(0);
  const [kick, setKick] = useState(0);

  const evalsRef = useRef<Map<string, EvalRec>>(new Map());
  const tickTimer = useRef<number | null>(null);
  const turnStart = useRef(performance.now());
  const reviewToken = useRef(0);
  const reviewHandle = useRef<SearchHandle | null>(null);
  const reviewActive = useRef(false);
  const reviewResults = useRef(new Map<string, PlyReview>());
  // Save the game immediately and coalesce frequent engine updates; flush on pagehide.
  // Never overwrite a saved session before the user has decided whether to restore it.
  const persistTimer = useRef<number | null>(null);
  const persistRef = useRef<() => void>(() => {});
  persistRef.current = () => {
    if (recoverable) return;
    try {
      if (!plies.length && !redo.length && startFen === START_FEN && !forced) localStorage.removeItem(SESSION_KEY);
      else {
        const analysis = snapshotAnalysis(evalsRef.current, reviewResults.current, startFen, plies, redo);
        const base = {version:1, startFen, plies, redo, humanColor, forced, view};
        // Prefer recent results; reduce cache gradually instead of dropping all
        // analysis if a long game or a small browser quota reaches the limit.
        for (const limit of [200, 100, 50, 20, 0]) {
          const saved = { evaluations: limit ? analysis.evaluations.slice(-limit) : [], reviews: limit ? analysis.reviews.slice(-limit) : [] };
          const text = JSON.stringify({...base, analysis:saved});
          if (text.length > 950_000) continue;
          try { localStorage.setItem(SESSION_KEY, text); return; } catch { /* retry a smaller cache */ }
        }
        localStorage.setItem(SESSION_KEY, JSON.stringify(base));
      }
    } catch { /* Storage is optional; the current game remains playable. */ }
  };
  useEffect(() => { persistRef.current(); }, [recoverable, startFen, plies, redo, humanColor, forced, view]);
  useEffect(() => {
    if (recoverable || persistTimer.current !== null) return;
    persistTimer.current = window.setTimeout(() => { persistTimer.current = null; persistRef.current(); }, 1000);
  }, [tick, recoverable]);
  useEffect(() => {
    const flush = () => persistRef.current();
    window.addEventListener("pagehide", flush);
    return () => { window.removeEventListener("pagehide", flush); if (persistTimer.current !== null) window.clearTimeout(persistTimer.current); persistTimer.current = null; };
  }, []);
  const cancelReview = useCallback(() => {
    reviewActive.current = false;
    reviewToken.current++;
    reviewHandle.current?.stop();
    reviewHandle.current = null;
    setReviewing(null);
  }, []);

  const scheduleTick = () => {
    if (tickTimer.current) return;
    tickTimer.current = window.setTimeout(() => {
      tickTimer.current = null;
      setTick((t) => t + 1);
    }, 120);
  };

  const showToast = (m: string) => {
    setToast(m);
    window.setTimeout(() => setToast((cur) => (cur === m ? null : cur)), 2600);
  };

  // —— 引擎加载 ——
  useEffect(() => {
    const analyzer = getAnalyzerEngine();
    let dead = false;
    const to = window.setTimeout(() => {
      if (!dead) setEngineErr((cur) => cur ?? "timeout");
    }, 30000);
    analyzer.ready
      .then(() => { clearTimeout(to); if (!dead) { setEngineReady(true); setEngineErr(null); } })
      .catch((e) => { clearTimeout(to); if (!dead) setEngineErr(String(e)); });
    return () => {
      dead = true;
      clearTimeout(to);
    };
  }, [engineGeneration]);
  useEffect(() => {
    if (engineReady) setEngineErr(null);
  }, [engineReady]);

  // —— 派生状态 ——
  const chess = useMemo(() => replay(startFen, plies), [startFen, plies]);
  const fens = useMemo(() => [startFen, ...plies.map((p) => p.fenAfter)], [startFen, plies]);
  const status = useMemo(() => gameStatus(chess), [chess]);
  const over = status.over || !!forced || !!timer.clock.expired;
  const result = forced ?? (status.over ? { text: status.text, winner: status.winner! } : null);
  useEffect(() => { if ((status.over || forced || (humanColor === "ai" && aiPaused)) && timer.clock.running) timer.pause(); }, [status.over, forced, humanColor, aiPaused, timer.clock.running, timer.pause]);
  const turn = chess.turn();
  const viewIdx = view ?? plies.length;
  const live = view === null;
  const viewFen = fens[Math.min(viewIdx, fens.length - 1)];
  const liveFen = fens[fens.length - 1];
  const humanTurn = humanColor === "both" || turn === humanColor;
  const canPlay = live && !over && humanTurn && !editor && !resumeRequired && !recoverable && (timer.clock.control === "off" || !!timer.clock.running);
  const bottom: Color = (humanColor === "both" || humanColor === "ai") ? (settings.userOnTop ? "b" : "w") : settings.userOnTop ? opp(humanColor) : humanColor;
  const pieces = useMemo(() => fenToPieces(viewFen), [viewFen]);
  const viewChess = useMemo(() => new Chess(viewFen), [viewFen]);
  const lastPly = viewIdx > 0 ? plies[viewIdx - 1] : null;
  const checkSq = useMemo(() => {
    if (!viewChess.isCheck()) return null;
    const t = viewChess.turn();
    const i = pieces.findIndex((p) => p && p.type === "k" && p.color === t);
    return i >= 0 ? "abcdefgh"[i % 8] + (Math.floor(i / 8) + 1) : null;
  }, [viewChess, pieces]);
  const targets = useMemo(() => {
    if (!selected || !canPlay) return [];
    try {
      return viewChess.moves({ square: selected as never, verbose: true }).map((m) => ({ sq: m.to, capture: !!m.captured }));
    } catch {
      return [];
    }
  }, [selected, canPlay, viewChess]);

  const recOf = (fen: string): EvalRec | undefined => evalsRef.current.get(fenKey(fen));
  const viewRec = useStableEvaluation(viewFen, recOf(viewFen), running || !!reviewing);
  void tick;

  // 回合开始计时（用于记录你的用时）
  useEffect(() => {
    turnStart.current = performance.now();
  }, [plies.length, startFen]);

  // —— 落子 ——
  const commitPly = useCallback((p: Ply, byHuman: boolean) => {
    if (!timer.move(p.color)) return;
    if (reviewActive.current) cancelReview();
    setPlies((prev) => [...prev, p]);
    setRedo([]);
    setSelected(null);
    setHint(null);
    setPromo(null);
    if (byHuman) setView(null);
    if (sRef.current.sound) {
      const chk = p.san.includes("#") || p.san.includes("+");
      playSound(p.san.includes("#") ? "end" : chk ? "check" : p.captured ? "capture" : "move");
    }
  }, [cancelReview, timer.move]);

  const doHumanMove = (from: string, to: string, promotion?: string) => {
    const p = tryMove(viewFen, from, to, promotion);
    if (!p) {
      setSelected(null);
      return;
    }
    p.by = "human";
    p.ms = performance.now() - turnStart.current;
    commitPly(p, true);
  };

  const attemptMove = (from: string, to: string) => {
    if (!canPlay) return;
    if (isPromotionMove(viewFen, from, to)) {
      if (settings.autoQueen) doHumanMove(from, to, "q");
      else setPromo({ from, to });
      return;
    }
    doHumanMove(from, to);
  };

  const onSquareClick = (sq: string) => {
    if (!canPlay) {
      setSelected(null);
      return;
    }
    if (selected && targets.some((t) => t.sq === sq)) {
      attemptMove(selected, sq);
      return;
    }
    const pc = pieces[sqToIdx(sq)];
    if (pc && pc.color === turn) setSelected(selected === sq ? null : sq);
    else setSelected(null);
  };

  // —— 引擎走棋 ——
  useEffect(() => {
    if (!engineReady || over || editor || resumeRequired || recoverable || (timer.clock.control !== "off" && !timer.clock.running) || humanColor === "both" || turn === humanColor || (humanColor === "ai" && aiPaused)) return;
    let cancelled = false;
    let handle: SearchHandle | undefined;
    let searchTimer: number | undefined;
    let searchDone = false;
    const player = getPlayerEngine();
    const fen = liveFen;
    const t0 = performance.now();
    const s = sRef.current;
    (async () => {
      setThinking({ start: t0 });
      const engineLevel = LEVELS[humanColor === "ai" ? (turn === "w" ? s.aiWhiteLevel : s.aiBlackLevel) : s.level];
      const ai = humanColor === "ai", white = turn === "w";
      const style = ai ? (white ? s.aiWhiteStyle : s.aiBlackStyle) : s.engineStyle;
      const humanLike = ai ? (white ? s.aiWhiteHumanLike : s.aiBlackHumanLike) : s.humanLike;
      const pace = ai ? (white ? s.aiWhitePace : s.aiBlackPace) : s.pace;
      const fixedMs = ai ? (white ? s.aiWhiteFixedMs : s.aiBlackFixedMs) : s.fixedMs;
      let plan: ThinkPlan | undefined;
      const rec = evalsRef.current.get(fenKey(fen));
      const prevRec = plies.length >= 1 ? evalsRef.current.get(fenKey(fens[plies.length - 1])) : undefined;
      // 一步只采样一次，分析更新不应因重新抽随机数而无故延长或缩短。
      const timingSamples = [Math.random(), Math.random(), Math.random()];
      const timingRandom = () => { let i = 0; return () => timingSamples[i++ % timingSamples.length]; };
      if (humanLike) {
        plan = planThink(chess, plies, rec, prevRec, PACE_MUL[pace], startFen === START_FEN, levelProfile(engineLevel), timingRandom());
        setThinking({ start: t0, plan });
      }
      // 引擎立即搜索；分析就绪时用同一随机样本调整预算，不改变实际选招机制。
      const needsAnalysis = !!plan && chess.moves().length > 1 && !hasPairedDepth(rec, 12, fen);
      let budget = plan ? plan.searchMs : 0;
      let hesitationExtra = 0;
      const tracker = plan ? new SearchHesitation(new Set(chess.moves({verbose:true}).map(m => m.from + m.to + (m.promotion ?? "")))) : null;
      let startedAt: number | null = null;
      let stopRequested = false;
      const scheduleStop = () => {
        if (startedAt === null || !handle || cancelled || searchDone || stopRequested) return;
        if (searchTimer !== undefined) clearTimeout(searchTimer);
        searchTimer = window.setTimeout(() => { stopRequested = true; handle?.stop(); }, Math.max(0, budget - (performance.now() - startedAt!)));
      };
      handle = player.search({
        fen: startFen,
        moves: plies.map((p) => p.uci),
        multipv: style === "balanced" ? 1 : 4,
        ...(plan ? { infinite: true, onStart: () => { startedAt = performance.now(); scheduleStop(); } } : { movetime: fixedMs }),
        options: { ...engineLevel.opts, Hash: s.hashMb },
      }, info => {
        if (!plan || !tracker || cancelled || searchDone || stopRequested || hesitationExtra ||
            !tracker.observe(info.depth, info.multipv, info.pv[0])) return;
        // 搜索首选反复变化时只追加一次有限预算；不改写 Stockfish 最终着法。
        hesitationExtra = Math.min(1200, budget * 0.25);
        budget += hesitationExtra;
        plan = { ...plan, searchMs: budget, ms: Math.max(plan.ms, budget), reason: `${plan.reason}；搜索首选多次变化`, tags: [...plan.tags, "搜索首选变化"] };
        setThinking({ start: t0, plan });
        scheduleStop();
      });
      if (needsAnalysis) void (async () => {
        for (let i = 0; i < 14 && !cancelled && !searchDone && !stopRequested; i++) {
          const latest = evalsRef.current.get(fenKey(fen));
          if (hasPairedDepth(latest, 12, fen)) {
            const refined = planThink(chess, plies, latest, prevRec, PACE_MUL[pace], startFen === START_FEN, levelProfile(engineLevel), timingRandom());
            if (!cancelled && !searchDone && !stopRequested) {
              const elapsedSearch = startedAt === null ? 0 : Math.max(0, performance.now() - startedAt);
              budget = smoothSearchBudget(budget, refined.searchMs + hesitationExtra, elapsedSearch);
              plan = { ...refined, searchMs: budget, ms: Math.max(refined.ms, budget), ...(hesitationExtra ? { reason: `${refined.reason}；搜索首选多次变化`, tags: [...refined.tags, "搜索首选变化"] } : {}) };
              setThinking({ start: t0, plan });
              scheduleStop();
            }
            break;
          }
          await sleep(100);
        }
      })();
      const res = await handle.promise;
      searchDone = true;
      if (searchTimer !== undefined) clearTimeout(searchTimer);
      if (cancelled) return;
      if (!res.best) {
        setThinking(null);
        setEngineErr("引擎未返回合法着法，可以重试");
        return;
      }
      // 搜索结束立即落子，不再额外等待“表演时间”；搜索预算和所选棋力参数不变。
      const selectedMove = styledMove(fen, res.best, res.infos, style);
      const p = selectedMove ? tryUci(fen, selectedMove) : null;
      if (!p) {
        setThinking(null);
        setEngineErr("引擎返回的着法与当前局面不符，可以重试");
        return;
      }
      if (humanColor === "ai" && aiStep.current) { aiStep.current = false; setAiPaused(true); }
      p.by = "engine";
      p.ms = performance.now() - t0;
      p.note = plan?.reason;
      setThinking(null);
      commitPly(p, false);
    })().catch((err) => { searchDone = true; if (searchTimer !== undefined) clearTimeout(searchTimer); if (!cancelled) { setThinking(null); setEngineErr(String(err)); } });
    return () => {
      cancelled = true;
      searchDone = true;
      if (searchTimer !== undefined) clearTimeout(searchTimer);
      handle?.stop();
      setThinking(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engineReady, over, editor, resumeRequired, recoverable, timer.clock.control, timer.clock.running, humanColor, aiPaused, chess, kick, settings.level, settings.aiWhiteLevel, settings.aiBlackLevel, settings.humanLike, settings.pace, settings.fixedMs, settings.hashMb, settings.engineStyle, settings.aiWhiteStyle, settings.aiBlackStyle, settings.aiWhiteHumanLike, settings.aiBlackHumanLike, settings.aiWhitePace, settings.aiBlackPace, settings.aiWhiteFixedMs, settings.aiBlackFixedMs]);

  useEffect(() => {
    if (!thinking) return;
    const id = window.setInterval(() => setNowT(performance.now()), 100);
    return () => clearInterval(id);
  }, [thinking]);

  // —— 分析数据入库 ——
  const ingest = useCallback((fen: string, info: InfoLine) => {
    const key = fenKey(fen);
    const sign = turnOf(fen) === "w" ? 1 : -1;
    const old = evalsRef.current.get(key);
    const rec: EvalRec = old
      ? { ...old, lines: [...old.lines], hist: [...old.hist] }
      : { fen, depth: 0, seldepth: 0, nodes: 0, nps: 0, time: 0, lines: [], hist: [] };
    if (info.pv.length === 0) return;
    const mateW = info.mate !== undefined ? sign * info.mate : undefined;
    const cp = info.mate !== undefined ? sign * (info.mate > 0 ? 1 : -1) * (10000 - Math.abs(info.mate) * 10) : sign * (info.cp ?? 0);
    const wdl = wdlForWhite(info.wdl, turnOf(fen));
    const line: Line = { multipv: info.multipv, cp, mate: mateW, pv: info.pv, wdl, depth: info.depth };
    const idx = rec.lines.findIndex((l) => l.multipv === info.multipv);
    if (idx >= 0) {
      if (rec.lines[idx].depth > info.depth) return;
      rec.lines[idx] = line;
    } else {
      rec.lines.push(line);
      rec.lines.sort((a, b) => a.multipv - b.multipv);
    }
    if (info.multipv === 1) {
      rec.depth = Math.max(rec.depth, info.depth);
      rec.seldepth = info.seldepth;
      rec.nodes = info.nodes;
      rec.nps = info.nps;
      rec.time = info.time;
      rec.hashfull = info.hashfull;
      const lastH = rec.hist[rec.hist.length - 1];
      if (!lastH || info.depth > lastH.d) rec.hist.push({ d: info.depth, best: info.pv[0], cp, mate: mateW });
      else if (info.depth === lastH.d) rec.hist[rec.hist.length - 1] = { d: info.depth, best: info.pv[0], cp, mate: mateW };
    }
    evalsRef.current.set(key, rec);
    scheduleTick();
  }, []);

  // —— 实时分析当前查看的局面 ——
  const mpv = ANALYSIS_LEVELS[settings.analysisLevel].multipv;
  useEffect(() => {
    if (!engineReady) { setRunning(false); return; }
    const fen = viewFen;
    const analyzer = getAnalyzerEngine();
    let stale = false;
    let handle: SearchHandle | undefined;
    setRunning(true);
    (async () => {
      const term = terminalRec(fen);
      if (term) {
        evalsRef.current.set(fenKey(fen), term);
        scheduleTick();
        setRunning(false);
        return;
      }
      const legal = new Chess(fen).moves().length;
      const cap = settings.depthCap;
      const existing = evalsRef.current.get(fenKey(fen));
      if (!legal || hasSearchDepth(existing, Math.min(mpv, legal), cap)) {
        setRunning(false);
        return;
      }
      handle = analyzer.search({ fen, multipv: mpv, depth: cap >= 99 ? undefined : cap, options: { Hash: settings.hashMb } }, i => { if (!stale) ingest(fen, i); });
      const result = await handle.promise;
      if (!stale) {
        setRunning(false);
        if (!result.best && !result.infos.length) setEngineErr("实时分析未返回结果，请重新加载引擎");
      }
    })().catch(err => { if (!stale) { setRunning(false); setEngineErr(String(err)); } });
    return () => { stale = true; handle?.stop(); };

  }, [engineReady, viewFen, viewIdx, fens, settings.depthCap, settings.analysisLevel, settings.hashMb, mpv, ingest]);

  // Cache is keyed by the full move history and engine settings, never just FEN.
  const reviews: (PlyReview | null)[] = useMemo(() => {
    const path: string[] = [];
    return plies.map(p => { path.push(p.uci); return reviewResults.current.get(reviewKey(startFen, path, settings.reviewDepth, settings.hashMb)) ?? null; });
  }, [startFen, plies, settings.reviewDepth, settings.hashMb, tick]);

  // Analyse only the currently viewed move, after a short navigation debounce.
  // Cancel immediately on position changes; incomplete, mate, or contradictory
  // searches stay unrated rather than inventing a label.
  useEffect(() => {
    if (!engineReady || settings.analysisLevel === 0 || viewIdx < 1 || viewIdx > plies.length) return;
    const i = viewIdx - 1, move = plies[i];
    const prefix = plies.slice(0, i).map(p => p.uci);
    const depth = settings.reviewDepth, hashMb = settings.hashMb;
    const key = reviewKey(startFen, [...prefix, move.uci], depth, hashMb);
    if (reviewResults.current.has(key)) return;
    let disposed = false;
    const timer = window.setTimeout(() => {
      if (disposed) return;
      reviewActive.current = true;
      const token = ++reviewToken.current;
      const analyzer = getReviewEngine();
      setReviewing({done: 0, total: 1, depth: 0, target: depth, nps: 0});
      const search = async (restricted: boolean) => {
        let lastUpdate = 0;
        const h = analyzer.search({fen:startFen, moves:prefix, multipv:1, depth,
          ...(restricted ? {searchmoves:[move.uci]} : {}),
          options:{Hash:hashMb, UCI_LimitStrength:false, "Skill Level":20}}, inf => {
          if (reviewToken.current === token && inf.multipv === 1 && performance.now() - lastUpdate >= 250) {
            lastUpdate = performance.now();
            setReviewing(prev => prev ? {...prev, depth:inf.depth, nps:inf.nps} : prev);
          }
        });
        reviewHandle.current = h;
        const deadline = window.setTimeout(() => h.stop(), 15000);
        try { return await h.promise; } finally { window.clearTimeout(deadline); }
      };
      (async () => {
        try {
          const best = await search(false);
          if (disposed || reviewToken.current !== token) return;
          const actual = await search(true);
          if (disposed || reviewToken.current !== token) return;
          const result = actual.best === move.uci ? classifyRootPair(best.infos.find(x => x.multipv === 1), actual.infos.find(x => x.multipv === 1), best.best, move.uci, fens[i], depth) : null;
          if (result) reviewResults.current.set(key, result);
          scheduleTick();
        } catch (err) {
          // A failed review must not stop the separate live analyzer or invent a grade.
          if (!disposed && reviewToken.current === token) setEngineErr(`着法评价失败：${String(err)}`);
        }
        finally {
          if (reviewToken.current === token) { reviewActive.current = false; reviewHandle.current = null; setReviewing(null); }
        }
      })();
    }, 350);
    return () => { disposed = true; window.clearTimeout(timer); cancelReview(); };
  }, [engineReady, settings.analysisLevel, settings.reviewDepth, settings.hashMb, startFen, plies, fens, viewIdx, cancelReview]);

  const points = useMemo(
    () =>
      fens.map((f) => {
        const r = recOf(f);
        return r && r.lines[0] ? winPct(r.lines[0].cp) : null;
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fens, tick]
  );

  // —— 操作 ——
  const resetCommon = () => {
    timer.select("off");
    cancelReview();
    setSelected(null);
    setPromo(null);
    setHint(null);
    setView(null);
    setResumeRequired(false);
    setForced(null);
    setRedo([]);
    setThinking(null);
  };

  const newGame = (fen = START_FEN, side: Settings["side"] = settings.side) => {
    setRecoverable(null);
    resetCommon();
    evalsRef.current.clear();
    reviewResults.current.clear();
    setStartFen(fen);
    setPlies([]);
    setHumanColor(side === "r" ? (Math.random() < 0.5 ? "w" : "b") : side);
    aiStep.current = false;
    setAiPaused(false);
    setKick((k) => k + 1);
    setTab("analysis");
  };

  const undoCount = useMemo(() => {
    if (plies.length === 0) return 0;
    if (humanColor === "ai") return 1;
    for (let n = 1; n <= plies.length; n++) {
      const t = turnOf(fens[plies.length - n]);
      if (humanColor === "both" || t === humanColor) return n;
    }
    return 0;
  }, [plies, fens, humanColor]);

  const undo = () => {
    if (!undoCount) return;
    timer.pause();
    if (humanColor === "ai") setAiPaused(true);
    cancelReview();
    const removed = plies.slice(plies.length - undoCount);
    setPlies(plies.slice(0, plies.length - undoCount));
    setRedo((r) => [...removed, ...r]);
    setForced(null);
    setView(null);
    setSelected(null);
    setPromo(null);
    setHint(null);
    setKick((k) => k + 1);
  };

  const redoMove = () => {
    if (!redo.length) return;
    timer.pause();
    if (humanColor === "ai") setAiPaused(true);
    if (reviewActive.current) cancelReview();
    const take: Ply[] = [];
    let len = plies.length;
    for (const p of redo) {
      take.push(p);
      len++;
      const fen = p.fenAfter;
      if (humanColor === "both" || humanColor === "ai" || turnOf(fen) === humanColor) break;
    }
    setPlies([...plies, ...take]);
    setRedo(redo.slice(take.length));
    setView(null);
    setSelected(null);
    setHint(null);
  };

  const flip = () => set({ userOnTop: !settings.userOnTop });

  const resign = () => {
    if (over) return;
    timer.pause();
    const loser: Color = humanColor === "both" || humanColor === "ai" ? turn : humanColor;
    setForced({ text: `${COLOR_ZH[loser]}认输，${COLOR_ZH[opp(loser)]}获胜`, winner: opp(loser) });
    cancelThinkingOnly();
  };
  const cancelThinkingOnly = () => setThinking(null);

  const offerDraw = () => {
    if (over || humanColor === "both" || humanColor === "ai") return;
    const rec = recOf(liveFen);
    const eng = opp(humanColor);
    if (!rec || !rec.lines[0] || rec.depth < 10) {
      showToast("引擎还在评估局面，请稍后再提和");
      return;
    }
    const engCp = (eng === "w" ? 1 : -1) * rec.lines[0].cp;
    const thr = 20 + (1 - levelProfile(LEVELS[settings.level])) * 200;
    if (engCp <= thr && plies.length >= 16) {
      timer.pause();
      setForced({ text: "引擎接受了和棋提议 — 和棋", winner: "draw" });
      showToast("引擎接受和棋");
    } else if (plies.length < 16) showToast("引擎认为对局才刚开始，拒绝和棋");
    else showToast("引擎认为自己更优，拒绝和棋");
  };

  const showHint = () => {
    if (!canPlay) return;
    setHint(fenKey(liveFen));
    if (!viewRec) showToast("引擎正在分析，请稍候…");
  };

  const goto = (i: number) => {
    if (i < plies.length) timer.pause();
    if (humanColor === "ai" && i < plies.length) { aiStep.current = false; setAiPaused(true); }
    setView(i >= plies.length ? null : Math.max(0, i));
    setSelected(null);
    setPromo(null);
    setHint(null);
  };

  const swapSides = () => {
    if (humanColor === "both" || humanColor === "ai") {
      showToast("当前为双方都由你操作的模式");
      return;
    }
    setHumanColor(opp(humanColor));
    set({ side: opp(humanColor) });
    setSelected(null);
    setKick((k) => k + 1);
  };

  // Changing the controller never replaces the position or move history.
  const applyCurrentSettings = (patch: Partial<Settings>) => {
    if (patch.side !== undefined && patch.side !== sRef.current.side) {
      const next = patch.side === "r" ? (Math.random() < 0.5 ? "w" : "b") : patch.side;
      setHumanColor(next);
      aiStep.current = false;
      setAiPaused(next === "ai");
      setSelected(null);
      setPromo(null);
    }
    set(patch);
  };
  const applyEditor = (fen: string, patch: Partial<Settings>) => {
    if (plies.length && !confirm("应用新局面会清除当前棋谱，确定继续？")) return;
    setEditor(false);
    set(patch);
    newGame(fen, patch.side ?? settings.side);
  };

  // 键盘
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (editor || t.closest("[data-variation-preview], .variation-section, .coach-card") || t.tagName === "INPUT" || t.tagName === "SELECT" || t.tagName === "TEXTAREA") return;
      if (e.key === "ArrowLeft") goto(Math.max(0, viewIdx - 1));
      else if (e.key === "ArrowRight") goto(Math.min(plies.length, viewIdx + 1));
      else if (e.key === "Home") goto(0);
      else if (e.key === "End") goto(plies.length);
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  });

  // —— 箭头 ——
  const arrows: Arrow[] = useMemo(() => {
    const out: Arrow[] = [];
    if (!viewRec || viewRec.terminal || (viewRec.lines[0]?.depth ?? 0) < 8) return out;
    const focusedHere = focusLine?.fen === viewFen;
    const showAnalysis = (settings.arrows || focusedHere) && settings.analysisLevel >= 1 && (!live || humanTurn || over || focusedHere);
    const showHint = hint !== null && hint === fenKey(viewFen) && live;
    if (!showAnalysis && !showHint) return out;
    const focusedUci = focusLine?.fen === viewFen ? focusLine.uci : null;
    const n = showAnalysis ? (settings.analysisLevel === 1 ? 1 : settings.arrowCount) : 1;
    const colors = ["#22c55e", "#3b82f6", "#f59e0b"];
    // 只画同一搜索深度的候选，避免 MultiPV 不同深度交替到达时出现重复和错位。
    const depth = viewRec.lines[0]?.depth;
    const ucis = focusedUci ? [focusedUci] : viewRec.lines.filter((l, i) => i === 0 || l.depth === depth).slice(0, n).map(l => l.pv[0]).filter(Boolean);
    const legal = new Set(new Chess(viewFen).moves({verbose:true}).map(m => m.from + m.to + (m.promotion ?? "")));
    const seen = new Set<string>();
    ucis.forEach((u, i) => {
      const squares = u.slice(0, 4);
      if (squares.length !== 4 || !legal.has(u) || seen.has(squares)) return;
      seen.add(squares);
      out.push({ from: u.slice(0, 2), to: u.slice(2, 4), color: colors[i], opacity: i === 0 ? 0.48 : 0.3, width: i === 0 ? 0.16 : 0.125 });
    });
    return out;
  }, [viewRec, settings.arrows, settings.arrowCount, settings.analysisLevel, live, humanTurn, over, hint, viewFen, focusLine]);

  const mat = useMemo(() => materialInfo(pieces), [pieces]);
  const opening = useMemo(
    () => (startFen === START_FEN ? openingName(plies.slice(0, 24).map((p) => p.san)) : null),
    [startFen, plies]
  );
  const openingView = useMemo(
    () => (startFen === START_FEN ? openingName(plies.slice(0, viewIdx).map((p) => p.san)) : null),
    [startFen, plies, viewIdx]
  );

  // —— 渲染辅助 ——
  const evalLabel = viewRec?.lines[0]
    ? viewRec.lines[0].mate !== undefined
      ? viewRec.lines[0].mate === 0
        ? "#"
        : (viewRec.lines[0].mate > 0 ? "#" : "-#") + Math.abs(viewRec.lines[0].mate)
      : scoreStr(viewRec.lines[0])
    : "";

  const elapsed = thinking ? Math.max(0, (nowT || performance.now()) - thinking.start) : 0;

  const PlayerBar = ({ color }: { color: Color }) => {
    const isHuman = humanColor === "both" || humanColor === color;
    const lost = plies.slice(0, viewIdx).filter(p => p.color === color && p.captured).map(p => p.captured!); // 自定义起始局面不应显示虚构的吃子
    const diff = color === "w" ? mat.wVal - mat.bVal : mat.bVal - mat.wVal;
    const engineThinking = !isHuman && thinking && !over && color === turn;
    const lv = LEVELS[humanColor === "ai" ? (color === "w" ? settings.aiWhiteLevel : settings.aiBlackLevel) : settings.level];
    return (
      <div className="playerbar flex items-center justify-between gap-2 px-1" data-active={turn === color && !over ? "true" : "false"}>
        <div className="flex min-w-0 items-center gap-2">
          <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-lg ${color === "w" ? "bg-zinc-100 text-zinc-800" : "bg-zinc-800 text-zinc-100 ring-1 ring-white/20"}`}>
            <Icon name={isHuman ? "user" : "engine"} />
          </div>
          <div className="min-w-0">
            <div className="player-name flex items-center gap-1.5 text-sm font-semibold text-zinc-100">
              {humanColor === "both" ? COLOR_ZH[color] : isHuman ? "你" : "Stockfish 19 Lite"}
              {humanColor !== "both" && <span className="text-xs font-normal text-zinc-500">{COLOR_ZH[color]}</span>}
              {!isHuman && (
                <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300">
                  {lv.name} {lv.elo}
                </span>
              )}
              {engineThinking && <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-amber-400" />}
            </div>
            <div className="captured-pieces flex items-center">
              {lost.map((t, i) => (
                <PieceImg key={i} piece={{ type: t, color: opp(color) }} className="-mr-1.5 h-5 w-5" />
              ))}
              {diff > 0 && <span className="ml-2.5 text-xs text-zinc-400">+{diff}</span>}
            </div>
          </div>
        </div>
        <span className="chess-clock-time" data-off={timer.clock.control === "off" ? "true" : "false"} aria-hidden={timer.clock.control === "off" ? true : undefined} aria-label={timer.clock.control === "off" ? undefined : `${COLOR_ZH[color]}剩余时间`}>{timer.clock.control === "off" ? "0:00" : clockText(timer.clock[color])}</span>
        <span className="turn-indicator" data-active={turn === color && !over ? "true" : "false"}>{turn === color && !over ? "走棋方" : ""}</span>
      </div>
    );
  };

  // 状态栏
  let statusNode: React.ReactNode;
  if (engineErr) {
    statusNode = (
      <span className="text-red-300">
        引擎或分析异常（{engineErr === "timeout" ? "超时" : engineErr}）。已得到的分析结果仍可查看。<button className="file-action ml-2" type="button" onClick={() => { cancelReview(); setEngineReady(false); setEngineErr(null); resetEngines(); setEngineGeneration(n => n + 1); }}>重新加载引擎</button>{!humanTurn && !over && engineReady && (engineErr.startsWith("引擎未返回") || engineErr.startsWith("引擎返回的着法")) && <button className="file-action ml-2" type="button" onClick={() => { setEngineErr(null); setKick(k => k + 1); }}>重试引擎走棋</button>}
      </span>
    );
  } else if (!engineReady) {
    statusNode = <span className="text-amber-300">正在载入 Stockfish 19 Lite 引擎（NNUE，约 2MB）…</span>;
  } else if (recoverable || resumeRequired) {
    statusNode = <span className="text-amber-300">{recoverable ? "发现本机保存的对局，请选择恢复或开始新局。" : "对局已恢复并暂停，继续后才会走棋。"}</span>;
  } else if (over) {
    statusNode = <span className="font-semibold text-amber-300">{timer.clock.expired ? `${COLOR_ZH[timer.clock.expired]}时间用尽；请按规则确认结果。` : result?.text}</span>;
  } else if (timer.clock.control !== "off" && !timer.clock.running) {
    statusNode = <span className="text-amber-300">棋钟已暂停；继续计时后走棋。</span>;
  } else if (!live) {
    statusNode = (
      <span className="text-sky-300">
        正在查看第 {viewIdx} 手后的局面 —{" "}
        <button className="underline" onClick={() => goto(plies.length)}>
          回到当前
        </button>
      </span>
    );
  } else if (humanColor === "ai" && aiPaused) {
    statusNode = <span className="text-amber-300">AI 对战已暂停 · {COLOR_ZH[turn]}待走</span>;
  } else if (humanTurn) {
    statusNode = (
      <span className="text-emerald-300">
        {humanColor === "both" ? `轮到${COLOR_ZH[turn]}走棋` : "轮到你走棋"}
        {chess.isCheck() && <b className="ml-2 text-red-400">将军！</b>}
      </span>
    );
  } else {
    statusNode = (
      <span className="text-amber-200">
        引擎思考中 <span className="font-mono">{(elapsed / 1000).toFixed(1)}s</span>
        {thinking?.plan && <span className="ml-2 text-zinc-400">— {thinking.plan.reason}</span>}
      </span>
    );
  }

  const analysisLast = lastPly
    ? { san: lastPly.san, color: lastPly.color, uci: lastPly.uci, fenBefore: fens[viewIdx - 1], rev: reviews[viewIdx - 1] ?? null, author: lastPly.by }
    : null;

  const words = evalWords(viewRec?.lines[0]);
  const copyText = async (text: string, label: string) => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error("clipboard unavailable");
      await navigator.clipboard.writeText(text);
      showToast(`已复制${label}`);
    } catch { showToast(`复制失败，请检查浏览器权限或使用安全连接`); }
  };
  const makePgn = () => {
    const c = replay(startFen, plies);
    c.setHeader("Event", "Chess workspace");
    c.setHeader("White", humanColor === "ai" ? `Stockfish 19 Lite (${LEVELS[settings.aiWhiteLevel].elo})` : humanColor === "both" ? "Human" : humanColor === "w" ? "Human" : "Stockfish 19 lite");
    c.setHeader("Black", humanColor === "ai" ? `Stockfish 19 Lite (${LEVELS[settings.aiBlackLevel].elo})` : humanColor === "both" ? "Human" : humanColor === "b" ? "Human" : "Stockfish 19 lite");
    if (result) c.setHeader("Result", result.winner === "draw" ? "1/2-1/2" : result.winner === "w" ? "1-0" : "0-1");
    return c.pgn();
  };
  const importPgnText = (input: string) => {
    if (!input?.trim()) return;
    if (input.length > 1_000_000) { showToast("棋谱过大，请选择小于 1 MB 的文件"); return; }
    try {
      const parsed = new Chess(); parsed.loadPgn(input.trim());
      const moves = parsed.history({ verbose: true });
      const fen = moves[0]?.before ?? parsed.fen();
      const records: Ply[] = moves.map(m => ({ san: m.san, uci: m.from + m.to + (m.promotion ?? ""), from: m.from, to: m.to, promotion: m.promotion, fenAfter: m.after, color: m.color, piece: m.piece, captured: m.captured, by: "imported" }));
      if (plies.length && !confirm("导入棋谱会替换当前对局，确定继续？")) return;
      resetCommon(); setStartFen(fen); setPlies(records); setHumanColor("both"); setKick(k => k + 1); setTab("moves");
      showToast(`已导入 ${records.length} 手；双方手动操作`);
    } catch { showToast("棋谱无效，请检查 PGN 内容"); }
  };
  const importPgn = () => {
    const input = window.prompt("粘贴 PGN 棋谱（仅导入主变例）：");
    if (input) importPgnText(input);
  };
  const downloadPgn = () => {
    const url = URL.createObjectURL(new Blob([makePgn()], { type: "application/x-chess-pgn;charset=utf-8" }));
    const a = document.createElement("a"); a.href = url; a.download = "chess-game.pgn"; a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="chess-app min-h-screen text-zinc-100" data-theme={theme}>
      <header className="chess-header">
        <div className="chess-header-inner">
          <a href="/" className="home-link" aria-label="返回站点导航"><Icon name="home" /><span>站点导航</span></a>
          <div className="brand-mark" aria-hidden="true"><svg viewBox="0 0 32 32" fill="none"><rect x="5" y="5" width="22" height="22" rx="6"/><path d="M9 22h14M11 19h10l-2-4 2-5-5 3-4-3 1 5-2 4Z"/><circle cx="16" cy="16" r="1.3"/></svg></div>
          <div className="brand-text"><h1>棋弈大师 <span>CHESS STUDIO</span></h1><p>你的国际象棋工作台</p></div>
          <div className="header-actions">
            <div className="theme-switch" role="group" aria-label="主题模式">
              <button type="button" aria-label="浅色模式" title="浅色模式" aria-pressed={theme === "light"} onClick={() => setTheme("light")}><Icon name="sun" /></button>
              <button type="button" aria-label="深色模式" title="深色模式" aria-pressed={theme === "dark"} onClick={() => setTheme("dark")}><Icon name="moon" /></button>
            </div>
          <div className="engine-badge"><span className={engineReady && !engineErr ? "engine-dot ready" : "engine-dot"}/>{engineErr ? "引擎异常" : engineReady ? "引擎已就绪" : "引擎载入中"}</div>
          </div>
        </div>
      </header>
      <div className="offline-status" role="status"><span>{!offline.online ? "当前离线 · " : ""}{offline.status === "ready" ? "离线资源已备好" : offline.status === "preparing" ? `正在准备离线资源${offline.total ? ` ${offline.done}/${offline.total}` : ""}` : offline.status === "unsupported" ? "当前环境不支持离线缓存" : `离线资源未完整缓存 ${offline.done}/${offline.total}`}</span>{offline.status === "incomplete" && <button type="button" onClick={offline.prepare}>联网后重试</button>}<small>首次使用需联网完成缓存；清除站点数据后需重新准备。</small></div>
      <main className="chess-layout mx-auto grid max-w-[1280px] gap-5 p-3 sm:p-4 lg:grid-cols-[minmax(0,680px)_minmax(0,1fr)]">
        {/* 左：棋盘 */}
        <section className="board-workspace min-w-0">
          <div className="workspace-heading"><div><small>PLAY &amp; EXPLORE</small><h2>对局工作区</h2></div><span><Icon name="engine" /> 本地运行</span></div>
          {!live && <div className="history-banner" role="status"><span><strong>历史局面</strong> · {viewIdx === 0 ? "初始局面" : `第 ${viewIdx} 手后 · ${plies[viewIdx - 1]?.san ?? ""}`} · 此时不能走棋</span><button type="button" onClick={() => goto(plies.length)}>返回最新局面</button></div>}
          <div className="game-status mb-2 min-h-[2.25rem] rounded-xl bg-white/5 px-3 py-2 text-sm ring-1 ring-white/10">{statusNode}</div>
          {recoverable && <div className="session-actions" role="group" aria-label="恢复本机对局"><span>本机保存了 {recoverable.plies.length} 手；恢复前不会自动走棋。</span><button className="file-action" onClick={() => { cancelReview(); evalsRef.current = new Map(recoverable.analysis.evaluations.map(r => [fenKey(r.fen), r])); reviewResults.current = new Map(recoverable.analysis.reviews); scheduleTick(); setStartFen(recoverable.startFen); setPlies(recoverable.plies); setRedo(recoverable.redo); setHumanColor(recoverable.humanColor); setForced(recoverable.forced); setView(recoverable.view); setAiPaused(true); setResumeRequired(true); setRecoverable(null); }}>恢复对局</button><button className="file-action" onClick={() => { setRecoverable(null); newGame(); }}>开始新局</button></div>}
          {resumeRequired && !recoverable && <div className="session-actions"><span>对局已暂停；恢复后 AI 对战仍需手动继续。</span><button className="file-action" onClick={() => setResumeRequired(false)}>继续对局</button></div>}

          <div className="clock-controls" aria-label="练习棋钟">
            <label>棋钟 <select className="setting-select" aria-label="棋钟赛制" value={timer.clock.control} onChange={e => {
              if (timer.clock.running && !confirm("切换赛制会重置棋钟，确定继续？")) return;
              if (e.target.value === "custom") timer.configureCustom(customClockMinutes, customClockIncrement);
              else timer.select(e.target.value);
            }}>{CLOCKS.map(c=><option key={c.id} value={c.id}>{c.label}</option>)}</select></label>
            {timer.clock.control === "custom" && <div className="clock-custom" role="group" aria-label="自定义棋钟">
              <label>基础分钟 <input aria-label="自定义基础分钟" type="number" min="1" max="180" step="1" value={customClockMinutes} onChange={e => setCustomClockMinutes(Math.max(1, Math.min(180, Number(e.target.value) || 1)))} /></label>
              <label>每步加秒 <input aria-label="自定义每步加秒" type="number" min="0" max="60" step="1" value={customClockIncrement} onChange={e => setCustomClockIncrement(Math.max(0, Math.min(60, Number(e.target.value) || 0)))} /></label>
              <button type="button" className="file-action" onClick={() => { if (timer.clock.running && !confirm("应用自定义赛制会重置双方剩余时间，确定继续？")) return; timer.configureCustom(customClockMinutes, customClockIncrement); }}>应用并重置</button>
            </div>}
            {timer.clock.control !== "off" && <><button type="button" className="file-action" disabled={!!timer.clock.expired || over || !live || !!recoverable || resumeRequired || (humanColor === "ai" && aiPaused)} onClick={() => timer.clock.running ? timer.pause() : timer.start(turn)}>{timer.clock.running ? "暂停计时" : "开始计时"}</button><small>行棋后自动切换计时方 · 刷新或新局重置；超时不自动判定胜负</small></>}
          </div>
          <PlayerBar color={opp(bottom)} />
          <div className="flex items-stretch gap-2">
            {settings.analysisLevel >= 1 && (
              <EvalBar cp={viewRec?.lines[0]?.cp} mate={viewRec?.lines[0]?.mate} bottom={bottom} label={evalLabel} />
            )}
            <div className="min-w-0 flex-1">
              <Board
                pieces={pieces}
                orientation={bottom}
                lastMove={lastPly}
                animate={settings.moveAnimation && live && !!lastPly && lastPly.by === "engine"}
                animKey={viewIdx}
                checkSq={checkSq}
                selected={canPlay ? selected : null}
                targets={settings.legal ? targets : []}
                arrows={arrows}
                canDrag={(sq) => canPlay && pieces[sqToIdx(sq)]?.color === turn}
                onPickup={(sq) => setSelected(sq)}
                onSquareClick={onSquareClick}
                onDrop={(f, t) => {
                  if (targets.some((x) => x.sq === t)) attemptMove(f, t);
                  else setSelected(null);
                }}
                showCoords={settings.coords}
              >
                {promo && (
                  <div
                    className="absolute inset-0 z-30 flex items-center justify-center bg-black/55"
                    onPointerDown={(e) => e.stopPropagation()}
                  >
                    <div className="promotion-card sf-pop rounded-2xl bg-zinc-900 p-4 shadow-2xl ring-1 ring-white/20">
                      <div className="mb-2 text-center text-sm text-zinc-300">选择升变棋子</div>
                      <div className="promotion-choices">
                        {(["q", "r", "b", "n"] as const).map((t) => (
                          <button
                            key={t}
                            className="promotion-choice rounded-xl bg-white/10 p-1 transition hover:bg-emerald-500/40"
                            onClick={() => doHumanMove(promo.from, promo.to, t)}
                          >
                            <PieceImg piece={{ type: t, color: turn }} className="h-full w-full" />
                          </button>
                        ))}
                      </div>
                      <button className="mt-2 w-full text-xs text-zinc-400 hover:text-white" onClick={() => setPromo(null)}>
                        取消
                      </button>
                    </div>
                  </div>
                )}
                {over && live && result && (
                  <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/45" onPointerDown={(e) => e.stopPropagation()}>
                    <div className="game-result sf-pop mx-4 rounded-2xl bg-zinc-900/95 p-5 text-center shadow-2xl ring-1 ring-white/20">
                      <div className="text-3xl">
                        <Icon name={result.winner === "draw" ? "draw" : "flag"} className="result-icon" />
                      </div>
                      <div className="mt-1 text-lg font-bold text-white">{result.text}</div>
                      <div className="mt-3 flex flex-wrap justify-center gap-2">
                        <button className="btn !bg-emerald-500 !text-white" onClick={() => newGame()}>
                          再来一局
                        </button>
                        <button
                          className="btn !bg-indigo-500/80 !text-white"
                          onClick={() => {
                            setTab("moves");
                          }}
                        >
                          <Icon name="review" />复盘分析
                        </button>
                        {undoCount > 0 && (
                          <button className="btn" onClick={undo}>
                            悔棋
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </Board>
            </div>
          </div>
          <PlayerBar color={bottom} />

          {/* 控制按钮 */}
          <div className="action-grid">
            <button className="btn" onClick={() => { if (!plies.length || confirm("开始新局会清除当前棋谱，确定继续？")) newGame(); }}><Icon name="plus" />新局</button>
            <button className="btn" onClick={undo} disabled={!undoCount}><Icon name="undo" />悔棋</button>
            <button className="btn" onClick={redoMove} disabled={!redo.length}><Icon name="redo" />重做</button>
            <button className="btn" onClick={flip}><Icon name="flip" />翻转</button>
            {humanColor === "ai" ? <>
              <button className="btn" onClick={() => { aiStep.current = false; setAiPaused(p => !p); }} disabled={over}>{aiPaused ? "继续对战" : "暂停对战"}</button>
              <button className="btn" disabled={over || !engineReady || !aiPaused} onClick={() => { aiStep.current = true; setAiPaused(false); }}>走一步</button>
            </> : <>
              <button className="btn" onClick={showHint} disabled={!canPlay}><Icon name="hint" />提示</button>
              <button className="btn" onClick={offerDraw} disabled={over || humanColor === "both"}><Icon name="draw" />求和</button>
              <button className="btn" onClick={resign} disabled={over}><Icon name="flag" />认输</button>
            </>}
            <button className="btn" onClick={() => setEditor(true)}><Icon name="edit" />编辑</button>
          </div>



          <div className="file-actions">
            <button
              className="file-action"
              onClick={() => {
                void copyText(viewFen, "当前局面 FEN");
              }}
            >
              <Icon name="copy" />复制 FEN
            </button>
            <button
              className="file-action"
              onClick={() => {
                void copyText(makePgn(), "PGN");
              }}
            >
              <Icon name="copy" />复制 PGN
            </button>
            <button
              className="file-action"
              onClick={() => {
                const f = window.prompt("粘贴 FEN 以从该局面开始：");
                if (f && f.trim()) {
                  try {
                    const problem = validateFenStrict(f.trim());
                    if (problem) { showToast(problem); return; }
                    if (plies.length && !confirm("输入局面会清除当前棋谱，确定继续？")) return;
                    newGame(new Chess(f.trim()).fen());
                  } catch {
                    showToast("FEN 无效");
                  }
                }
              }}
            >
              <Icon name="edit" />输入 FEN
            </button>
            <button className="file-action" onClick={importPgn}><Icon name="upload" />粘贴 PGN</button>
            <label className="file-action file-upload"><Icon name="file" />打开 PGN 文件<input type="file" accept=".pgn,text/plain,application/x-chess-pgn" aria-label="选择 PGN 文件" onChange={(e) => {
              const input = e.currentTarget; const file = input.files?.[0]; input.value = "";
              if (!file) return;
              if (file.size > 1_000_000) { showToast("棋谱过大，请选择小于 1 MB 的文件"); return; }
              file.text().then(importPgnText).catch(() => showToast("棋谱文件读取失败"));
            }} /></label>
            <button className="file-action" onClick={downloadPgn}><Icon name="download" />下载 PGN</button>
            {openingView && <span className="opening-chip">{openingView}</span>}
            {settings.analysisLevel >= 1 && viewRec?.lines[0] && (
              <span className="ml-auto rounded bg-white/5 px-2 py-1">
                {scoreStr(viewRec.lines[0])} · {words.text}
              </span>
            )}
          </div>
          {lastPly && settings.analysisLevel > 0 && <div className="move-grade" role="status" aria-live="polite">
            <span>{lastPly.color === "w" ? "白方" : "黑方"} <b>{lastPly.san}</b></span>
            {reviews[viewIdx - 1] ? <><strong className={CLS_META[reviews[viewIdx - 1]!.cls].color}>{CLS_META[reviews[viewIdx - 1]!.cls].sym} {CLS_META[reviews[viewIdx - 1]!.cls].zh}</strong>{reviews[viewIdx - 1]!.bestSan && reviews[viewIdx - 1]!.cls !== "best" && <span>引擎首选 {reviews[viewIdx - 1]!.bestSan}</span>}</> : <span>{reviewing ? "正在评价…" : engineReady ? "暂未评级" : "等待引擎"}</span>}
            <small>引擎估计</small>
          </div>}
        </section>

        {/* 右：面板 */}
        <section className="inspector min-w-0 self-start rounded-2xl bg-zinc-900/70 ring-1 ring-white/10 backdrop-blur">
          <div className="grid grid-cols-3 gap-1 border-b border-white/10 bg-zinc-900/95 p-1.5 backdrop-blur">
            {(
              [
                ["analysis", "局面分析", "chart"],
                ["moves", "棋谱复盘", "list"],
                ["settings", "偏好设置", "settings"],
              ] as const
            ).map(([k, l, icon]) => (
              <button
                key={k}
                type="button" aria-pressed={tab === k}
                onClick={() => setTab(k)}
                className={`rounded-lg px-2 py-2 text-sm transition ${tab === k ? "bg-emerald-500 font-semibold text-white" : "text-zinc-300 hover:bg-white/10"}`}
              >
                <Icon name={icon} />{l}
              </button>
            ))}
          </div>
          {tab === "analysis" && (
            <AnalysisPanel
              level={settings.analysisLevel}
              rec={viewRec}
              fen={viewFen}
              depthCap={settings.depthCap}
              running={running || !!reviewing}
              reviewing={!!reviewing}
              last={analysisLast}
              opening={openingView}
              mat={mat}
              gameOver={over && live}
              onPrevious={() => goto(viewIdx - 1)}
              onLatest={() => goto(plies.length)}
              isLatest={live}
              orientation={bottom}
              theme={theme}
              previewMs={settings.previewMs}
              animate={settings.moveAnimation}
              focused={focusLine?.fen === viewFen ? (viewRec?.lines.find(line => line.pv[0] === focusLine.uci)?.multipv ?? null) : null}
              locked={focusLine?.fen === viewFen}
              lockedSan={focusLine?.fen === viewFen ? sanOf(viewFen, focusLine.uci) : null}
              onClearFocus={() => setFocusLine(null)}
              onFocusLine={multipv => {
                const uci = viewRec?.lines.find(line => line.multipv === multipv)?.pv[0];
                if (uci) setFocusLine(current => current?.fen === viewFen && current.uci === uci ? null : { fen: viewFen, uci });
              }}
            />
          )}
          {tab === "moves" && (
            <MovesPanel
              startFen={startFen}
              plies={plies}
              view={viewIdx}
              reviews={reviews}
              points={points}
              onSelect={goto}
              onInspect={i => { goto(i); setTab("analysis"); }}
              onAnalyze={() => setTab("analysis")}
              opening={opening}
              showMarks={true}
            />
          )}
          {tab === "settings" && <SettingsPanel s={settings} set={applyCurrentSettings} onNewGame={() => { if (!plies.length || confirm("开始新局会清除当前棋谱，确定继续？")) newGame(); }} onSwapSides={swapSides} />}
        </section>
      </main>

      <footer className="mx-auto max-w-[1280px] px-4 pb-6 pt-2 text-center text-[11px] text-zinc-600">
        Stockfish 19 lite · chess.js · 计算在浏览器本地进行 · <a href="/chess/licenses.html" className="underline">开源许可与源码</a>
      </footer>

      {toast && (
        <div className="sf-pop fixed bottom-5 left-1/2 z-[60] -translate-x-1/2 rounded-full bg-zinc-800 px-4 py-2 text-sm text-white shadow-xl ring-1 ring-white/20">
          {toast}
        </div>
      )}

      {editor && (
        <EditorModal
          initialFen={viewFen}
          settings={settings}
          onApply={applyEditor}
          onApplySettings={patch => { applyCurrentSettings(patch); showToast("参数已应用到当前对局，棋谱保持不变"); }}
          onClose={() => setEditor(false)}
        />
      )}
    </div>
  );
}
