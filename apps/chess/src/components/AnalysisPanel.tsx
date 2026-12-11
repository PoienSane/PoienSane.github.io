import type { Color, EvalRec } from "../lib/types";
import { CLS_META, evalWords, explainMove, scoreStr, winPct, type PlyReview } from "../lib/analysis";
import { materialInfo, pvToSan, sanOf, turnOf, COLOR_ZH } from "../lib/chessutil";
import { ANALYSIS_LEVELS } from "../lib/config";

interface Props {
  level: number;
  rec?: EvalRec;
  fen: string;
  depthCap: number;
  running: boolean;
  last?: { san: string; color: Color; rev: PlyReview | null; author: "human" | "engine" | "imported" } | null;
  opening?: string | null;
  mat: ReturnType<typeof materialInfo>;
  gameOver: boolean;
  focused: number | null;
  onFocusLine: (multipv: number) => void;
  onPrevious: () => void;
  onLatest: () => void;
  isLatest: boolean;
  quickIncomplete: boolean;
}

function WdlBar({ wdl }: { wdl: [number, number, number] }) {
  const [w, d, l] = wdl;
  return (
    <div>
      <div className="wdl-bar flex h-5 overflow-hidden rounded text-[10px] font-bold leading-5 ring-1 ring-black/40">
        <div className="bg-zinc-100 text-center text-zinc-800" style={{ width: `${w / 10}%` }}>{w >= 60 ? `${(w / 10).toFixed(0)}%` : ""}</div>
        <div className="bg-zinc-500 text-center text-white" style={{ width: `${d / 10}%` }}>{d >= 60 ? `${(d / 10).toFixed(0)}%` : ""}</div>
        <div className="bg-zinc-900 text-center text-white" style={{ width: `${l / 10}%` }}>{l >= 60 ? `${(l / 10).toFixed(0)}%` : ""}</div>
      </div>
      <div className="mt-0.5 flex justify-between text-[10px] text-zinc-400">
        <span>白胜 {(w / 10).toFixed(1)}%</span>
        <span>和 {(d / 10).toFixed(1)}%</span>
        <span>黑胜 {(l / 10).toFixed(1)}%</span>
      </div>
    </div>
  );
}

const fmt = (n: number) => (n >= 1e6 ? (n / 1e6).toFixed(2) + "M" : n >= 1e3 ? (n / 1e3).toFixed(0) + "k" : String(n));

