"use client";
import { Download, RotateCcw, Table2 } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { cn, downloadFile, num, toast } from "../lib/util";

export const COLORS = ["var(--c1)", "var(--c2)", "var(--c3)", "var(--c4)", "var(--c5)", "var(--c6)"];
type Point = [number, number];
export interface Series {
  name: string;
  data: Point[];
  color?: string;
  dashed?: boolean;
}

/** 测量容器宽度；首帧给出 0，调用方据此渲染占位，避免错误尺寸 */
export function useWidth() {
  const [w, setW] = useState(0);
  const ro = useRef<ResizeObserver | null>(null);
  const ref = useCallback((el: HTMLDivElement | null) => {
    ro.current?.disconnect();
    if (!el) return;
    setW(el.clientWidth);
    ro.current = new ResizeObserver(([e]) => setW(Math.floor(e.contentRect.width)));
    ro.current.observe(el);
  }, []);
  return [ref, w] as const;
}

export function ChartEmpty({ height, text = "暂无数据" }: { height: number; text?: string }) {
  return (
    <div className="grid place-items-center rounded-xl border border-dashed border-line px-4 text-center text-xs text-faint" style={{ minHeight: height }}>
      {text}
    </div>
  );
}

function exportPNG(svg: SVGSVGElement, name: string) {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  const css = getComputedStyle(document.documentElement);
  const w = svg.clientWidth, h = svg.clientHeight;
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  clone.setAttribute("width", String(w));
  clone.setAttribute("height", String(h));
  const src = new XMLSerializer().serializeToString(clone).replace(/var\((--[\w-]+)\)/g, (_, v) => css.getPropertyValue(v).trim());
  const img = new Image();
  img.onload = () => {
    const c = document.createElement("canvas");
    c.width = (w + 32) * 2;
    c.height = (h + 48) * 2;
    const g = c.getContext("2d")!;
    g.scale(2, 2);
    g.fillStyle = css.getPropertyValue("--surface");
    g.fillRect(0, 0, w + 32, h + 48);
    g.drawImage(img, 16, 12);
    g.fillStyle = css.getPropertyValue("--faint");
    g.font = "11px sans-serif";
    g.fillText(`PlayPulse · ${name} · ${new Date().toISOString().slice(0, 10)}`, 16, h + 36);
    c.toBlob((b) => b && downloadFile(name + ".png", b));
    toast("图表已导出为 PNG");
  };
  img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(src);
}

const timeLabel = (t: number, span: number) => {
  const d = new Date(t * 1000);
  const md = `${d.getMonth() + 1}/${d.getDate()}`;
  const hm = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  if (span < 86400 * 2) return hm;
  if (span < 86400 * 8) return `${md} ${hm}`;
  if (span < 86400 * 400) return md;
  return `${d.getFullYear()}/${d.getMonth() + 1}`;
};

/** 好看的刻度 */
function ticks(lo: number, hi: number, n = 4) {
  const span = hi - lo || 1;
  const raw = span / n;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-6; v += step) out.push(Math.round(v * 1e6) / 1e6);
  return out;
}

