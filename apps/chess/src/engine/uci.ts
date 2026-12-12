import { createStockfishWorker } from "./sfWorker";

export interface InfoLine {
  depth: number;
  seldepth: number;
  multipv: number;
  cp?: number; // 走棋方视角
  mate?: number; // 走棋方视角
  wdl?: [number, number, number]; // 走棋方视角
  nodes: number;
  nps: number;
  time: number;
  hashfull?: number;
  pv: string[];
}

export function parseInfo(line: string): InfoLine | null {
  if (!line.startsWith("info ")) return null;
  const t = line.split(/\s+/);
  if (!t.includes("score") || !t.includes("pv")) return null;
  if (t.includes("lowerbound") || t.includes("upperbound")) return null;
  const info: InfoLine = { depth: 0, seldepth: 0, multipv: 1, nodes: 0, nps: 0, time: 0, pv: [] };
  for (let i = 1; i < t.length; i++) {
    switch (t[i]) {
      case "depth": info.depth = +t[++i]; break;
      case "seldepth": info.seldepth = +t[++i]; break;
      case "multipv": info.multipv = +t[++i]; break;
      case "score": {
        const k = t[++i];
        const v = +t[++i];
        if (k === "cp") info.cp = v;
        else if (k === "mate") info.mate = v;
        break;
      }
      case "wdl": info.wdl = [+t[++i], +t[++i], +t[++i]]; break;
      case "nodes": info.nodes = +t[++i]; break;
      case "nps": info.nps = +t[++i]; break;
      case "time": info.time = +t[++i]; break;
      case "hashfull": info.hashfull = +t[++i]; break;
      case "pv": info.pv = t.slice(i + 1); i = t.length; break;
    }
  }
  // 不让残缺或异常的 UCI 行污染缓存、点评和拟人计时。
  if (!Number.isInteger(info.depth) || info.depth < 1 || !Number.isInteger(info.multipv) || info.multipv < 1 ||
      (info.cp === undefined && info.mate === undefined) ||
      (info.cp !== undefined && !Number.isFinite(info.cp)) || (info.mate !== undefined && !Number.isFinite(info.mate)) ||
      !info.pv.length || info.pv.some(move => !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(move))) return null;
  for (const k of ["seldepth", "nodes", "nps", "time"] as const) if (!Number.isFinite(info[k]) || info[k] < 0) info[k] = 0;
  if (info.hashfull !== undefined && (!Number.isFinite(info.hashfull) || info.hashfull < 0 || info.hashfull > 1000)) delete info.hashfull;
  if (info.wdl && (info.wdl.some(v => !Number.isInteger(v) || v < 0 || v > 1000) || info.wdl.reduce((a,b) => a+b, 0) !== 1000)) delete info.wdl;
  return info;
}

export interface SearchReq {
  fen: string;
  moves?: string[];
  multipv?: number;
  searchmoves?: string[]; // restrict root moves, used for paired review
  depth?: number;
  movetime?: number;
  infinite?: boolean;
  onStart?: () => void;
  options?: Record<string, string | number | boolean>;
}
export interface SearchResult {
  best: string | null;
  ponder?: string;
  infos: InfoLine[]; // 每个 multipv 的最新一行
}
export interface SearchHandle {
  promise: Promise<SearchResult>;
  stop: () => void;
}

export class UciEngine {
  private worker: Worker | null = null;
  private listeners = new Set<(l: string) => void>();
  private opts: Record<string, string> = {};
  private failures = new Set<(e: Error) => void>();
  private failure: Error | null = null;
  private tail: Promise<unknown> = Promise.resolve();
  private current: { stop: () => void } | null = null;
  ready: Promise<void>;

  constructor(public name: string) {
    this.ready = this.init();
  }

  private async init() {
    this.worker = await createStockfishWorker();
    this.worker.onmessage = (e) => {
      const line = typeof e.data === "string" ? e.data : String(e.data);
      this.listeners.forEach((fn) => fn(line));
    };
    this.worker.onerror = (e) => this.fail(new Error(`${this.name} 引擎异常：${e.message || "Worker 出错"}`));
    this.worker.onmessageerror = () => this.fail(new Error(`${this.name} 引擎消息无法读取`));
    await this.command("uci", /^uciok/);
    this.send("setoption name Hash value 32");
    this.opts.Hash = "32";
    this.send("setoption name UCI_ShowWDL value true");
    await this.command("isready", /^readyok/);
  }

  private fail(err: Error) {
    if (this.failure) return;
    this.failure = err;
    this.worker?.terminate();
    this.failures.forEach(fn => fn(err));
    this.failures.clear();
  }

  private send(cmd: string) {
    this.worker?.postMessage(cmd);
  }

