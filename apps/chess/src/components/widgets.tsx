import { useRef } from "react";
import type { Color } from "../lib/types";
import { winPct } from "../lib/analysis";

export function EvalBar({ cp, mate, bottom, label }: { cp?: number; mate?: number; bottom: Color; label: string }) {
  const wp = cp === undefined ? 50 : mate !== undefined ? (cp > 0 ? 100 : 0) : winPct(cp);
  const whiteAtBottom = bottom === "w";
  return (
    <div className="relative w-8 shrink-0 self-stretch overflow-hidden rounded bg-zinc-800 ring-1 ring-black/50" title={label ? `白方视角评估 ${label}` : "等待分析"}>
      <div
        className="absolute left-0 right-0 bg-zinc-100 transition-all duration-500"
        style={{ height: `${wp}%`, [whiteAtBottom ? "bottom" : "top"]: 0 }}
      />
      <div className="absolute left-0 right-0 top-1/2 h-px bg-red-500/60" />
      <span
        className="absolute left-0 right-0 text-center text-[8px] font-bold leading-none"
        style={wp >= 50 ? (whiteAtBottom ? { bottom: 4, color: "#27272a" } : { top: 4, color: "#27272a" }) : whiteAtBottom ? { top: 4, color: "#f4f4f5" } : { bottom: 4, color: "#f4f4f5" }}
      >
        {label}
      </span>
    </div>
  );
}

export function EvalGraph({
  points,
  current,
  onSelect,
}: {
  points: (number | null)[]; // 白方胜势估计 0-100
  current: number;
  onSelect: (i: number) => void;
}) {
  const W = 300;
  const H = 70;
  const ref = useRef<SVGSVGElement>(null);
  const n = points.length;
  const xs = (i: number) => (n <= 1 ? 0 : (i / (n - 1)) * W);
  const ys = (v: number) => H - (v / 100) * H;
  // 未分析的局面保留缺口，不跨空值连线或填充制造虚假的变化趋势。
  const segments: { x: number; y: number }[][] = [];
  let segment: { x: number; y: number }[] = [];
  points.forEach((v, i) => {
    if (v === null || !Number.isFinite(v)) { if (segment.length) segments.push(segment); segment = []; }
    else segment.push({ x: xs(i), y: ys(v) });
  });
  if (segment.length) segments.push(segment);
  return (
    <svg
      ref={ref}
      tabIndex={0}
      role="slider"
      aria-label="白方胜势估计曲线"
      aria-valuemin={0} aria-valuemax={Math.max(0, n - 1)} aria-valuenow={current}
      aria-valuetext={`第 ${current} 手后，${points[current] == null ? "未分析" : `白方胜势估计 ${points[current]!.toFixed(0)}%`}`}
      onKeyDown={e => {
        if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
        e.preventDefault(); e.stopPropagation();
        const i = e.key === "Home" ? 0 : e.key === "End" ? n - 1 : current + (e.key === "ArrowLeft" ? -1 : 1);
        onSelect(Math.max(0, Math.min(n - 1, i)));
      }}
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="none"
      className="eval-graph h-20 w-full cursor-pointer rounded bg-zinc-900 ring-1 ring-white/10"
      onClick={(e) => {
        const r = ref.current!.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width;
        onSelect(Math.max(0, Math.min(n - 1, Math.round(x * (n - 1)))));
      }}
    >
      {segments.map((segment, i) => segment.length === 1
        ? <circle className="eval-point" key={i} cx={segment[0].x} cy={segment[0].y} r="2" fill="#b7c9dd" />
        : <polyline className="eval-line" key={i} points={segment.map(p => `${p.x},${p.y}`).join(" ")} fill="none" stroke="#b7c9dd" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />)}
      <line x1="0" x2={W} y1={H / 2} y2={H / 2} stroke="#ef4444" strokeOpacity="0.5" strokeWidth="1" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
      {n > 0 && <line x1={xs(current)} x2={xs(current)} y1="0" y2={H} stroke="#22d3ee" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />}
    </svg>
  );
}

export function Toggle({ on, onChange, label, hint }: { on: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      className="flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left transition hover:bg-white/5"
    >
      <span>
        <span className="block text-sm text-zinc-100">{label}</span>
        {hint && <span className="block text-xs text-zinc-400">{hint}</span>}
      </span>
      <span className={`relative h-6 w-11 shrink-0 rounded-full transition ${on ? "bg-emerald-500" : "bg-zinc-600"}`}>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${on ? "left-[22px]" : "left-0.5"}`} />
      </span>
    </button>
  );
}

export function Seg<T extends string | number | boolean>({
  value,
  options,
  onChange,
  small,
}: {
  value: T;
  options: { v: T; label: string }[];
  onChange: (v: T) => void;
  small?: boolean;
}) {
  return (
    <div className="flex flex-wrap gap-1 rounded-lg bg-black/30 p-1">
      {options.map((o) => (
        <button
          key={String(o.v)}
          type="button"
          aria-pressed={value === o.v}
          onClick={() => onChange(o.v)}
          className={`flex-1 whitespace-nowrap rounded-md px-2 ${small ? "py-1 text-xs" : "py-1.5 text-sm"} transition ${
            value === o.v ? "bg-emerald-500 font-semibold text-white shadow" : "text-zinc-300 hover:bg-white/10"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
