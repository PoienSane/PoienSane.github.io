import { useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { clamp, cn, num } from "../lib/util";

export const PALETTE = ["#4ea1ff", "#f2b740", "#49d17d", "#ff6b6b", "#3fd0d4", "#ff9457", "#e46fb4", "#a4d007", "#8c9cff", "#c8a27a"];

export function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(600);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setW(el.clientWidth || 600);
    const ro = new ResizeObserver(() => setW(el.clientWidth || 600));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

/**
 * 跟随指针的悬浮卡片。
 * 位置由指针坐标决定，并根据自身尺寸做边界收拢，永远不会跑到图表外面或被裁掉。
 */
export function FollowTip({ x, y, width, height, children, className }: {
  x: number; y: number; width: number; height: number; children: ReactNode; className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 150, h: 54 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const w = el.offsetWidth, h = el.offsetHeight;
    if (w && h && (Math.abs(w - box.w) > 1 || Math.abs(h - box.h) > 1)) setBox({ w, h });
  });
  const gap = 14;
  // 指针右半边时把卡片放到左侧，避免超出容器
  const left = x + gap + box.w > width - 4 ? x - gap - box.w : x + gap;
  const top = y - box.h - gap < 4 ? y + gap : y - box.h - gap;
  return (
    <div
      ref={ref}
      className={cn("pointer-events-none absolute z-20 rounded-lg border border-line bg-bg/95 px-2.5 py-1.5 text-[12.5px] leading-[1.5] shadow-xl backdrop-blur-sm", className)}
      style={{ left: clamp(Math.round(left), 4, Math.max(4, width - box.w - 4)), top: clamp(Math.round(top), 4, Math.max(4, height - box.h - 4)) }}
      role="tooltip"
    >
      {children}
    </div>
  );
}

export type Pt = [number, number];
export interface Series { name: string; color: string; data: Pt[] }

const stamp = (s: number, span: number) =>
  new Date(s * 1000).toLocaleString("zh-CN", {
    timeZone: "Asia/Shanghai", hour12: false,
    ...(span > 400 * 86400 ? { year: "numeric", month: "numeric" } : span > 4 * 86400 ? { month: "numeric", day: "numeric" } : { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }),
  });

const nice = (max: number) => {
  if (max <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(max / 4));
  const step = [1, 2, 2.5, 5, 10].find((m) => m * p * 4 >= max)! * p;
  return step * 4;
};