export default function AnalysisPanel({ level, rec, fen, depthCap, running, last, opening, mat, gameOver, focused, onFocusLine, onPrevious, onLatest, isLatest, quickIncomplete }: Props) {
  if (level === 0) {
    return (
      <div className="space-y-2 p-4 text-sm text-zinc-300">
        <p>分析显示已关闭（纯对弈模式）。</p>
        <p className="text-zinc-400">点击棋盘下方的「提示」可临时查看最佳着法；在「设置」中可以随时调高分析挡位。</p>
      </div>
    );
  }
  const l0 = rec?.lines[0];
  const words = evalWords(l0);
  const turn = turnOf(fen);
  const nLines = level <= 2 ? (level === 1 ? 1 : 3) : level === 3 ? 5 : 6;
  const pvLen = level === 2 ? 7 : level === 3 ? 10 : 16;
  const best = l0?.pv[0];
  const wdlW = l0?.wdl;
  const progress = rec ? Math.min(100, (rec.depth / Math.min(depthCap, 40)) * 100) : 0;
  const moveNames = best ? explainMove(fen, best) : [];
  const toneCls = words.tone === "w" ? "text-zinc-100" : words.tone === "b" ? "text-sky-300" : "text-emerald-300";
  const stable = (() => {
    if (!rec || rec.hist.length < 3) return null;
    const h = rec.hist.slice(-4);
    return h.every((x) => x.best === h[0].best);
  })();

  return (
    <div className="space-y-4 p-4">
      {/* 评估总览 */}
      <div className="flex items-end justify-between gap-3">
        <div>
          <div className={`font-mono text-4xl font-extrabold tracking-tight ${toneCls}`}>{l0 ? scoreStr(l0) : "…"}</div>
          <div className="mt-1 text-sm text-zinc-300">{words.text}</div>
        </div>
        <div className="text-right text-xs text-zinc-400">
          <div className="flex items-center justify-end gap-1.5">
            {running && <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-emerald-400" />}
            {gameOver ? "对局结束" : running ? "引擎计算中" : "分析完成"}
          </div>
          <div className="mt-0.5">
            深度 {rec?.depth ?? 0} / {depthCap >= 99 ? "∞" : depthCap}
          </div>
          <div className="mt-1 h-1 w-28 overflow-hidden rounded bg-white/10">
            <div className="h-full bg-emerald-400 transition-all" style={{ width: `${progress}%` }} />
          </div>
        </div>
      </div>

      {level >= 3 && wdlW && <WdlBar wdl={wdlW} />}

      {/* 最佳着法 */}
      {best && !gameOver && (
        <div className="rounded-xl bg-emerald-500/10 p-3 ring-1 ring-emerald-400/30">
          <div className="text-xs text-emerald-300/80">{COLOR_ZH[turn]}推荐着法</div>
          <div className="mt-0.5 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-white">{sanOf(fen, best)}</span>
            <span className="font-mono text-xs text-zinc-400">{best}</span>
          </div>
          {level >= 3 && moveNames.length > 0 && <div className="mt-1 text-sm text-zinc-300">{moveNames.join("；")}</div>}
        </div>
      )}
      {rec?.terminal && <div className="rounded-xl bg-white/5 p-3 text-sm text-zinc-200">{rec.terminal}</div>}

      {!isLatest && <button className="file-action" onClick={onLatest}>返回最新局面</button>}
      {/* 上一步点评 */}
      {level >= 2 && last && (
        <div className={`rounded-xl p-3 ring-1 ring-white/10 ${last.rev ? CLS_META[last.rev.cls].bg : "bg-white/5"}`}>
          <div className="text-xs text-zinc-400">
            上一步 · {COLOR_ZH[last.color]}（{last.author === "human" ? "你" : last.author === "engine" ? "引擎" : "导入棋谱"}）
          </div>
          <div className="mt-0.5 flex items-center gap-2">
            <span className="text-lg font-bold text-white">{last.san}</span>
            {last.rev ? (
              <span className={`text-sm font-semibold ${CLS_META[last.rev.cls].color}`}>
                {CLS_META[last.rev.cls].sym} {CLS_META[last.rev.cls].zh}
              </span>
            ) : (
              <span className="text-xs text-zinc-500">{quickIncomplete || !running ? "深度不足，可运行全盘复盘" : "正在准备点评…"}</span>
            )}
          </div>
          <div className="mt-2 flex flex-wrap gap-2"><button className="file-action" onClick={onPrevious}>查看走前局面</button></div>
          {last.rev && <div className="mt-1 text-[11px] text-zinc-400">估算 · 前 {last.rev.depthBefore === 99 ? "终局" : `深度 ${last.rev.depthBefore}`} / 后 {last.rev.depthAfter === 99 ? "终局" : `深度 ${last.rev.depthAfter}`}</div>}
          {last.rev && last.rev.cls !== "best" && last.rev.cls !== "great" && last.rev.bestSan && (
            <div className="mt-1 text-sm text-zinc-300">
              更优着法：<b className="text-white">{last.rev.bestSan}</b>
              {level >= 3 && (
                <span className="text-zinc-400">
                  　胜势估计 {last.rev.wpBefore.toFixed(0)}% → {last.rev.wpAfter.toFixed(0)}%（损失 {last.rev.loss.toFixed(1)} 点）
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {/* 变例 */}
      {level >= 2 && rec && (
        <div>
          <div className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-400">候选变例 · 点击聚焦棋盘箭头</div>
          <div className="space-y-1.5">
            {rec.lines.slice(0, nLines).map((ln) => (
              <button type="button" key={ln.multipv} onClick={() => onFocusLine(ln.multipv)} aria-pressed={focused === ln.multipv} aria-label={`聚焦第 ${ln.multipv} 条变例`} className="candidate-line block w-full rounded-lg bg-black/25 px-2.5 py-1.5 text-left ring-1 ring-white/5">
                <div className="flex items-start gap-2">
                  <span
                    className={`score-pill mt-0.5 min-w-[3.4rem] shrink-0 rounded px-1.5 py-0.5 text-center font-mono text-xs font-bold ${
                      (ln.mate !== undefined ? ln.mate > 0 : ln.cp > 0) ? "bg-zinc-100 text-zinc-900" : "bg-zinc-800 text-zinc-100 ring-1 ring-white/20"
                    }`}
                  >
                    {scoreStr(ln)}
                  </span>
                  <span className="font-mono text-[13px] leading-5 text-zinc-200">{pvToSan(fen, ln.pv, pvLen)}</span>
                </div>
                {level >= 4 && (
                  <div className="mt-1 flex gap-3 pl-[3.9rem] text-[10px] text-zinc-500">
                    <span>深度 {ln.depth}</span>
                    {ln.wdl && (
                      <span>
                        胜/和/负 {(ln.wdl[0] / 10).toFixed(0)}/{(ln.wdl[1] / 10).toFixed(0)}/{(ln.wdl[2] / 10).toFixed(0)}%
                      </span>
                    )}
                    <span>白方胜势估计 {winPct(ln.cp).toFixed(0)}%</span>
                  </div>
                )}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 把技术信息收起，让着法和点评保持优先。 */}
      {level >= 3 && <details className="analysis-details"><summary>局面与搜索详情</summary>
      {level >= 3 && (
        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-lg bg-black/25 p-2.5 ring-1 ring-white/5">
            <div className="text-zinc-400">子力对比</div>
            <div className="mt-0.5 text-sm text-zinc-100">
              白 {mat.wVal} · 黑 {mat.bVal}
              <span className="ml-1 text-zinc-400">
                ({mat.wVal === mat.bVal ? "相等" : mat.wVal > mat.bVal ? `白多 ${mat.wVal - mat.bVal}` : `黑多 ${mat.bVal - mat.wVal}`})
              </span>
            </div>
          </div>
          <div className="rounded-lg bg-black/25 p-2.5 ring-1 ring-white/5">
            <div className="text-zinc-400">开局 / 阶段</div>
            <div className="mt-0.5 text-sm text-zinc-100">{opening ?? (Number(fen.split(" ")[5]) <= 10 ? "开局阶段" : mat.total > 24 ? "中局" : mat.total > 12 ? "中残局" : "残局")}</div>
          </div>
          {rec && (
            <>
              <div className="rounded-lg bg-black/25 p-2.5 ring-1 ring-white/5">
                <div className="text-zinc-400">搜索量</div>
                <div className="mt-0.5 text-sm text-zinc-100">{fmt(rec.nodes)} 节点</div>
              </div>
              <div className="rounded-lg bg-black/25 p-2.5 ring-1 ring-white/5">
                <div className="text-zinc-400">速度 / 选择深度</div>
                <div className="mt-0.5 text-sm text-zinc-100">
                  {fmt(rec.nps)} n/s · sel {rec.seldepth}
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {level >= 4 && rec && (
        <div className="rounded-xl bg-black/25 p-3 ring-1 ring-white/5">
          <div className="mb-1.5 flex items-center justify-between text-xs">
            <span className="font-semibold uppercase tracking-wider text-zinc-400">最佳着法随深度变化</span>
            {stable !== null && (
              <span className={stable ? "text-emerald-300" : "text-yellow-300"}>{stable ? "近期首选一致" : "近期首选变化"}</span>
            )}
          </div>
          <div className="max-h-40 overflow-y-auto font-mono text-xs">
            {rec.hist.slice(-14).map((h, i) => (
              <div key={i} className="flex justify-between border-b border-white/5 py-0.5 text-zinc-300">
                <span className="text-zinc-500">d{h.d}</span>
                <span>{sanOf(fen, h.best)}</span>
                <span>{scoreStr({ cp: h.cp, mate: h.mate })}</span>
              </div>
            ))}
          </div>
          <div className="mt-2 text-[11px] text-zinc-500">
            Hash 占用 {rec.hashfull !== undefined ? (rec.hashfull / 10).toFixed(1) + "%" : "—"} · 耗时 {(rec.time / 1000).toFixed(1)}s · 引擎 Stockfish 19 Lite NNUE
          </div>
        </div>
      )}

      </details>}
      <p className="text-[11px] leading-relaxed text-zinc-500">
        当前挡位「{ANALYSIS_LEVELS[level].name}」：{ANALYSIS_LEVELS[level].desc}。评估为白方视角，+ 表示白方占优。棋评与胜势为规则估算，受深度与 lite 引擎限制，不是实际胜率。独立局面分析不含完整重复局面历史。
      </p>
    </div>
  );
}