  private command(cmd: string, until: RegExp): Promise<void> {
    return new Promise((resolve, reject) => {
      if (this.failure) { reject(this.failure); return; }
      const cleanup = () => { this.listeners.delete(fn); this.failures.delete(fail); clearTimeout(timer); };
      const fn = (l: string) => { if (until.test(l)) { cleanup(); resolve(); } };
      const fail = (err: Error) => { cleanup(); reject(err); };
      const timer = window.setTimeout(() => this.fail(new Error(`${this.name} 引擎初始化超时`)), 30000);
      this.listeners.add(fn);
      this.failures.add(fail);
      this.send(cmd);
    });
  }

  private applyOptions(o?: Record<string, string | number | boolean>) {
    if (!o) return;
    for (const [k, v] of Object.entries(o)) {
      const s = String(v);
      if (this.opts[k] !== s) {
        this.send(`setoption name ${k} value ${s}`);
        this.opts[k] = s;
      }
    }
  }

  search(req: SearchReq, onInfo?: (i: InfoLine) => void): SearchHandle {
    const prev = this.tail;
    this.current?.stop();
    let stopped = false;
    let started = false;
    let finished = false;
    let stopTimer: number | undefined;
    const handle = {
      stop: () => {
        stopped = true;
        if (started && !finished) {
          this.send("stop");
          if (stopTimer === undefined) stopTimer = window.setTimeout(() => this.fail(new Error(`${this.name} 引擎停止超时，请刷新页面`)), 5000);
        }
      },
    };
    const promise = (async (): Promise<SearchResult> => {
      await this.ready;
      await prev;
      if (this.failure) throw this.failure;
      if (stopped) return { best: null, infos: [] };
      started = true;
      const byPv = new Map<number, InfoLine>();
      this.applyOptions(req.options);
      this.applyOptions({ MultiPV: req.multipv ?? 1 });
      const pos = `position fen ${req.fen}` + (req.moves && req.moves.length ? ` moves ${req.moves.join(" ")}` : "");
      this.send(pos);
      let go = "go";
      if (req.movetime) go += ` movetime ${Math.round(req.movetime)}`;
      if (req.depth) go += ` depth ${req.depth}`;
      if (!req.movetime && !req.depth) go += " infinite";
      if (req.searchmoves?.length) {
        if (req.searchmoves.some(move => !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(move))) throw new Error("无效的搜索着法");
        go += ` searchmoves ${req.searchmoves.join(" ")}`;
      }
      return await new Promise<SearchResult>((resolve, reject) => {
        const cleanup = () => { this.listeners.delete(fn); this.failures.delete(fail); if (stopTimer !== undefined) clearTimeout(stopTimer); finished = true; };
        const fail = (err: Error) => { cleanup(); reject(err); };
        const fn = (l: string) => {
          if (l.startsWith("info ")) {
            const info = parseInfo(l);
            if (info) {
              byPv.set(info.multipv, info);
              try { onInfo?.(info); } catch (err) { this.fail(new Error(`${this.name} 分析结果处理失败：${String(err)}`)); }
            }
          } else if (l.startsWith("bestmove")) {
            cleanup();
            const m = l.split(/\s+/);
            const best = m[1] && m[1] !== "(none)" && m[1] !== "0000" ? m[1] : null;
            const ponder = m[2] === "ponder" ? m[3] : undefined;
            resolve({ best, ponder, infos: [...byPv.values()].sort((a, b) => a.multipv - b.multipv) });
          }
        };
        this.listeners.add(fn);
        this.failures.add(fail);
        this.send(go);
        try { req.onStart?.(); } catch (err) { this.fail(new Error(`${this.name} 启动处理失败：${String(err)}`)); }
      });
    })();
    this.current = handle;
    this.tail = promise.catch(() => undefined);
    return { promise, stop: handle.stop };
  }

  stop() {
    this.current?.stop();
  }

  dispose() {
    this.fail(new Error(`${this.name} 引擎已重启`));
  }
}

let playerEngine: UciEngine | null = null;
let analyzerEngine: UciEngine | null = null;
let reviewEngine: UciEngine | null = null;
/** Independent worker: move grading must never interrupt live position analysis. */
export function getReviewEngine() { return reviewEngine ??= new UciEngine("reviewer"); }
export function getPlayerEngine() { return playerEngine ??= new UciEngine("player"); }
export function getAnalyzerEngine() { return analyzerEngine ??= new UciEngine("analyzer"); }

export function resetEngines() {
  reviewEngine?.dispose(); reviewEngine = null;
  playerEngine?.dispose(); playerEngine = null;
  analyzerEngine?.dispose(); analyzerEngine = null;
}
