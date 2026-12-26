import { useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { cn, num } from "../lib/util";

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
        <svg width={w} height={height} className="block touch-pan-y"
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
        <div className="pointer-events-none absolute top-2 z-10 rounded-lg border border-line bg-bg/95 px-2.5 py-1.5 text-[13px] shadow-xl" style={hx > w / 2 ? { right: w - hx + 12 } : { left: hx + 12 }}>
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
/** 气泡图：x 游戏数量（对数）、y 好评率、面积 = 总评测数 */
export function Bubbles({ data, height = 330, onPick, xLabel, yLabel }: { data: Dot[]; height?: number; onPick?: (d: Dot) => void; xLabel: string; yLabel: string }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const [h, setH] = useState<Dot | null>(null);
  const lx = data.map((d) => Math.log10(Math.max(1, d.x)));
  const x0 = Math.min(...lx), x1 = Math.max(...lx);
  const y0 = Math.floor(Math.min(...data.map((d) => d.y)) - 2), y1 = Math.ceil(Math.max(...data.map((d) => d.y)) + 2);
  const rm = Math.max(...data.map((d) => d.r), 1);
  const X = (x: number) => 46 + ((Math.log10(Math.max(1, x)) - x0) / (x1 - x0 || 1)) * (w - 72);
  const Y = (y: number) => 16 + (1 - (y - y0) / (y1 - y0 || 1)) * (height - 46);
  return (
    <div ref={ref} className="relative">
      <svg width={w} height={height} className="block">
        {[0, 1, 2, 3, 4].map((i) => {
          const v = y0 + ((y1 - y0) * i) / 4;
          return <g key={i}><line x1="40" x2={w} y1={Y(v)} y2={Y(v)} stroke="var(--line)" /><text x="34" y={Y(v) + 4} fontSize="12" fill="var(--faint)" textAnchor="end">{v.toFixed(0)}%</text></g>;
        })}
        {data.map((d, i) => (
          <g key={d.key} onMouseEnter={() => setH(d)} onMouseLeave={() => setH(null)} onClick={() => onPick?.(d)} className="cursor-pointer">
            <circle cx={X(d.x)} cy={Y(d.y)} r={5 + Math.sqrt(d.r / rm) * 22} fill={PALETTE[i % PALETTE.length]} fillOpacity={h?.key === d.key ? 0.85 : 0.35} stroke={PALETTE[i % PALETTE.length]} />
            {(w > 640 ? i < 22 : i < 8) && <text x={X(d.x)} y={Y(d.y) + 4} fontSize="12" textAnchor="middle" fill="var(--fg)" className="pointer-events-none">{d.label}</text>}
          </g>
        ))}
        <text x={w - 4} y={height - 6} textAnchor="end" fontSize="12" fill="var(--faint)">{xLabel} →</text>
        <text x="2" y="11" fontSize="12" fill="var(--faint)">↑ {yLabel}</text>
      </svg>
      {h && <div className="pointer-events-none absolute left-12 top-2 rounded-lg border border-line bg-bg/95 px-2.5 py-1.5 text-[13px]"><b>{h.label}</b><div className="text-mute">{num(h.x)} 款 · 中位好评 {h.y.toFixed(0)}% · 累计 {num(h.r)} 评测</div></div>}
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
  split([...data].sort((a, b) => b.value - a.value), 0, 0, w, height);
  return (
    <div ref={ref} className="relative min-w-0" style={{ height }}>
      {boxes.map((b) => (
        <button key={b.key} onClick={() => onPick?.(b)} title={`${b.label} · ${b.sub}`}
          className="absolute overflow-hidden rounded-[4px] border-2 border-[var(--panel)] p-1 text-left text-white hover:brightness-125"
          style={{ left: b.x, top: b.y, width: b.w, height: b.h, background: b.color }}>
          {b.w > 46 && b.h > 22 && <div className="truncate text-[12.5px] font-bold leading-tight">{b.label}</div>}
          {b.w > 70 && b.h > 40 && <div className="num truncate text-[12px] opacity-80">{b.sub}</div>}
        </button>
      ))}
    </div>
  );
}

export interface Peer { id: number; name: string; price: number; pct: number; count: number }
/** 同类定位：横轴价格，纵轴好评率，圆点大小 = 评测数；当前游戏高亮 */
export function PeerScatter({ data, current, height = 300, onPick }: { data: Peer[]; current: number; height?: number; onPick: (id: number) => void }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const [h, setH] = useState<Peer | null>(null);
  const prices = data.map((d) => d.price).sort((a, b) => a - b);
  const cap = Math.max(5000, prices[Math.floor(prices.length * 0.97)] ?? 0, data.find((d) => d.id === current)?.price ?? 0);
  const lo = Math.max(0, Math.floor((Math.min(...data.map((d) => d.pct)) - 3) / 10) * 10);
  const rm = Math.max(1, ...data.map((d) => d.count));
  const X = (p: number) => 40 + Math.sqrt(Math.min(p, cap) / cap) * (w - 56);
  const Y = (p: number) => 10 + (1 - (p - lo) / (100 - lo || 1)) * (height - 36);
  const ordered = [...data].sort((a, b) => Number(a.id === current) - Number(b.id === current) || b.count - a.count);
  return (
    <div ref={ref} className="relative min-w-0">
      <svg width={w} height={height} className="block" onMouseLeave={() => setH(null)}>
        {[0, 1, 2, 3, 4].map((i) => { const v = lo + ((100 - lo) * i) / 4; return <g key={i}><line x1="36" x2={w} y1={Y(v)} y2={Y(v)} stroke="var(--line)" /><text x="32" y={Y(v) + 4} fontSize="12" textAnchor="end" fill="var(--faint)">{v.toFixed(0)}%</text></g>; })}
        {[0, 0.05, 0.2, 0.45, 1].map((k) => <text key={k} x={X(cap * k)} y={height - 6} fontSize="12" fill="var(--faint)" textAnchor={k === 0 ? "start" : k === 1 ? "end" : "middle"}>{k === 0 ? "免费" : `¥${Math.round((cap * k) / 100)}`}</text>)}
        {ordered.map((d) => {
          const me = d.id === current;
          return <circle key={d.id} cx={X(d.price)} cy={Y(d.pct)} r={(me ? 5 : 3) + Math.sqrt(d.count / rm) * 14} fill={me ? "var(--warn)" : "var(--accent)"} fillOpacity={me ? 0.95 : h?.id === d.id ? 0.8 : 0.3} stroke={me ? "#fff" : "none"} strokeWidth={2} className="cursor-pointer" onMouseEnter={() => setH(d)} onClick={() => onPick(d.id)} />;
        })}
      </svg>
      {h && <div className="pointer-events-none absolute left-10 top-1 max-w-[80%] rounded-md border border-line bg-bg/95 px-2 py-1 text-[12.5px]"><b>{h.name}</b><div className="text-mute">¥{(h.price / 100).toFixed(0)} · 好评 {h.pct}% · {num(h.count)} 评测</div></div>}
    </div>
  );
}
