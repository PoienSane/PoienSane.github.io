import { useMemo } from "react";
import type { Ply } from "../lib/types";
import { CLS_META, accuracyOf, type PlyReview } from "../lib/analysis";
import Icon from "./Icon";
import { nextIssue } from "../lib/reviewTools";
import { reviewMoments } from "../lib/coach";
import { EvalGraph } from "./widgets";

interface Props {
  startFen: string;
  plies: Ply[];
  view: number; // 当前查看第几手后的局面 (0..n)
  reviews: (PlyReview | null)[];
  points: (number | null)[]; // 白方胜势估计，长度 n+1
  onSelect: (i: number) => void;
  onInspect: (i: number) => void;
  onAnalyze: () => void;
  onReview: () => void;
  onCancelReview: () => void;
  reviewing: null | { done: number; total: number; depth: number; target: number; nps: number };
  opening?: string | null;
  showMarks: boolean;
}

export default function MovesPanel({ startFen, plies, view, reviews, points, onSelect, onInspect, onAnalyze, onReview, onCancelReview, reviewing, opening, showMarks }: Props) {
  const startTurn = startFen.split(" ")[1] === "b" ? "b" : "w";
  const startNum = parseInt(startFen.split(" ")[5] || "1") || 1;
  // 构造行
  type Cell = { ply: Ply; idx: number } | null;
  const rows: { num: number; w: Cell; b: Cell }[] = [];
  plies.forEach((p, idx) => {
    const offset = startTurn === "b" ? idx + 1 : idx;
    const rowIdx = Math.floor(offset / 2);
    if (!rows[rowIdx]) rows[rowIdx] = { num: startNum + rowIdx, w: null, b: null };
    if (p.color === "w") rows[rowIdx].w = { ply: p, idx };
    else rows[rowIdx].b = { ply: p, idx };
  });

  const lossOf = (c: "w" | "b") => {
    const arr: number[] = [];
    plies.forEach((p, i) => {
      const r = reviews[i];
      if (p.color === c && r) arr.push(r.loss);
    });
    return arr;
  };
  const moments = useMemo(() => reviewMoments(plies, reviews, [startFen, ...plies.map(p => p.fenAfter)]), [startFen, plies, reviews]);
  const covered = reviews.filter(Boolean).length;
  const previousIssue = nextIssue(reviews, view, -1);
  const followingIssue = nextIssue(reviews, view, 1);
  const accW = accuracyOf(lossOf("w"));
  const accB = accuracyOf(lossOf("b"));
  const count = (c: "w" | "b") => {
    const o: Record<string, number> = {};
    plies.forEach((p, i) => {
      const r = reviews[i];
      if (p.color === c && r) o[r.cls] = (o[r.cls] || 0) + 1;
    });
    return o;
  };

  const cell = (c: Cell) => {
    if (!c) return <div className="px-2 py-1 text-zinc-600">…</div>;
    const rev = reviews[c.idx];
    const meta = rev && showMarks ? CLS_META[rev.cls] : null;
    const active = view === c.idx + 1;
    return (
      <button
        onClick={() => onSelect(c.idx + 1)}
        className={`flex items-center justify-between gap-1 rounded px-2 py-1 text-left font-mono text-sm transition ${
          active ? "bg-emerald-500/30 text-white ring-1 ring-emerald-400/60" : "text-zinc-200 hover:bg-white/10"
        }`}
        title={c.ply.note ? `${c.ply.by === "engine" ? "引擎" : "你"}用时 ${((c.ply.ms ?? 0) / 1000).toFixed(1)}s — ${c.ply.note}` : meta?.zh}
      >
        <span className="move-san">
          {c.ply.san}
          {meta && <span className={`ml-1 font-bold ${meta.color}`}>{meta.sym}</span>}
        </span>
        {c.ply.ms !== undefined && (
          <span className={`shrink-0 text-[10px] ${c.ply.ms > 5000 ? "text-yellow-300" : "text-zinc-500"}`}>{(c.ply.ms / 1000).toFixed(1)}s</span>
        )}
      </button>
    );
  };

  const summary = (label: string, acc: number | null, cnt: Record<string, number>) => (
    <div className="rounded-lg bg-black/25 p-2.5 ring-1 ring-white/5">
      <div className="summary-title flex items-baseline justify-between">
        <span className="text-xs text-zinc-400">{label}</span>
        <span className="text-lg font-bold text-white">{acc === null ? "—" : acc.toFixed(1) + "%"}</span>
      </div>
      <div className="mt-1 flex flex-wrap gap-x-2 gap-y-0.5 text-[10px]">
        {(["great", "best", "good", "inacc", "mistake", "blunder"] as const).map((k) =>
          cnt[k] ? (
            <span key={k} className={CLS_META[k].color}>
              {CLS_META[k].zh} {cnt[k]}
            </span>
          ) : null
        )}
      </div>
    </div>
  );

  return (
    <div className="space-y-3 p-4">
      {opening && <div className="rounded-lg bg-indigo-500/15 px-3 py-1.5 text-sm text-indigo-200 ring-1 ring-indigo-400/30">{opening}</div>}
      <div>
        <div className="graph-heading mb-1 flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">评估曲线（白方胜势估计）</span>
          <span className="text-[10px] text-zinc-500">点击跳转 · 未分析处留空</span>
        </div>
        <EvalGraph points={points} current={view} onSelect={onSelect} />
      </div>

      <div className="flex gap-2">
        {reviewing ? (
          <button onClick={onCancelReview} className="btn flex-1">
            停止复盘 ({reviewing.done}/{reviewing.total})
          </button>
        ) : (
          <button onClick={onReview} disabled={plies.length === 0} className="btn flex-1 disabled:opacity-40">
            <Icon name="review" /> 同深度全盘复盘
          </button>
        )}
      </div>
      {reviewing && <div className="review-progress" role="status">
        <div className="review-progress-label"><span>着法 {Math.min(reviewing.done + 1, reviewing.total)} / {reviewing.total}</span><span>深度 {reviewing.depth} / {reviewing.target}{reviewing.nps ? ` · ${(reviewing.nps / 1000).toFixed(0)}k 节点/秒` : ""}</span></div>
        <div className="h-1.5 overflow-hidden rounded bg-white/10"><div className="h-full bg-indigo-400 transition-all" style={{ width: `${((reviewing.done + Math.min(1, reviewing.depth / reviewing.target)) / Math.max(1, reviewing.total)) * 100}%` }} /></div>
        <div className="review-progress-hint">每步比较同一局面同深度的首选与实战着法；可随时停止，已完成的结果会保留。</div>
      </div>}

      {covered > 0 && <div className="review-navigation" aria-label="问题着法导航">
        <button type="button" className="btn" disabled={previousIssue === null} onClick={() => previousIssue !== null && onSelect(previousIssue)}>上一个问题</button>
        <button type="button" className="btn" disabled={followingIssue === null} onClick={() => followingIssue !== null && onSelect(followingIssue)}>下一个问题</button>
        <button type="button" className="btn" disabled={view === 0} onClick={onAnalyze}>查看本步点评</button>
        <small>按不精确及失误标签定位；未分析着法不会计入。</small>
      </div>}

      {covered > 0 && <section className="coach-card" aria-label="复盘要点">
        <div className="coach-heading"><b>复盘要点</b><span>已点评 {covered} / {plies.length} 手</span></div>
        {moments.length ? <>
          <p>优先比较这些变化，先看将军、吃子和直接威胁。</p>
          <div className="coach-list">{moments.map(m => <button key={m.index} onClick={() => onInspect(m.index)} className="coach-moment">
            <span><strong>{m.number} {m.move}</strong><small>{m.side} · 引擎候选 {m.alternative}</small></span><span className="coach-arrow" aria-hidden="true">›</span>
            <span className="coach-cue">{m.warning ? `${m.warning}。` : ""}候选着法：{m.cue}；比较走后对方的应对。</span>
          </button>)}</div>
          <p>按同深度配对估计损失排序；将杀或搜索不稳定时不评级，原因需结合变例判断。</p>
        </> : <p>已点评着法暂无达到提示门槛的偏差。{covered < plies.length ? "继续复盘可覆盖更多局面。" : "结果仅供参考。"}</p>}
      </section>}

      {showMarks && (accW !== null || accB !== null) && (
        <div className="grid grid-cols-2 gap-2">
          {summary("白方估算准确度", accW, count("w"))}
          {summary("黑方估算准确度", accB, count("b"))}
        </div>
      )}

      <div className="max-h-[360px] overflow-y-auto rounded-lg bg-black/25 p-1 ring-1 ring-white/5">
        {plies.length === 0 ? (
          <div className="p-6 text-center text-sm text-zinc-500">还没有着法</div>
        ) : (
          <div className="grid grid-cols-[2.2rem_1fr_1fr] items-center gap-y-0.5 text-sm">
            {rows.map((r, i) => (
              <div key={i} className="contents">
                <div className="px-1 text-right text-xs text-zinc-500">{r.num}.</div>
                {cell(r.w)}
                {cell(r.b)}
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="flex gap-1.5">
        <button className="btn flex-1" onClick={() => onSelect(0)} aria-label="回到开局"><Icon name="first" /></button>
        <button className="btn flex-1" onClick={() => onSelect(Math.max(0, view - 1))} aria-label="上一步"><Icon name="prev" /></button>
        <button className="btn flex-1" onClick={() => onSelect(Math.min(plies.length, view + 1))} aria-label="下一步"><Icon name="next" /></button>
        <button className="btn flex-1" onClick={() => onSelect(plies.length)} aria-label="回到最新"><Icon name="last" /></button>
      </div>
      <p className="text-[11px] leading-relaxed text-zinc-500">键盘 ← → 可逐步查看历史局面；回到最新一步后才能继续走棋。着法旁的数字是用时。</p>
    </div>
  );
}