/** 多序列时间曲线：十字准线、悬浮读数、图例开关 */
export function TimeChart({ series, height = 260, fmt = num, area, zero = true, step, legend }: {
  series: Series[]; height?: number; fmt?: (n: number) => string; area?: boolean; zero?: boolean; step?: boolean; legend?: boolean;
}) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const [hx, setHx] = useState<number | null>(null);
  const [off, setOff] = useState<Set<string>>(new Set());
  const gid = useId().replace(/:/g, "");
  const shown = series.filter((s) => !off.has(s.name) && s.data.length);
  const all = shown.flatMap((s) => s.data);
  const L = 52, R = 10, T = 10, B = 24;
  let x0 = Infinity, x1 = -Infinity, lo = Infinity, hi = -Infinity;
  for (const [x, y] of all) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); lo = Math.min(lo, y); hi = Math.max(hi, y); }
  let y0 = 0, y1 = nice(hi * 1.05 || 1);
  if (!zero && hi > lo) {
    // 取整步长，让刻度是好读的数
    let step = nice(hi - lo) / 4;
    while (Math.floor(lo / step) * step + step * 4 < hi) step *= 2;
    y0 = Math.max(0, Math.floor(lo / step) * step);
    y1 = y0 + step * 4;
  }
  const X = (x: number) => L + ((x - x0) / (x1 - x0 || 1)) * (w - L - R);
  const Y = (y: number) => T + (1 - (y - y0) / (y1 - y0 || 1)) * (height - T - B);
  const path = (d: Pt[]) => d.map(([x, y], i) => (i ? (step ? `H${X(x).toFixed(1)}V${Y(y).toFixed(1)}` : `L${X(x).toFixed(1)},${Y(y).toFixed(1)}`) : `M${X(x).toFixed(1)},${Y(y).toFixed(1)}`)).join("");
  const nearest = (d: Pt[], t: number) => {
    let a = 0, b = d.length - 1;
    while (a < b) { const m = (a + b) >> 1; if (d[m][0] < t) a = m + 1; else b = m; }
    return a > 0 && t - d[a - 1][0] < d[a][0] - t ? d[a - 1] : d[a];
  };
  const ht = hx == null ? null : x0 + ((hx - L) / (w - L - R)) * (x1 - x0);
  const ticks = Math.max(2, Math.floor((w - L) / 120));
  const rows = ht == null ? [] : shown.map((s) => ({ s, p: nearest(s.data, ht) })).sort((a, b) => b.p[1] - a.p[1]);

  return (
    <div ref={ref} className="relative min-w-0 select-none">
      {!all.length ? (
        <div style={{ height }} className="grid place-items-center text-faint">暂无可绘制的数据</div>
      ) : (
        <svg width={w} height={height} className="block touch-pan-y" role="img" aria-label="时间序列曲线，可左右移动查看读数"
          onPointerMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); setHx(Math.max(L, Math.min(w - R, e.clientX - r.left))); }}
          onPointerLeave={() => setHx(null)}>
          {[0, 1, 2, 3, 4].map((i) => {
            const v = y0 + ((y1 - y0) * i) / 4;
            return (
              <g key={i}>
                <line x1={L} x2={w - R} y1={Y(v)} y2={Y(v)} stroke="var(--line)" />
                <text x={L - 7} y={Y(v) + 4} textAnchor="end" fontSize="12" fill="var(--faint)" className="num">{fmt(v).replace(" ", "")}</text>
              </g>
            );
          })}
          {Array.from({ length: ticks }, (_, i) => x0 + ((x1 - x0) * i) / (ticks - 1)).map((t, i) => (
            <text key={i} x={X(t)} y={height - 6} fontSize="12" fill="var(--faint)" textAnchor={i === 0 ? "start" : i === ticks - 1 ? "end" : "middle"}>{stamp(t, x1 - x0)}</text>
          ))}
          {area && shown.length === 1 && (
            <>
              <defs><linearGradient id={gid} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={shown[0].color} stopOpacity=".35" /><stop offset="1" stopColor={shown[0].color} stopOpacity="0" /></linearGradient></defs>
              <path d={`${path(shown[0].data)}L${X(shown[0].data.at(-1)![0])},${Y(y0)}L${X(shown[0].data[0][0])},${Y(y0)}Z`} fill={`url(#${gid})`} />
            </>
          )}
          {shown.map((s) => (
            <g key={s.name}>
              <path d={path(s.data)} fill="none" stroke={s.color} strokeWidth="2" strokeLinejoin="round" pathLength={1} className="draw" />
              <circle cx={X(s.data.at(-1)![0])} cy={Y(s.data.at(-1)![1])} r="3.5" fill={s.color} />
            </g>
          ))}
          {hx != null && <line x1={hx} x2={hx} y1={T} y2={height - B} stroke="var(--faint)" strokeDasharray="3 3" />}
          {rows.map(({ s, p }) => <circle key={s.name} cx={X(p[0])} cy={Y(p[1])} r="4" fill={s.color} stroke="var(--panel)" strokeWidth="2" />)}
        </svg>
      )}
      {hx != null && rows.length > 0 && (
        <div className="pointer-events-none absolute top-2 z-10 max-h-[calc(100%-16px)] overflow-hidden rounded-lg border border-line bg-bg/95 px-2.5 py-1.5 text-[13px] shadow-xl" style={hx > w / 2 ? { right: w - hx + 12 } : { left: hx + 12 }}>
          <div className="text-faint">{stamp(rows[0].p[0], Math.min(x1 - x0, 3 * 86400))}</div>
          {rows.slice(0, 10).map(({ s, p }) => (
            <div key={s.name} className="flex items-center gap-2 whitespace-nowrap">
              <i className="h-2 w-2 rounded-full" style={{ background: s.color }} />
              {series.length > 1 && <span className="max-w-[180px] truncate text-mute">{s.name}</span>}
              <b className="num ml-auto pl-2">{fmt(p[1])}</b>
            </div>
          ))}
        </div>
      )}
      {(legend ?? series.length > 1) && (
        <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
          {series.map((s) => (
            <button key={s.name} className={cn("flex items-center gap-1.5 text-[13px] text-mute hover:text-fg", off.has(s.name) && "line-through opacity-40")}
              onClick={() => setOff((o) => { const n = new Set(o); if (n.has(s.name)) n.delete(s.name); else n.add(s.name); return n; })}>
              <i className="h-2 w-2 rounded-full" style={{ background: s.color }} />
              <span className="max-w-[200px] truncate">{s.name}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function Spark({ data, width = 110, height = 30, color }: { data: number[]; width?: number; height?: number; color?: string }) {
  if (data.length < 2) return <span className="inline-block text-center text-faint" style={{ width }}>—</span>;
  const lo = Math.min(...data), hi = Math.max(...data);
  const d = data.map((v, i) => `${i ? "L" : "M"}${((i / (data.length - 1)) * (width - 2) + 1).toFixed(1)},${(height - 3 - ((v - lo) / (hi - lo || 1)) * (height - 6)).toFixed(1)}`).join("");
  const c = color ?? (data.at(-1)! >= data[0] ? "var(--up)" : "var(--down)");
  return (
    <svg width={width} height={height} className="block shrink-0">
      <path d={`${d}L${width - 1},${height}L1,${height}Z`} fill={c} opacity=".12" />
      <path d={d} fill="none" stroke={c} strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  );
}

export interface Bar { label: string; value: number; value2?: number; key?: string; hint?: string }
/** 竖向柱状图；value2 会叠在上方（例如差评），可点击筛选 */
export function Columns({ data, height = 170, color = "var(--accent)", color2 = "var(--down)", fmt = num, onPick, active }: {
  data: Bar[]; height?: number; color?: string; color2?: string; fmt?: (n: number) => string; onPick?: (b: Bar, i: number) => void; active?: (b: Bar, i: number) => boolean;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => d.value + (d.value2 ?? 0)));
  const every = Math.ceil(data.length / 10);
  const h = hover == null ? null : data[hover];
  return (
    <div className="min-w-0">
      <div className="mb-1 h-5 truncate text-[13px] text-mute">
        {h ? <><b className="text-fg">{h.label}</b> · <span className="num">{fmt(h.value)}</span>{h.value2 != null && <> 好评 / <span className="num text-down">{fmt(h.value2)}</span> 差评</>}{h.hint ? ` · ${h.hint}` : ""}</> : <span className="text-faint">峰值 {fmt(max)} · 悬停查看{onPick ? "，点击筛选" : ""}</span>}
      </div>
      <div className="flex items-end gap-[2px]" style={{ height }} onMouseLeave={() => setHover(null)}>
        {data.map((d, i) => (
          <button key={d.key ?? d.label} aria-label={`${d.label} ${d.value}`} onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} onClick={() => onPick?.(d, i)}
            className="flex h-full min-w-0 flex-1 flex-col justify-end border-0 bg-transparent p-0"
            style={{ opacity: hover != null && hover !== i ? 0.55 : active && !active(d, i) ? 0.3 : 1 }}>
            {d.value2 != null && <span className="block w-full rounded-t-[2px]" style={{ height: `${(d.value2 / max) * 100}%`, background: color2 }} />}
            <span className={cn("block w-full", d.value2 == null && "rounded-t-[3px]")} style={{ height: `${(d.value / max) * 100}%`, minHeight: d.value ? 2 : 0, background: color, transition: "height .4s" }} />
          </button>
        ))}
      </div>
      <div className="flex gap-[2px] pt-1 text-[12px] text-faint">
        {data.map((d, i) => <span key={i} className="min-w-0 flex-1 overflow-visible whitespace-nowrap">{i % every === 0 ? d.label : ""}</span>)}
      </div>
    </div>
  );
}

export function HBars({ data, fmt = num, color = "var(--accent)", onPick }: { data: (Bar & { color?: string; right?: ReactNode })[]; fmt?: (n: number) => string; color?: string; onPick?: (b: Bar) => void }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <div className="space-y-0.5">
      {data.map((d) => (
        <button key={d.key ?? d.label} onClick={() => onPick?.(d)} className="row grid w-full grid-cols-[minmax(80px,38%)_1fr_auto] items-center gap-2 border-0 bg-transparent px-1 py-0.5 text-left text-[13px]">
          <span className="truncate text-mute" title={typeof d.label === "string" ? d.label : undefined}>{d.label}</span>
          <span className="h-2.5 overflow-hidden rounded-full bg-raise"><span className="block h-full rounded-full" style={{ width: `${(d.value / max) * 100}%`, background: d.color ?? color, transition: "width .5s" }} /></span>
          <span className="num min-w-14 text-right">{d.right ?? fmt(d.value)}</span>
        </button>
      ))}
    </div>
  );
}

export function Donut({ data, size = 148, center }: { data: { label: string; value: number; color: string }[]; size?: number; center?: ReactNode }) {
  const total = data.reduce((a, b) => a + b.value, 0) || 1;
  const [hover, setHover] = useState<number | null>(null);
  let acc = 0;
  const r = 40, c = 2 * Math.PI * r;
  return (
    <div className="flex flex-wrap items-center gap-4">
      <div className="relative" style={{ width: size, height: size }}>
        <svg viewBox="0 0 100 100" width={size} height={size} className="-rotate-90">
          {data.map((d, i) => {
            const frac = d.value / total, o = acc;
            acc += frac;
            return <circle key={d.label} cx="50" cy="50" r={r} fill="none" stroke={d.color} strokeWidth={hover === i ? 17 : 13} strokeDasharray={`${Math.max(0, frac * c - 0.8)} ${c}`} strokeDashoffset={-o * c} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} />;
          })}
        </svg>
        <div className="pointer-events-none absolute inset-0 grid place-items-center text-center leading-tight">
          {hover != null ? <div><div className="num text-xl font-bold">{((data[hover].value / total) * 100).toFixed(1)}%</div><div className="text-[12.5px] text-faint">{data[hover].label}</div></div> : center}
        </div>
      </div>
      <ul className="min-w-[130px] flex-1 space-y-1 text-[13px]">
        {data.map((d, i) => (
          <li key={d.label} className="flex items-center gap-2" onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
            <i className="h-2.5 w-2.5 rounded-sm" style={{ background: d.color }} />
            <span className="text-mute">{d.label}</span>
            <span className="num ml-auto">{num(d.value)}</span>
            <span className="num w-11 text-right text-faint">{((d.value / total) * 100).toFixed(0)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export interface Dot { x: number; y: number; r: number; label: string; key: string }
/** 气泡图：x 游戏数量（对数）、y 好评率、面积 = 总评测数；标签只在指向时显示，避免密集类型名互相压住。 */
export function Bubbles({ data, height = 330, onPick, xLabel, yLabel }: { data: Dot[]; height?: number; onPick?: (d: Dot) => void; xLabel: string; yLabel: string }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const [h, setH] = useState<Dot | null>(null);
  const [at, setAt] = useState({ x: 0, y: 0 });
  if (!data.length) return <div ref={ref} style={{ height }} className="grid place-items-center text-faint">暂无可绘制的数据</div>;
  const lx = data.map((d) => Math.log10(Math.max(1, d.x)));
  const x0 = Math.min(...lx), x1 = Math.max(...lx);
  const y0 = Math.max(0, Math.floor(Math.min(...data.map((d) => d.y)) - 3));
  const y1 = Math.min(100, Math.ceil(Math.max(...data.map((d) => d.y)) + 3));
  const rm = Math.max(...data.map((d) => d.r), 1);
  const L = 46, R = 14, T = 18, B = 34;
  const X = (x: number) => L + ((Math.log10(Math.max(1, x)) - x0) / (x1 - x0 || 1)) * (w - L - R);
  const Y = (y: number) => T + (1 - (y - y0) / (y1 - y0 || 1)) * (height - T - B);
  // Radius follows square-root scale (area, not diameter, tracks review volume) with a tighter cap
  // so the biggest tags do not swallow nearby data points on narrow screens.
  const radius = (d: Dot) => 4 + Math.sqrt(d.r / rm) * Math.min(18, Math.max(13, w * 0.025));
  const xticks = [0, 0.25, 0.5, 0.75, 1].map((k) => 10 ** (x0 + (x1 - x0) * k));
  return (
    <div ref={ref} className="relative min-w-0 select-none" style={{ height }}>
      <svg width={w} height={height} className="block touch-pan-y" role="group" aria-label={`${xLabel}与${yLabel}气泡图。圆面积表示评测量，聚焦或指向圆点查看详情。`}
        onPointerMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); setAt({ x: e.clientX - r.left, y: e.clientY - r.top }); }} onPointerLeave={() => setH(null)}>
        {[0, 1, 2, 3, 4].map((i) => {
          const v = y0 + ((y1 - y0) * i) / 4;
          return <g key={i}><line x1={L} x2={w - R} y1={Y(v)} y2={Y(v)} stroke="var(--line)" strokeDasharray={i === 0 ? undefined : "2 4"} /><text x={L - 7} y={Y(v) + 4} fontSize="12" fill="var(--faint)" textAnchor="end">{v.toFixed(0)}%</text></g>;
        })}
        {xticks.map((v, i) => <text key={i} x={X(v)} y={height - 20} fontSize="12" fill="var(--faint)" textAnchor={i === 0 ? "start" : i === xticks.length - 1 ? "end" : "middle"}>{num(Math.round(v))}</text>)}
        {data.map((d, i) => {
          const active = h?.key === d.key;
          const color = PALETTE[i % PALETTE.length];
          return (
            <g key={d.key} className="cursor-pointer outline-none" role="button" tabIndex={0}
              aria-label={`${d.label}：${num(d.x)} 款，中位好评 ${d.y.toFixed(0)}%，累计 ${num(d.r)} 条评测`}
              onPointerEnter={() => setH(d)} onFocus={() => setH(d)} onBlur={() => setH(null)} onClick={() => onPick?.(d)}
              onKeyDown={(e) => { if ((e.key === "Enter" || e.key === " ") && onPick) { e.preventDefault(); onPick(d); } }}>
              <circle cx={X(d.x)} cy={Y(d.y)} r={radius(d)} fill={color} fillOpacity={active ? 0.82 : 0.42}
                stroke={active ? "var(--fg)" : "var(--panel)"} strokeWidth={active ? 2 : 1.5} style={{ transition: "fill-opacity .14s, r .14s" }} />
              <title>{d.label} · {num(d.x)} 款 · 中位好评 {d.y.toFixed(0)}% · {num(d.r)} 条评测</title>
            </g>
          );
        })}
        <text x={w - R} y={height - 4} textAnchor="end" fontSize="11.5" fill="var(--faint)">{xLabel} →</text>
        <text x={2} y={11} fontSize="11.5" fill="var(--faint)">↑ {yLabel}</text>
      </svg>
      {h && (
        <FollowTip x={at.x} y={at.y} width={w} height={height}>
          <b className="block max-w-[220px] truncate">{h.label}</b>
          <div className="mt-0.5 text-mute">{num(h.x)} 款 · 中位好评 {h.y.toFixed(0)}%</div>
          <div className="text-faint">累计 {num(h.r)} 条评测</div>
          {onPick && <div className="mt-0.5 text-[11.5px] text-accent">点击查看该类型 →</div>}
        </FollowTip>
      )}
      <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[11.5px] text-mute" aria-label="游戏数量最多的类型">
        {data.slice(0, 8).map((d, i) => <span key={d.key} className="inline-flex max-w-full items-center gap-1"><i className="size-2 shrink-0 rounded-full" style={{ background: PALETTE[i % PALETTE.length] }} /><span className="max-w-[150px] truncate">{d.label}</span></span>)}
        {data.length > 8 && <span className="text-faint">其余类型可指向气泡查看</span>}
      </div>
    </div>
  );
}

export function Heat({ cells, cols, rowLabels, colLabel, size }: { cells: { r: number; c: number; v: number; title: string }[]; cols: number; rowLabels: string[]; colLabel?: (c: number) => string; size?: number }) {
  const max = Math.max(1, ...cells.map((c) => c.v));
  const map = useMemo(() => new Map(cells.map((c) => [c.r * 100 + c.c, c])), [cells]);
  return (
    <div className="no-bar overflow-x-auto">
      <div className="grid w-full gap-[2px] text-[12px] text-faint" style={{ gridTemplateColumns: `30px repeat(${cols}, minmax(${size ?? 10}px, 1fr))` }}>
        {rowLabels.map((label, r) => (
          <div key={r} className="contents">
            <span className="leading-[14px]">{label}</span>
            {Array.from({ length: cols }, (_, c) => {
              const x = map.get(r * 100 + c);
              return <span key={c} title={x?.title} className="h-[14px] rounded-[3px]" style={{ background: x ? `color-mix(in srgb, var(--accent) ${12 + (x.v / max) * 88}%, var(--raise))` : "var(--raise)" }} />;
            })}
          </div>
        ))}
        {colLabel && <><span />{Array.from({ length: cols }, (_, c) => <span key={c} className="whitespace-nowrap">{colLabel(c)}</span>)}</>}
      </div>
    </div>
  );
}

/** 名次变化图：每个时间点按在线人数排名；右侧固定留白写全名 */
export function BumpChart({ series, onPick, height = 300 }: { series: { id: number; name: string; data: Pt[] }[]; onPick: (id: number) => void; height?: number }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const [hot, setHot] = useState<number | null>(null);
  const times = [...new Set(series.flatMap((s) => s.data.map((p) => p[0])))].sort((a, b) => a - b);
  const step = Math.max(1, Math.ceil(times.length / 24));
  const ts = times.filter((_, i) => (times.length - 1 - i) % step === 0);
  const ranks = new Map<number, (number | null)[]>(series.map((s) => [s.id, []]));
  const cursor = series.map(() => 0);
  for (const t of ts) {
    const vals = series.map((s, k) => {
      while (cursor[k] + 1 < s.data.length && s.data[cursor[k] + 1][0] <= t) cursor[k]++;
      const p = s.data[cursor[k]];
      return { id: s.id, v: p && p[0] <= t ? p[1] : null };
    });
    const order = vals.filter((x) => x.v != null).sort((a, b) => b.v! - a.v!);
    for (const x of vals) ranks.get(x.id)!.push(x.v == null ? null : order.findIndex((o) => o.id === x.id) + 1);
  }
  const label = Math.min(200, Math.max(110, w * 0.3));
  const n = series.length || 1;
  const X = (i: number) => 14 + (i / Math.max(1, ts.length - 1)) * (w - label - 26);
  const Y = (r: number) => 12 + ((r - 1) / Math.max(1, n - 1)) * (height - 40);
  const fmtT = (t: number) => new Date(t * 1000).toLocaleString("zh-CN", { timeZone: "Asia/Shanghai", hour12: false, month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
  if (ts.length < 2) return <div ref={ref} style={{ height }} className="grid place-items-center px-4 text-center text-faint">云端采样满两个时间点后，这里会显示名次升降</div>;
  return (
    <div ref={ref} className="min-w-0 select-none">
      <svg width={w} height={height} className="block" onMouseLeave={() => setHot(null)}>
        {series.map((s, k) => {
          const r = ranks.get(s.id)!;
          const last = r[r.length - 1];
          let d = "";
          r.forEach((v, i) => {
            if (v == null) return;
            if (!d) d = `M${X(i)},${Y(v)}`;
            else { const mx = (X(i - 1) + X(i)) / 2; d += `C${mx},${Y(r[i - 1] ?? v)} ${mx},${Y(v)} ${X(i)},${Y(v)}`; }
          });
          const color = PALETTE[k % PALETTE.length];
          const dim = hot != null && hot !== s.id;
          return (
            <g key={s.id} opacity={dim ? 0.15 : 1} onMouseEnter={() => setHot(s.id)} onClick={() => onPick(s.id)} style={{ cursor: "pointer", transition: "opacity .2s" }}>
              <path d={d} fill="none" stroke="transparent" strokeWidth="12" />
              <path d={d} fill="none" stroke={color} strokeWidth={hot === s.id ? 3.5 : 2} />
              {last != null && <>
                <circle cx={X(ts.length - 1)} cy={Y(last)} r="4" fill={color} />
                <foreignObject x={w - label - 4} y={Y(last) - 10} width={label + 4} height={20}>
                  <div className="truncate text-[12.5px] leading-5" title={s.name}><b className="num mr-1" style={{ color }}>{last}</b>{s.name}</div>
                </foreignObject>
              </>}
            </g>
          );
        })}
        <text x={8} y={height - 4} fontSize="12" fill="var(--faint)">{fmtT(ts[0])}</text>
        <text x={w - label - 12} y={height - 4} fontSize="12" fill="var(--faint)" textAnchor="end">{fmtT(ts[ts.length - 1])}</text>
      </svg>
    </div>
  );
}

export interface Cell { key: string; label: string; value: number; sub: string; color: string }
/** 矩形树图：面积 = 数量，颜色 = 指标 */
export function Treemap({ data, height = 320, onPick }: { data: Cell[]; height?: number; onPick?: (c: Cell) => void }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const boxes: (Cell & { x: number; y: number; w: number; h: number })[] = [];
  const split = (list: Cell[], x: number, y: number, bw: number, bh: number) => {
    if (!list.length) return;
    if (list.length === 1) { boxes.push({ ...list[0], x, y, w: bw, h: bh }); return; }
    const total = list.reduce((a, c) => a + c.value, 0);
    let acc = 0, i = 0;
    while (i < list.length - 1 && acc + list[i].value / 2 < total / 2) acc += list[i++].value;
    if (!i) acc = list[i++].value;
    const k = acc / total;
    if (bw >= bh) { split(list.slice(0, i), x, y, bw * k, bh); split(list.slice(i), x + bw * k, y, bw * (1 - k), bh); }
    else { split(list.slice(0, i), x, y, bw, bh * k); split(list.slice(i), x, y + bh * k, bw, bh * (1 - k)); }
  };
  split([...data].filter((d) => Number.isFinite(d.value) && d.value > 0).sort((a, b) => b.value - a.value), 0, 0, w, height);
  return (
    <div ref={ref} className="relative min-w-0 overflow-hidden rounded-lg" style={{ height }} role="group" aria-label="游戏类型矩形版图；面积代表数量，颜色代表指标">
      {boxes.map((b) => {
        const showSub = b.w >= 112 && b.h >= 52;
        const showName = b.w >= 58 && b.h >= 28;
        return <button key={b.key} type="button" onClick={() => onPick?.(b)} title={`${b.label} · ${b.sub}`} aria-label={`${b.label}：${b.sub}`}
          className="absolute flex min-w-0 flex-col justify-center overflow-hidden rounded-[5px] border border-[var(--panel)]/80 px-1.5 text-left text-white transition-[filter,box-shadow] hover:z-10 hover:brightness-110 hover:shadow-lg focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-accent"
          style={{ left: b.x, top: b.y, width: b.w, height: b.h, background: b.color }}>
          {showName && <span className="block truncate text-[11px] font-bold leading-tight sm:text-[12px]">{b.label}</span>}
          {showSub && <span className="num mt-0.5 block truncate text-[10.5px] leading-tight opacity-85">{b.sub}</span>}
        </button>;
      })}
      {!boxes.length && <div className="grid h-full place-items-center text-sm text-faint">暂无可展示的类型</div>}
    </div>
  );
}

export interface Peer { id: number; name: string; price: number; pct: number; count: number }
/**
 * 同类定位：横轴价格（平方根刻度，0 = 免费）、纵轴好评率、圆面积 = 评测数；本作高亮。
 * 悬浮卡片跟随指针移动，并按容器边界收拢；十字辅助线 + 中位参考线帮助判断位置。
 */
export function PeerScatter({ data, current, height = 300, onPick }: { data: Peer[]; current: number; height?: number; onPick: (id: number) => void }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const [h, setH] = useState<Peer | null>(null);
  const [at, setAt] = useState({ x: 0, y: 0 });
  const me = data.find((d) => d.id === current);
  const L = 40, R = 16, T = 14, B = 30;
  const prices = data.map((d) => d.price).filter((p) => p >= 0).sort((a, b) => a - b);
  const cap = Math.max(1000, prices[Math.floor(prices.length * 0.97)] ?? 0, me?.price ?? 0);
  const loRaw = data.length ? Math.min(...data.map((d) => d.pct)) : 0;
  const lo = Math.max(0, Math.min(60, Math.floor((loRaw - 3) / 10) * 10));
  const hi = 100;
  const rm = Math.max(1, ...data.map((d) => d.count));
  const X = (p: number) => L + Math.sqrt(clamp(p, 0, cap) / cap) * (Math.max(1, w) - L - R);
  const Y = (p: number) => T + (1 - (p - lo) / (hi - lo || 1)) * (height - T - B);
  const radius = (d: Peer) => (d.id === current ? 4.5 : 3) + Math.sqrt(d.count / rm) * 15;
  const px = (k: number) => cap * k;
  const ticks = [0, 0.04, 0.16, 0.36, 0.64, 1];
  const dividend = (v: number) => (me && v !== me.id ? v - me.price : 0);
  // 参考线：同类中位价格 / 中位好评
  const medPrice = prices.length ? prices[prices.length >> 1] : 0;
  const medPct = data.length ? [...data.map((d) => d.pct)].sort((a, b) => a - b)[data.length >> 1] : 0;
  const ordered = [...data].sort((a, b) => Number(a.id === current) - Number(b.id === current) || b.count - a.count);
  if (!data.length) return <div ref={ref} style={{ height }} className="grid place-items-center text-center text-faint">同类样本还不够画出定位图</div>;
  return (
    <div ref={ref} className="relative min-w-0 select-none" style={{ height }}>
      <svg width={w} height={height} className="block touch-pan-y"
        onPointerMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); setAt({ x: e.clientX - r.left, y: e.clientY - r.top }); }}
        onPointerLeave={() => setH(null)}>
        {[0, 1, 2, 3, 4].map((i) => {
          const v = lo + ((hi - lo) * i) / 4;
          return <g key={i}><line x1={L} x2={w - R} y1={Y(v)} y2={Y(v)} stroke="var(--line)" /><text x={L - 7} y={Y(v) + 4} fontSize="11.5" textAnchor="end" fill="var(--faint)">{v.toFixed(0)}%</text></g>;
        })}
        {ticks.map((k) => (
          <text key={k} x={X(px(k))} y={height - 12} fontSize="11.5" fill="var(--faint)" textAnchor={k === 0 ? "start" : k === 1 ? "end" : "middle"}>{k === 0 ? "免费" : `¥${Math.round(px(k) / 100)}`}</text>
        ))}
        {h && h.id !== current && (
          <>
            <line x1={X(h.price)} x2={X(h.price)} y1={T} y2={height - B} stroke="var(--accent)" strokeDasharray="3 3" opacity=".45" />
            <line x1={L} x2={w - R} y1={Y(h.pct)} y2={Y(h.pct)} stroke="var(--accent)" strokeDasharray="3 3" opacity=".45" />
          </>
        )}
        {ordered.map((d) => {
          const isMe = d.id === current;
          const on = h?.id === d.id;
          return (
            <g key={d.id} className="cursor-pointer" onPointerEnter={() => setH(d)} onClick={() => !isMe && onPick(d.id)}>
              {on && <circle cx={X(d.price)} cy={Y(d.pct)} r={radius(d) + 5} fill="none" stroke="var(--accent)" strokeWidth="1.5" opacity=".8" />}
              <circle cx={X(d.price)} cy={Y(d.pct)} r={radius(d)}
                fill={isMe ? "var(--warn)" : on ? "var(--accent)" : "var(--accent)"}
                fillOpacity={isMe ? 0.95 : on ? 0.85 : h ? 0.16 : 0.3}
                stroke={isMe ? "var(--fg)" : "none"} strokeWidth={isMe ? 1.5 : 0} />
              {isMe && <text x={X(d.price)} y={Y(d.pct) - radius(d) - 5} fontSize="11.5" textAnchor="middle" fill="var(--warn)" className="pointer-events-none">本作</text>}
            </g>
          );
        })}
        <text x={w - R} y={height - 1} textAnchor="end" fontSize="11.5" fill="var(--faint)">价格 →</text>
        <text x={L - 34} y={T + 2} fontSize="11.5" fill="var(--faint)">好评率</text>
      </svg>
      <div className="pointer-events-none absolute right-1 top-0 flex items-center gap-2 text-[11.5px] text-faint">
        <span className="flex items-center gap-1"><i className="h-2 w-2 rounded-full" style={{ background: "var(--warn)" }} />本作</span>
        <span>同类中位 ¥{(medPrice / 100).toFixed(0)} / {medPct.toFixed(0)}%</span>
      </div>
      {h && (
        <FollowTip x={at.x} y={at.y} width={w} height={height}>
          <b className="block max-w-[220px] truncate">{h.name}{h.id === current ? "（本作）" : ""}</b>
          <div className="mt-0.5 flex gap-2.5 text-mute">
            <span className="num">{h.price < 0 ? "国区无售" : h.price === 0 ? "免费" : `¥${(h.price / 100).toFixed(h.price % 100 ? 2 : 0)}`}</span>
            <span className="num">好评 {h.pct}%</span>
            <span className="num">{num(h.count)} 评测</span>
          </div>
          {h.id !== current && me && (
            <div className="mt-0.5 text-[11.5px] text-faint">
              {h.pct - me.pct > 0 ? `口碑高 ${(h.pct - me.pct).toFixed(1)} 个点` : h.pct === me.pct ? "口碑相同" : `口碑低 ${(me.pct - h.pct).toFixed(1)} 个点`}
              {" · "}
              {dividend(h.price) === 0 ? "同价位" : h.price < 0 || me.price < 0 ? "价格不可比" : dividend(h.price) < 0 ? `便宜 ¥${Math.abs(dividend(h.price) / 100).toFixed(0)}` : `贵 ¥${(dividend(h.price) / 100).toFixed(0)}`}
            </div>
          )}
          {h.id !== current && <div className="mt-1 text-[11.5px] text-accent">点击查看这款游戏 →</div>}
        </FollowTip>
      )}
    </div>
  );
}

/** 雷达图：多个指标按 0–100 归一化后对比，悬停图例可高亮 */
export function Radar({ axes, series, height = 300 }: { axes: string[]; series: { name: string; values: number[]; color: string }[]; height?: number }) {
  const [hot, setHot] = useState<string | null>(null);
  const s = Math.min(height, 300);
  const c = s / 2;
  const R = c - 34;
  const at = (i: number, v: number) => {
    const a = (Math.PI * 2 * i) / (axes.length || 1) - Math.PI / 2;
    return [c + Math.cos(a) * R * v, c + Math.sin(a) * R * v] as const;
  };
  return (
    <div className="flex min-w-0 flex-col items-center gap-1">
      <svg width={s} height={s} role="img" aria-label="指标雷达图">
        {[0.25, 0.5, 0.75, 1].map((k) => (
          <polygon key={k} points={axes.map((_, i) => at(i, k).join(",")).join(" ")} fill="none" stroke="var(--line)" />
        ))}
        {axes.map((a, i) => {
          const [x, y] = at(i, 1.2);
          const [lx, ly] = at(i, 1);
          return (
            <g key={a}>
              <line x1={c} y1={c} x2={lx} y2={ly} stroke="var(--line)" />
              <text x={x} y={y + 4} textAnchor="middle" fontSize="11.5" fill="var(--faint)">{a}</text>
            </g>
          );
        })}
        {series.map((sr) => (
          <g key={sr.name} opacity={hot && hot !== sr.name ? 0.2 : 1} style={{ transition: "opacity .2s" }}>
            <polygon points={sr.values.map((v, i) => at(i, clamp(v / 100, 0.02, 1)).join(",")).join(" ")}
              fill={sr.color} fillOpacity={hot === sr.name ? 0.3 : 0.12} stroke={sr.color} strokeWidth="1.8" strokeLinejoin="round" />
            {sr.values.map((v, i) => { const [x, y] = at(i, clamp(v / 100, 0.02, 1)); return <circle key={i} cx={x} cy={y} r="2.6" fill={sr.color} />; })}
          </g>
        ))}
      </svg>
      <div className="flex flex-wrap justify-center gap-x-3 gap-y-1">
        {series.map((sr) => (
          <button key={sr.name} className="flex max-w-[150px] items-center gap-1.5 text-[12.5px] text-mute hover:text-fg" onPointerEnter={() => setHot(sr.name)} onPointerLeave={() => setHot(null)}>
            <i className="h-2 w-2 shrink-0 rounded-full" style={{ background: sr.color }} />
            <span className="truncate">{sr.name}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