/** 单调三次插值：平滑但不过冲 */
function smoothPath(p: [number, number][]) {
  if (p.length < 3) return p.map((q, i) => `${i ? "L" : "M"}${q[0]},${q[1]}`).join("");
  const n = p.length, dx: number[] = [], m: number[] = [], t: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    dx[i] = p[i + 1][0] - p[i][0] || 1e-6;
    m[i] = (p[i + 1][1] - p[i][1]) / dx[i];
  }
  t[0] = m[0];
  t[n - 1] = m[n - 2];
  for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (!m[i]) {
      t[i] = t[i + 1] = 0;
      continue;
    }
    const a = t[i] / m[i], b = t[i + 1] / m[i], s = a * a + b * b;
    if (s > 9) {
      const k = 3 / Math.sqrt(s);
      t[i] = k * a * m[i];
      t[i + 1] = k * b * m[i];
    }
  }
  let d = `M${p[0][0]},${p[0][1]}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3;
    d += `C${p[i][0] + h},${p[i][1] + t[i] * h} ${p[i + 1][0] - h},${p[i + 1][1] - t[i + 1] * h} ${p[i + 1][0]},${p[i + 1][1]}`;
  }
  return d;
}

/** 点太多时按像素抽样（保留极值） */
function thin(d: Point[], max: number) {
  if (d.length <= max) return d;
  const size = Math.ceil((d.length / max) * 2);
  const out: Point[] = [d[0]];
  for (let i = 1; i < d.length - 1; i += size) {
    const chunk = d.slice(i, Math.min(i + size, d.length - 1));
    let lo = chunk[0], hi = chunk[0];
    for (const c of chunk) {
      if (c[1] < lo[1]) lo = c;
      if (c[1] > hi[1]) hi = c;
    }
    out.push(...(lo === hi ? [lo] : lo[0] < hi[0] ? [lo, hi] : [hi, lo]));
  }
  out.push(d[d.length - 1]);
  return out;
}

function nearest(d: Point[], t: number) {
  let lo = 0, hi = d.length - 1;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (d[m][0] < t) lo = m + 1;
    else hi = m;
  }
  return lo > 0 && t - d[lo - 1][0] < d[lo][0] - t ? d[lo - 1] : d[lo];
}

const RANGES: [string, number][] = [["24H", 1], ["3天", 3], ["7天", 7], ["30天", 30], ["1年", 365], ["全部", 0]];

export function LineChart({
  series, height = 300, format = num, step, ranges, name = "chart", markers = [], zero, xFormat, normalizable, area = true, live = false,
}: {
  series: Series[];
  live?: boolean;
  height?: number;
  format?: (v: number) => string;
  step?: boolean;
  ranges?: boolean;
  name?: string;
  markers?: [number, string][];
  zero?: boolean;
  xFormat?: (x: number) => string;
  normalizable?: boolean;
  area?: boolean;
}) {
  const [ref, w] = useWidth();
  const svg = useRef<SVGSVGElement>(null);
  const gid = useId().replace(/:/g, "");
  const [range, setRange] = useState(0);
  const [zoom, setZoom] = useState<[number, number] | null>(null);
  const [drag, setDrag] = useState<[number, number] | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const [off, setOff] = useState<string[]>([]);
  const [norm, setNorm] = useState(false);

  const named = series.map((s, i) => ({ ...s, color: s.color ?? COLORS[i % COLORS.length] }));
  let maxT = -Infinity, minT = Infinity;
  for (const s of named) if (s.data.length) {
    maxT = Math.max(maxT, s.data[s.data.length - 1][0]);
    minT = Math.min(minT, s.data[0][0]);
  }
  const lowT = zoom ? zoom[0] : range ? maxT - range * 86400 : -Infinity;
  const highT = zoom ? zoom[1] : Infinity;
  const view = named
    .filter((s) => !off.includes(s.name))
    .map((s) => {
      let data = s.data.filter((p) => p[0] >= lowT && p[0] <= highT);
      if (norm && data.length) {
        const peak = Math.max(...data.map((p) => p[1])) || 1;
        data = data.map((p) => [p[0], (p[1] / peak) * 100]);
      }
      return { ...s, data };
    })
    .filter((s) => s.data.length);
  const fmt = norm ? (v: number) => `${v.toFixed(0)}%` : format;

  let x0 = Infinity, x1 = -Infinity, lo = Infinity, hi = -Infinity;
  for (const s of view) for (const [t, v] of s.data) {
    if (t < x0) x0 = t;
    if (t > x1) x1 = t;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  if (lo === hi) {
    lo = lo > 0 ? lo * 0.9 : lo - 1;
    hi = hi > 0 ? hi * 1.1 : hi + 1;
  }
  const floor = lo >= 0;
  if (zero) lo = Math.min(0, lo);
  else lo -= (hi - lo) * 0.12;
  if (floor) lo = Math.max(0, lo);
  hi += (hi - lo) * 0.08;

  const pad = { l: 56, r: 12, t: 12, b: 26 };
  const iw = Math.max(10, w - pad.l - pad.r), ih = height - pad.t - pad.b;
  const X = (t: number) => pad.l + (x1 === x0 ? iw / 2 : ((t - x0) / (x1 - x0)) * iw);
  const Y = (v: number) => pad.t + (1 - (v - lo) / (hi - lo || 1)) * ih;
  const xf = xFormat ?? ((t: number) => timeLabel(t, x1 - x0));
  const toT = (e: MouseEvent | PointerEvent) => {
    const r = (e.currentTarget as Element).getBoundingClientRect();
    return x0 + Math.max(0, Math.min(1, (e.clientX - r.left - pad.l) / iw)) * (x1 - x0);
  };

  const paths = view.map((s) => {
    const pts = thin(s.data, Math.max(60, iw)).map((p) => [X(p[0]), Y(p[1])] as [number, number]);
    let d: string;
    if (step) d = pts.map((p, i) => (i ? `H${p[0]}V${p[1]}` : `M${p[0]},${p[1]}`)).join("");
    else d = pts.length > 80 ? pts.map((p, i) => `${i ? "L" : "M"}${p[0]},${p[1]}`).join("") : smoothPath(pts);
    return { ...s, d, pts };
  });

  const longest = view.reduce<Point[]>((a, s) => (s.data.length > a.length ? s.data : a), []);
  const hoverT = hover != null && longest.length ? nearest(longest, hover)[0] : null;
  const tips = hoverT == null ? [] : view.map((s) => ({ name: s.name, color: s.color, p: nearest(s.data, hoverT) }));
  const tipX = hoverT == null ? 0 : X(hoverT);
  const tickCount = Math.max(2, Math.min(7, Math.floor(iw / 96)));
  // 自定义 x 轴（年份、第 N 月）取整数等距刻度；时间轴按比例均分
  const xStep = xFormat ? Math.max(1, Math.ceil((x1 - x0) / (tickCount - 1))) : (x1 - x0) / (tickCount - 1);
  const xticks = !w || !view.length ? [] : xFormat
    ? Array.from({ length: Math.floor((x1 - x0) / xStep) + 1 }, (_, i) => x0 + i * xStep)
    : x1 === x0 ? [x0] : Array.from({ length: tickCount }, (_, i) => x0 + i * xStep);

  return (
    <div>
      <div className="mb-2 flex min-h-8 flex-wrap items-center gap-x-3 gap-y-1">
        {named.length > 1 &&
          named.map((s) => (
            <button
              key={s.name}
              className={cn("flex max-w-56 items-center gap-1.5 text-xs transition-opacity", off.includes(s.name) && "opacity-35")}
              onClick={() => setOff((o) => (o.includes(s.name) ? o.filter((x) => x !== s.name) : [...o, s.name]))}
              title="点击显示 / 隐藏"
              aria-pressed={!off.includes(s.name)}
            >
              <i className="h-0.5 w-3.5 shrink-0 rounded-full" style={{ background: s.color }} />
              <span className="truncate">{s.name}</span>
            </button>
          ))}
        <div className="ml-auto flex items-center gap-1">
          {zoom && (
            <button className="seg-btn text-accent" onClick={() => setZoom(null)}>
              <RotateCcw size={12} />
              还原缩放
            </button>
          )}
          {ranges && (
            <div className="seg">
              {RANGES.filter(([, d]) => !d || maxT - minT > d * 86400 * 0.6).map(([label, d]) => (
                <button key={label} className={cn("seg-btn", !zoom && range === d && "on")} onClick={() => { setRange(d); setZoom(null); }}>
                  {label}
                </button>
              ))}
            </div>
          )}
          {normalizable && (
            <button className={cn("seg-btn border border-line", norm && "text-accent")} onClick={() => setNorm((v) => !v)} title="按各自峰值归一化，便于比较走势">
              归一化
            </button>
          )}
          <button className={cn("icon-btn", table && "text-accent")} onClick={() => setTable((v) => !v)} aria-label="数据表" title="数据表">
            <Table2 size={15} />
          </button>
          <button className="icon-btn" onClick={() => svg.current && exportPNG(svg.current, name)} aria-label="导出 PNG" title="导出 PNG">
            <Download size={15} />
          </button>
        </div>
      </div>

      {table ? (
        <div className="overflow-auto rounded-xl border border-line" style={{ height }}>
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-surface">
              <tr>
                <th className="px-3 py-2 text-left font-medium text-mute">时间</th>
                {view.map((s) => <th key={s.name} className="px-3 py-2 text-right font-medium text-mute">{s.name}</th>)}
              </tr>
            </thead>
            <tbody>
              {longest.slice(-200).reverse().map(([t]) => (
                <tr key={t} className="border-t border-line">
                  <td className="px-3 py-1.5">{xFormat ? xFormat(t) : new Date(t * 1000).toLocaleString("zh-CN")}</td>
                  {view.map((s) => <td key={s.name} className="px-3 py-1.5 text-right">{fmt(nearest(s.data, t)[1])}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div ref={ref} className="relative w-full" style={{ height }}>
          {!view.length ? (
            <ChartEmpty height={height} />
          ) : w > 0 && (
            <>
              <svg
                ref={svg}
                width={w}
                height={height}
                className="block select-none touch-pan-y"
                role="img"
                aria-label={`${name} 折线图`}
                onPointerMove={(e) => {
                  const t = toT(e);
                  setHover(t);
                  if (drag) setDrag([drag[0], t]);
                }}
                onPointerDown={(e) => e.pointerType === "mouse" && setDrag([toT(e), toT(e)])}
                onPointerUp={() => {
                  if (drag && Math.abs(drag[1] - drag[0]) > (x1 - x0) * 0.04) {
                    setZoom([Math.min(...drag), Math.max(...drag)]);
                  }
                  setDrag(null);
                }}
                onPointerLeave={() => { setHover(null); setDrag(null); }}
                onDoubleClick={() => setZoom(null)}
              >
                <defs>
                  {paths.map((s, i) => (
                    <linearGradient key={i} id={`${gid}-${i}`} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0" style={{ stopColor: s.color, stopOpacity: view.length > 2 ? 0.05 : 0.16 }} />
                      <stop offset="1" style={{ stopColor: s.color, stopOpacity: 0 }} />
                    </linearGradient>
                  ))}
                </defs>
                {ticks(lo, hi).map((v) => (
                  <g key={v}>
                    <line x1={pad.l} x2={w - pad.r} y1={Y(v)} y2={Y(v)} stroke="var(--grid)" strokeWidth={1} />
                    <text x={pad.l - 8} y={Y(v) + 3.5} textAnchor="end" fontSize={11} fill="var(--faint)">{fmt(v)}</text>
                  </g>
                ))}
                {xticks.map((t, i) => (
                  <text key={i} x={X(t)} y={height - 8} fontSize={11} fill="var(--faint)" textAnchor={i === 0 ? "start" : X(t) > w - pad.r - 24 ? "end" : "middle"}>
                    {xf(t)}
                  </text>
                ))}
                {markers.filter(([t]) => t >= x0 && t <= x1).map(([t, label], i) => (
                  <g key={i}>
                    <line x1={X(t)} x2={X(t)} y1={pad.t} y2={pad.t + ih} stroke="var(--c3)" strokeWidth={1} strokeDasharray="2 4" opacity={0.55} />
                    <circle cx={X(t)} cy={pad.t + 3} r={3} fill="var(--surface)" stroke="var(--c3)"><title>{label}</title></circle>
                  </g>
                ))}
                {paths.map((s, i) => (
                  <g key={s.name}>
                    {area && !s.dashed && s.pts.length > 1 && (
                      <path d={`${s.d}L${s.pts[s.pts.length - 1][0]},${pad.t + ih}L${s.pts[0][0]},${pad.t + ih}Z`} fill={`url(#${gid}-${i})`} />
                    )}
                    <path d={s.d} fill="none" stroke={s.color} strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" strokeDasharray={s.dashed ? "4 4" : undefined} />
                    {s.pts.length === 1 && <circle cx={s.pts[0][0]} cy={s.pts[0][1]} r={3.5} fill={s.color} />}
                    {live && s.pts.length > 1 && i === 0 && (
                      <g>
                        <circle cx={s.pts[s.pts.length - 1][0]} cy={s.pts[s.pts.length - 1][1]} r={5.5} fill={s.color} opacity={0.22}>
                          <animate attributeName="r" values="3;8;3" dur="2.4s" repeatCount="indefinite" />
                          <animate attributeName="opacity" values="0.3;0.05;0.3" dur="2.4s" repeatCount="indefinite" />
                        </circle>
                        <circle cx={s.pts[s.pts.length - 1][0]} cy={s.pts[s.pts.length - 1][1]} r={2.6} fill={s.color} />
                      </g>
                    )}
                  </g>
                ))}
                {drag && <rect x={X(Math.min(...drag))} y={pad.t} width={Math.abs(X(drag[1]) - X(drag[0]))} height={ih} fill="var(--c1)" opacity={0.1} />}
                {hoverT != null && (
                  <g pointerEvents="none">
                    <line x1={tipX} x2={tipX} y1={pad.t} y2={pad.t + ih} stroke="var(--faint)" strokeWidth={1} opacity={0.6} />
                    {tips.map((t) => <circle key={t.name} cx={X(t.p[0])} cy={Y(t.p[1])} r={3.5} fill="var(--surface)" stroke={t.color} strokeWidth={1.5} />)}
                  </g>
                )}
              </svg>
              {hoverT != null && !drag && (
                <div className="tooltip" style={{ left: tipX > w / 2 ? undefined : tipX + 12, right: tipX > w / 2 ? w - tipX + 12 : undefined, top: 8 }}>
                  <div className="mb-1 text-faint">{xFormat ? xFormat(hoverT) : new Date(hoverT * 1000).toLocaleString("zh-CN", { month: "numeric", day: "numeric", year: x1 - x0 > 86400 * 300 ? "numeric" : undefined, hour: x1 - x0 < 86400 * 40 ? "2-digit" : undefined, minute: x1 - x0 < 86400 * 40 ? "2-digit" : undefined })}</div>
                  {tips.map((t) => (
                    <div key={t.name} className="flex items-center gap-2">
                      <i className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: t.color }} />
                      <span className="max-w-40 truncate text-mute">{t.name}</span>
                      <b className="ml-auto pl-2 font-medium">{fmt(t.p[1])}</b>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

export function Spark({ data, w = 80, h = 26, color, area = false }: { data?: number[]; w?: number; h?: number; color?: string; area?: boolean }) {
  if (!data || data.length < 2) return <span className="inline-block" style={{ width: w, height: h }} />;
  const lo = Math.min(...data), hi = Math.max(...data);
  const pts = data.map((v, i) => [(i / (data.length - 1)) * (w - 2) + 1, h - 2 - ((v - lo) / (hi - lo || 1)) * (h - 4)] as [number, number]);
  const c = color ?? (data[data.length - 1] >= data[0] ? "var(--good)" : "var(--bad)");
  return (
    <svg width={w} height={h} aria-hidden className="shrink-0">
      {area && <path d={`${smoothPath(pts)}L${w - 1},${h}L1,${h}Z`} fill={c} opacity={0.13} />}
      <path d={smoothPath(pts)} fill="none" stroke={c} strokeWidth={1.3} strokeLinecap="round" />
      <circle cx={pts[pts.length - 1][0]} cy={pts[pts.length - 1][1]} r={1.6} fill={c} />
    </svg>
  );
}

export interface Bar {
  label: string;
  value: number;
  on?: boolean;
  color?: string;
  hint?: string;
  onClick?: () => void;
}
export function Bars({ data, height = 220, format = num }: { data: Bar[]; height?: number; format?: (v: number) => string }) {
  const [ref, w] = useWidth();
  const [h, setH] = useState<number | null>(null);
  if (!data.length || data.every((d) => !d.value)) return <ChartEmpty height={height} />;
  const max = Math.max(...data.map((d) => d.value)) || 1;
  const pad = { t: 22, b: 22 };
  const slot = w / data.length;
  const bw = Math.max(3, Math.min(36, slot * 0.56));
  const every = Math.max(1, Math.ceil(44 / (slot || 1)));
  return (
    <div ref={ref} className="relative w-full" style={{ height }}>
      {w > 0 && (
        <svg width={w} height={height} className="block" onMouseLeave={() => setH(null)} role="img" aria-label="柱状图">
          <line x1={0} x2={w} y1={height - pad.b + 0.5} y2={height - pad.b + 0.5} stroke="var(--grid)" />
          {data.map((d, i) => {
            const bh = Math.max(d.value ? 2 : 0, (d.value / max) * (height - pad.t - pad.b));
            const x = i * slot + (slot - bw) / 2;
            const y = height - pad.b - bh;
            const r = Math.min(4, bw / 2, bh);
            return (
              <g key={i} onMouseEnter={() => setH(i)} onClick={d.onClick} className={d.onClick ? "cursor-pointer" : undefined}>
                <rect x={i * slot} y={0} width={slot} height={height} fill="transparent" />
                <path
                  d={`M${x},${height - pad.b}V${y + r}Q${x},${y} ${x + r},${y}H${x + bw - r}Q${x + bw},${y} ${x + bw},${y + r}V${height - pad.b}Z`}
                  fill={d.color ?? "var(--c1)"}
                  opacity={h === i || d.on ? 1 : h == null ? 0.72 : 0.4}
                  className="transition-opacity"
                />
                {(h === i || d.on || (data.length <= 12 && h == null && slot >= 46)) && (
                  <text x={x + bw / 2} y={y - 6} textAnchor="middle" fontSize={11} fill="var(--mute)">{format(d.value)}</text>
                )}
                {(i % every === 0 || h === i) && (
                  <text x={x + bw / 2} y={height - 6} textAnchor="middle" fontSize={11} fill={h === i ? "var(--fg)" : "var(--faint)"}>{d.label}</text>
                )}
                {d.hint && <title>{d.hint}</title>}
              </g>
            );
          })}
        </svg>
      )}
    </div>
  );
}

export function HBars({ data, format = num }: { data: { key?: string | number; label: ReactNode; value: number; color?: string; note?: ReactNode; onClick?: () => void }[]; format?: (v: number) => string }) {
  if (!data.length) return <ChartEmpty height={120} />;
  const max = Math.max(...data.map((d) => Math.abs(d.value))) || 1;
  return (
    <ul className="space-y-2.5">
      {data.map((d, i) => (
        <li key={d.key ?? i}>
          <button className={cn("block w-full text-left", d.onClick ? "group" : "cursor-default")} onClick={d.onClick} tabIndex={d.onClick ? 0 : -1}>
            <div className="mb-1 flex items-baseline justify-between gap-2.5 text-xs">
              <span className={cn("min-w-0 truncate", d.onClick && "group-hover:text-accent")}>{d.label}</span>
              <span className="shrink-0 text-mute">{d.note}<b className="ml-2 font-medium text-fg">{format(d.value)}</b></span>
            </div>
            <div className="h-1 overflow-hidden rounded-full bg-raise">
              <div className="grow-x h-full rounded-full" style={{ width: `${Math.max(1, (Math.abs(d.value) / max) * 100)}%`, background: d.color ?? "var(--c1)" }} />
            </div>
          </button>
        </li>
      ))}
    </ul>
  );
}


/** 半环仪表：用于入手分、好评率这类 0–100 的单个分数 */
export function Gauge({ value, label, sub, size = 148, max = 100, color }: { value: number; label?: string; sub?: string; size?: number; max?: number; color?: string }) {
  const v = Math.max(0, Math.min(max, value));
  const r = size / 2 - 9;
  const C = Math.PI * r;
  const tone = color ?? (v / max >= 0.75 ? "var(--good)" : v / max >= 0.5 ? "var(--c3)" : "var(--bad)");
  return (
    <div className="flex flex-col items-center" style={{ width: size }}>
      <svg width={size} height={size / 2 + 12} viewBox={`0 0 ${size} ${size / 2 + 12}`} role="img" aria-label={`${label ?? ""} ${v}`}>
        <g transform={`translate(${size / 2} ${size / 2})`}>
          <path d={`M${-r},0 A${r},${r} 0 0 1 ${r},0`} fill="none" stroke="var(--raise)" strokeWidth={9} strokeLinecap="round" />
          <path
            d={`M${-r},0 A${r},${r} 0 0 1 ${r},0`}
            fill="none" stroke={tone} strokeWidth={9} strokeLinecap="round"
            strokeDasharray={`${(v / max) * C} ${C}`}
            style={{ transition: "stroke-dasharray 0.6s cubic-bezier(0.2,0.7,0.2,1)" }}
          />
        </g>
        <text x="50%" y={size / 2 - 6} textAnchor="middle" fontSize={22} fontWeight={680} fill="var(--fg)">{Math.round(v)}</text>
        <text x="50%" y={size / 2 + 8} textAnchor="middle" fontSize={11} fill="var(--faint)">{sub ?? `/ ${max}`}</text>
      </svg>
      {label && <span className="mt-0.5 text-[12px] text-mute">{label}</span>}
    </div>
  );
}

/** 横向堆叠条：好评档位、语言支持、平台分布等「构成」类数据 */
export function StackBars({
  rows, keys, colors, format = num,
}: {
  rows: { label: string; values: number[]; onClick?: () => void }[]; keys: string[]; colors?: string[]; format?: (v: number) => string;
}) {
  if (!rows.length) return <ChartEmpty height={120} />;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-mute">
        {keys.map((k, i) => (
          <span key={k} className="inline-flex items-center gap-1.5">
            <i className="h-2 w-2 rounded-sm" style={{ background: colors?.[i] ?? COLORS[i % COLORS.length] }} />{k}
          </span>
        ))}
      </div>
      {rows.map((row) => {
        const total = row.values.reduce((a, b) => a + b, 0) || 1;
        return (
          <div key={row.label}>
            <div className="mb-0.5 flex items-baseline justify-between gap-2 text-[12px]">
              <button className={cn("truncate text-left", row.onClick && "hover:text-accent")} onClick={row.onClick}>{row.label}</button>
              <span className="shrink-0 text-faint">{format(total)}</span>
            </div>
            <div className="flex h-2.5 overflow-hidden rounded-sm bg-raise">
              {row.values.map((v, i) => (
                <span
                  key={i} title={`${keys[i]} ${format(v)}`}
                  style={{ width: `${(v / total) * 100}%`, background: colors?.[i] ?? COLORS[i % COLORS.length], transition: "width 0.4s ease" }}
                />
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function Donut({ data, size = 180, center, sub }: { data: { label: string; value: number; color?: string; onClick?: () => void }[]; size?: number; center?: string; sub?: string }) {
  const [h, setH] = useState<number | null>(null);
  const total = data.reduce((a, d) => a + d.value, 0);
  if (!total) return <ChartEmpty height={size} />;
  const r = size / 2 - 10, C = 2 * Math.PI * r;
  let acc = 0;
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-8 gap-y-4">
      <svg width={size} height={size} role="img" aria-label="环形图">
        <g transform={`rotate(-90 ${size / 2} ${size / 2})`}>
          {data.map((d, i) => {
            const len = (d.value / total) * C;
            const off = acc;
            acc += len;
            return (
              <circle key={d.label} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={d.color ?? COLORS[i % COLORS.length]} strokeWidth={h === i ? 14 : 10}
                strokeDasharray={`${Math.max(0, len - 2)} ${C}`} strokeDashoffset={-off} className="transition-all" onMouseEnter={() => setH(i)} onMouseLeave={() => setH(null)} onClick={d.onClick} />
            );
          })}
        </g>
        <text x="50%" y="48%" textAnchor="middle" fontSize={22} fill="var(--fg)">{h != null ? `${((data[h].value / total) * 100).toFixed(1)}%` : (center ?? num(total))}</text>
        <text x="50%" y="61%" textAnchor="middle" fontSize={11} fill="var(--faint)">{h != null ? data[h].label : sub}</text>
      </svg>
      <ul className="min-w-40 space-y-1.5 text-xs">
        {data.map((d, i) => (
          <li key={d.label}>
            <button className={cn("flex w-full items-center gap-2", h === i && "text-accent")} onMouseEnter={() => setH(i)} onMouseLeave={() => setH(null)} onClick={d.onClick}>
              <i className="h-2 w-2 rounded-full" style={{ background: d.color ?? COLORS[i % COLORS.length] }} />
              <span>{d.label}</span>
              <span className="ml-auto pl-4 text-mute">{num(d.value)}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Radar({ axes, series, size = 320 }: { axes: string[]; series: { name: string; values: number[]; color?: string }[]; size?: number }) {
  const [ref, w] = useWidth();
  const [h, setH] = useState<string | null>(null);
  const s = Math.min(size, w || size);
  const c = s / 2, R = c - 40;
  const at = (i: number, v: number) => {
    const a = (Math.PI * 2 * i) / axes.length - Math.PI / 2;
    return [c + Math.cos(a) * R * v, c + Math.sin(a) * R * v];
  };
  return (
    <div ref={ref} className="flex w-full flex-col items-center">
      <svg width={s} height={s} role="img" aria-label="雷达图">
        {[0.25, 0.5, 0.75, 1].map((k) => (
          <polygon key={k} points={axes.map((_, i) => at(i, k).join(",")).join(" ")} fill="none" stroke="var(--grid)" />
        ))}
        {axes.map((a, i) => {
          const [x, y] = at(i, 1.18);
          const [lx, ly] = at(i, 1);
          return (
            <g key={a}>
              <line x1={c} y1={c} x2={lx} y2={ly} stroke="var(--grid)" />
              <text x={x} y={y + 4} textAnchor="middle" fontSize={11} fill="var(--mute)">{a}</text>
            </g>
          );
        })}
        {series.map((sr, k) => {
          const color = sr.color ?? COLORS[k % COLORS.length];
          return (
            <polygon key={sr.name} points={sr.values.map((v, i) => at(i, Math.max(0.03, Math.min(1, v))).join(",")).join(" ")}
              fill={color} fillOpacity={h === sr.name ? 0.22 : 0.07} stroke={color} strokeWidth={1.4} opacity={h && h !== sr.name ? 0.25 : 1} className="transition-all" />
          );
        })}
      </svg>
      <div className="flex flex-wrap justify-center gap-x-4 gap-y-1">
        {series.map((sr, k) => (
          <button key={sr.name} className="flex max-w-48 items-center gap-1.5 text-xs" onMouseEnter={() => setH(sr.name)} onMouseLeave={() => setH(null)}>
            <i className="h-2 w-2 shrink-0 rounded-full" style={{ background: sr.color ?? COLORS[k % COLORS.length] }} />
            <span className="truncate">{sr.name}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export interface Dot {
  id: number;
  x: number;
  y: number;
  r: number;
  color: string;
  label: string;
}
/** x 线性、y 对数的散点图，支持框选 */
export function Scatter({ dots, height = 480, onClick, onBrush, xLabel = "好评率 %", yLabel = "评测数" }: { dots: Dot[]; height?: number; onClick: (id: number) => void; onBrush?: (ids: number[]) => void; xLabel?: string; yLabel?: string }) {
  const [ref, w] = useWidth();
  const [hover, setHover] = useState<Dot | null>(null);
  const [box, setBox] = useState<[number, number, number, number] | null>(null);
  const moved = useRef(false);
  if (!dots.length) return <ChartEmpty height={height} />;
  const pad = { l: 56, r: 16, t: 16, b: 32 };
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const d of dots) {
    x0 = Math.min(x0, d.x);
    x1 = Math.max(x1, d.x);
    y0 = Math.min(y0, Math.max(1, d.y));
    y1 = Math.max(y1, d.y);
  }
  x0 = Math.floor(x0 / 5) * 5;
  x1 = Math.max(x0 + 5, Math.ceil(x1 / 5) * 5);
  const ly0 = Math.log10(y0) - 0.05, ly1 = Math.log10(Math.max(y1, y0 * 10)) + 0.05;
  const X = (v: number) => pad.l + ((v - x0) / (x1 - x0)) * (w - pad.l - pad.r);
  const Y = (v: number) => pad.t + (1 - (Math.log10(Math.max(1, v)) - ly0) / (ly1 - ly0)) * (height - pad.t - pad.b);
  const pos = (e: PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  const yt: number[] = [];
  for (let p = Math.ceil(ly0); p <= ly1; p++) yt.push(10 ** p);
  return (
    <div ref={ref} className="relative w-full" style={{ height }}>
      {w > 0 && (
        <svg width={w} height={height} className="block select-none" role="img" aria-label="散点图"
          onPointerDown={(e) => { if (e.pointerType !== "mouse" || !onBrush) return; const [x, y] = pos(e); moved.current = false; setBox([x, y, x, y]); }}
          onPointerMove={(e) => { if (!box) return; const [x, y] = pos(e); if (Math.abs(x - box[0]) + Math.abs(y - box[1]) > 6) moved.current = true; setBox([box[0], box[1], x, y]); }}
          onPointerUp={() => {
            if (box && moved.current && onBrush) {
              const [ax, ay, bx, by] = box;
              onBrush(dots.filter((d) => X(d.x) >= Math.min(ax, bx) && X(d.x) <= Math.max(ax, bx) && Y(d.y) >= Math.min(ay, by) && Y(d.y) <= Math.max(ay, by)).map((d) => d.id));
            }
            setBox(null);
          }}
          onPointerLeave={() => { setBox(null); setHover(null); }}>
          {yt.map((v) => (
            <g key={v}>
              <line x1={pad.l} x2={w - pad.r} y1={Y(v)} y2={Y(v)} stroke="var(--grid)" />
              <text x={pad.l - 8} y={Y(v) + 4} textAnchor="end" fontSize={11} fill="var(--faint)">{num(v)}</text>
            </g>
          ))}
          {ticks(x0, x1, 8).map((v) => <text key={v} x={X(v)} y={height - 14} textAnchor="middle" fontSize={11} fill="var(--faint)">{v}</text>)}
          <text x={w - pad.r} y={height - 1} textAnchor="end" fontSize={10} fill="var(--faint)">{xLabel}</text>
          <text x={4} y={10} fontSize={10} fill="var(--faint)">{yLabel}（对数）</text>
          {dots.map((d) => (
            <circle key={d.id} cx={X(d.x)} cy={Y(d.y)} r={d.r} fill={d.color} fillOpacity={hover?.id === d.id ? 0.9 : 0.32} stroke={d.color} strokeOpacity={0.6} strokeWidth={0.75} className="cursor-pointer"
              onPointerEnter={() => setHover(d)} onClick={() => !moved.current && onClick(d.id)} />
          ))}
          {box && <rect x={Math.min(box[0], box[2])} y={Math.min(box[1], box[3])} width={Math.abs(box[2] - box[0])} height={Math.abs(box[3] - box[1])} fill="var(--c1)" fillOpacity={0.08} stroke="var(--c1)" strokeDasharray="3 3" pointerEvents="none" />}
        </svg>
      )}
      {hover && !box && w > 0 && (
        <div className="tooltip" style={{ left: X(hover.x) > w / 2 ? undefined : X(hover.x) + 14, right: X(hover.x) > w / 2 ? w - X(hover.x) + 14 : undefined, top: Math.max(0, Y(hover.y) - 36) }}>
          {hover.label}
        </div>
      )}
    </div>
  );
}

// ---------- Treemap (squarified) ----------
export interface Cell {
  label: string;
  value: number;
  color?: string;
  note?: string;
  onClick?: () => void;
}
type Rect = Cell & { x: number; y: number; w: number; h: number };
function squarify(items: Cell[], x: number, y: number, w: number, h: number): Rect[] {
  const total = items.reduce((a, i) => a + i.value, 0);
  if (!total || w <= 0 || h <= 0) return [];
  const scale = (w * h) / total;
  const out: Rect[] = [];
  let rest = items.map((i) => ({ ...i, area: i.value * scale }));
  while (rest.length) {
    const side = Math.min(w, h);
    const worst = (row: typeof rest) => {
      const s = row.reduce((a, r) => a + r.area, 0);
      return Math.max(...row.map((r) => Math.max((side * side * r.area) / (s * s), (s * s) / (side * side * r.area))));
    };
    let n = 1;
    while (n < rest.length && worst(rest.slice(0, n + 1)) <= worst(rest.slice(0, n))) n++;
    const row = rest.slice(0, n);
    const s = row.reduce((a, r) => a + r.area, 0);
    const thick = s / side;
    let off = 0;
    for (const r of row) {
      const len = r.area / thick;
      out.push(w >= h ? { ...r, x, y: y + off, w: thick, h: len } : { ...r, x: x + off, y, w: len, h: thick });
      off += len;
    }
    if (w >= h) { x += thick; w -= thick; } else { y += thick; h -= thick; }
    rest = rest.slice(n);
  }
  return out;
}
export function Treemap({ data, height = 300 }: { data: Cell[]; height?: number }) {
  const [ref, w] = useWidth();
  const cells = w ? squarify([...data].filter((d) => d.value > 0).sort((a, b) => b.value - a.value), 0, 0, w, height) : [];
  if (!data.length) return <ChartEmpty height={height} />;
  return (
    <div ref={ref} className="relative w-full" style={{ height }}>
      {cells.map((c, i) => (
        <button key={c.label} onClick={c.onClick} title={`${c.label} · ${c.note ?? num(c.value)}`}
          className="absolute overflow-hidden rounded-lg p-2 text-left transition-[filter] hover:brightness-95 dark:hover:brightness-125"
          style={{ left: c.x + 2, top: c.y + 2, width: Math.max(0, c.w - 4), height: Math.max(0, c.h - 4), background: `color-mix(in srgb, ${c.color ?? COLORS[i % COLORS.length]} ${i < 6 ? 16 : 10}%, var(--surface))` }}>
          {c.w > 46 && c.h > 28 && <span className="block truncate text-xs">{c.label}</span>}
          {c.w > 60 && c.h > 48 && <span className="block truncate text-[11.5px] text-mute">{c.note ?? num(c.value)}</span>}
        </button>
      ))}
    </div>
  );
}

export function CalendarHeat({ data, onPick, picked }: { data: Record<string, number>; onPick?: (day: number) => void; picked?: number | null }) {
  const [ref, w] = useWidth();
  const end = Math.floor(Date.now() / 86400000);
  const weeks = w ? Math.max(8, Math.min(53, Math.floor((w - 24) / 14))) : 0;
  const start = end - ((end + 4) % 7) - (weeks - 1) * 7;
  const days = weeks ? Array.from({ length: end - start + 1 }, (_, i) => start + i) : [];
  const vals = days.map((d) => data[d] || 0).filter(Boolean).sort((a, b) => a - b);
  const q = (p: number) => vals[Math.floor((vals.length - 1) * p)] || 1;
  const th = [q(0.25), q(0.55), q(0.85)];
  const level = (v: number) => (!v ? 0 : v <= th[0] ? 25 : v <= th[1] ? 45 : v <= th[2] ? 68 : 95);
  const size = weeks ? Math.min(16, (w - 24) / weeks) : 12;
  return (
    <div ref={ref} className="w-full">
      {weeks > 0 && (
        <svg width={w} height={size * 7 + 18} role="img" aria-label="发售日历热力图">
          {["一", "三", "五"].map((t, i) => <text key={t} x={0} y={18 + size * (i * 2 + 1) + size - 4} fontSize={10} fill="var(--faint)">{t}</text>)}
          {days.map((d) => {
            const c = Math.floor((d - start) / 7), r = (d + 3) % 7;
            const v = data[d] || 0;
            const date = new Date(d * 86400000);
            return (
              <g key={d}>
                {date.getUTCDate() === 1 && <text x={24 + c * size} y={11} fontSize={10} fill="var(--faint)">{date.getUTCMonth() + 1}月</text>}
                <rect x={24 + c * size} y={18 + r * size} width={size - 3} height={size - 3} rx={3}
                  fill={v ? `color-mix(in srgb, var(--c1) ${level(v)}%, var(--raise))` : "var(--raise)"}
                  stroke={picked === d ? "var(--fg)" : "none"} strokeWidth={1} className="cursor-pointer" onClick={() => onPick?.(d)}>
                  <title>{`${date.toISOString().slice(0, 10)} · ${v} 款发售`}</title>
                </rect>
              </g>
            );
          })}
        </svg>
      )}
    </div>
  );
}

export function WeekHour({ data }: { data: { dow: number; hour: number; players: number }[] }) {
  if (data.length < 6) return <ChartEmpty height={200} text="采集满一天后显示周 × 小时活跃热力图" />;
  const map = new Map(data.map((d) => [`${d.dow}-${d.hour}`, d.players]));
  const min = Math.min(...data.map((d) => d.players)), max = Math.max(...data.map((d) => d.players));
  return (
    <div className="overflow-x-auto">
      <div className="grid min-w-[560px] gap-[3px]" style={{ gridTemplateColumns: "32px repeat(24,1fr)" }}>
        {["周一", "周二", "周三", "周四", "周五", "周六", "周日"].map((label, i) => (
          <div key={label} className="contents">
            <span className="text-[10px] leading-5 text-faint">{label}</span>
            {Array.from({ length: 24 }, (_, h) => {
              const v = map.get(`${i + 1}-${h}`);
              return (
                <span key={h} className="h-5 rounded" title={v == null ? `${label} ${h}:00 暂无` : `${label} ${h}:00 · ${num(v)} 人`}
                  style={{ background: v == null ? "var(--raise)" : `color-mix(in srgb, var(--c1) ${12 + ((v - min) / (max - min || 1)) * 80}%, var(--raise))` }} />
              );
            })}
          </div>
        ))}
        <span />
        {Array.from({ length: 24 }, (_, h) => <span key={h} className="text-center text-[10px] text-faint">{h % 3 === 0 ? h : ""}</span>)}
      </div>
      <p className="mt-2 text-xs text-faint">北京时间；颜色越深在线越多。</p>
    </div>
  );
}

export function useInView<T extends Element>() {
  const [seen, setSeen] = useState(false);
  const [el, setEl] = useState<T | null>(null);
  useEffect(() => {
    if (!el || seen) return;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setSeen(true), { rootMargin: "400px" });
    io.observe(el);
    return () => io.disconnect();
  }, [el, seen]);
  return [setEl, seen] as const;
}
