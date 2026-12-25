import { useEffect, useRef, useState, type ReactNode, type MouseEvent } from "react";
import { cn } from "../utils/cn";
import { downloadFile, num } from "../lib/app";
import { IDownload, IFull, ITable } from "./icons";

export const COLORS = ["var(--accent)", "var(--c2)", "var(--c3)", "var(--c4)"];

function useWidth() {
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  const [w, setW] = useState(600);
  useEffect(() => {
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(200, e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return [setEl, w] as const;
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
    c.width = w * 2; c.height = (h + 24) * 2;
    const g = c.getContext("2d")!;
    g.scale(2, 2);
    g.fillStyle = css.getPropertyValue("--surface");
    g.fillRect(0, 0, w, h + 24);
    g.drawImage(img, 0, 0);
    g.fillStyle = css.getPropertyValue("--faint");
    g.font = "11px sans-serif";
    g.fillText(`PlayPulse · 数据来自 Steam · ${new Date().toISOString().slice(0, 10)}`, 8, h + 16);
    c.toBlob((b) => b && downloadFile(name + ".png", b));
  };
  img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(src);
}

type Point = [number, number];
export interface Series { name: string; data: Point[]; color?: string }
const fmtTime = (t: number, span: number) => {
  const d = new Date(t * 1000);
  const md = `${d.getMonth() + 1}/${d.getDate()}`;
  if (span < 86400 * 4) return `${md} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  if (span < 86400 * 400) return md;
  return `${d.getFullYear()}/${d.getMonth() + 1}`;
};
const RANGES: [string, number][] = [["24H", 1], ["7D", 7], ["30D", 30], ["1Y", 365], ["全部", 0]];

export function LineChart({ series, height = 240, format = num, step, ranges, name = "chart", markers = [], zero }: {
  series: Series[]; height?: number; format?: (v: number) => string; step?: boolean; ranges?: boolean; name?: string; markers?: [number, string][]; zero?: boolean;
}) {
  const [ref, w] = useWidth();
  const svg = useRef<SVGSVGElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [range, setRange] = useState(0);
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const [off, setOff] = useState<string[]>([]);

  const maxT = Math.max(...series.flatMap((s) => (s.data.length ? [s.data[s.data.length - 1][0]] : [])), 0);
  const view = series.map((s, i) => ({ ...s, color: s.color ?? COLORS[i % 4], data: range ? s.data.filter((p) => p[0] >= maxT - range * 86400) : s.data })).filter((s) => !off.includes(s.name));
  const all = view.flatMap((s) => s.data);
  const xs = all.map((p) => p[0]), ys = all.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs);
  let lo = zero ? 0 : Math.min(...ys), hi = Math.max(...ys);
  if (lo === hi) { lo = lo * 0.9; hi = hi * 1.1 || 1; }
  if (!zero) lo = Math.max(0, lo - (hi - lo) * 0.15);
  hi += (hi - lo) * 0.08;
  const pad = { l: 48, r: 8, t: 8, b: 22 };
  const X = (t: number) => pad.l + ((t - x0) / (x1 - x0 || 1)) * (w - pad.l - pad.r);
  const Y = (v: number) => pad.t + (1 - (v - lo) / (hi - lo)) * (height - pad.t - pad.b);
  const path = (d: Point[]) => d.map((p, i) => (i === 0 ? `M${X(p[0])},${Y(p[1])}` : step ? `H${X(p[0])}V${Y(p[1])}` : `L${X(p[0])},${Y(p[1])}`)).join("");

  const nearest = (d: Point[], t: number) => d.reduce((a, b) => (Math.abs(b[0] - t) < Math.abs(a[0] - t) ? b : a), d[0]);
  const move = (e: MouseEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    const t = x0 + ((e.clientX - r.left - pad.l) / (w - pad.l - pad.r)) * (x1 - x0);
    const longest = view.reduce((a, b) => (b.data.length > a.data.length ? b : a), view[0]);
    if (longest?.data.length) setHover(nearest(longest.data, t)[0]);
  };

  return (
    <div ref={box} className="min-w-0 bg-surface [&:fullscreen]:p-6">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-3 text-xs">
          {series.length > 1 && series.map((s, i) => (
            <button key={s.name} className={cn("flex items-center gap-1.5", off.includes(s.name) && "opacity-40")} onClick={() => setOff(off.includes(s.name) ? off.filter((n) => n !== s.name) : [...off, s.name])}>
              <i className="h-2 w-2 rounded-full" style={{ background: s.color ?? COLORS[i % 4] }} />{s.name}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1">
          {ranges && RANGES.map(([l, d]) => <button key={l} className="chip !h-6 !border-0 !px-2" data-on={range === d} onClick={() => setRange(d)}>{l}</button>)}
          <button className="icon-btn" title="查看数据表" aria-label="查看数据表" data-on={table} onClick={() => setTable(!table)}><ITable size={14} /></button>
          <button className="icon-btn" title="导出图片" aria-label="导出图片" onClick={() => svg.current && exportPNG(svg.current, name)}><IDownload size={14} /></button>
          <button className="icon-btn hidden sm:inline-grid" title="全屏" aria-label="全屏" onClick={() => (document.fullscreenElement ? document.exitFullscreen() : box.current?.requestFullscreen?.())}><IFull size={14} /></button>
        </div>
      </div>
      <div ref={ref} className="relative">
        {table ? (
          <div className="overflow-auto text-xs" style={{ height }}>
            <table className="w-full"><thead><tr className="text-left text-mute"><th>时间</th>{view.map((s) => <th key={s.name}>{s.name}</th>)}</tr></thead>
              <tbody>{(view[0]?.data ?? []).slice(-300).reverse().map((p) => (
                <tr key={p[0]} className="border-t border-line"><td>{new Date(p[0] * 1000).toLocaleString("zh-CN")}</td>{view.map((s) => <td key={s.name}>{s.data.length ? format(nearest(s.data, p[0])[1]) : "—"}</td>)}</tr>
              ))}</tbody></table>
          </div>
        ) : all.length < 2 ? (
          <div className="grid place-items-center text-center text-xs text-mute" style={{ height }}>
            <div>
              <svg width="220" height="50" aria-hidden><path d="M0 40C30 38 40 15 70 22S110 40 140 26s50-18 80-12" fill="none" stroke="var(--line)" strokeWidth="2" strokeDasharray="4 4" /></svg>
              <div>{all.length ? `数据积累中 · 当前 ${format(all[0][1])}` : "数据积累中，暂无可绘制的记录"}</div>
            </div>
          </div>
        ) : (
          <>
            <svg ref={svg} width={w} height={height} onMouseMove={move} onMouseLeave={() => setHover(null)} onClick={move} className="block select-none" role="img" aria-label={name}>
              <defs>{view.map((s, i) => <linearGradient key={i} id={`g-${name}-${i}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={s.color} stopOpacity=".25" /><stop offset="1" stopColor={s.color} stopOpacity="0" /></linearGradient>)}</defs>
              {[0, 0.33, 0.66, 1].map((f) => {
                const v = lo + (hi - lo) * f;
                return <g key={f}><line x1={pad.l} x2={w - pad.r} y1={Y(v)} y2={Y(v)} stroke="var(--line)" strokeDasharray="3 3" /><text x={pad.l - 6} y={Y(v) + 4} textAnchor="end" fontSize="11" fill="var(--faint)">{format(v)}</text></g>;
              })}
              {(w < 480 ? [0, 0.5, 1] : [0, 0.25, 0.5, 0.75, 1]).map((f) => <text key={f} x={X(x0 + (x1 - x0) * f)} y={height - 6} textAnchor={f === 0 ? "start" : f === 1 ? "end" : "middle"} fontSize="11" fill="var(--faint)">{fmtTime(x0 + (x1 - x0) * f, x1 - x0)}</text>)}
              <g className="draw" key={range}>
                {view.map((s, i) => s.data.length > 1 && (
                  <g key={s.name}>
                    {view.length === 1 && <path d={`${path(s.data)}L${X(s.data[s.data.length - 1][0])},${height - pad.b}L${X(s.data[0][0])},${height - pad.b}Z`} fill={`url(#g-${name}-${i})`} />}
                    <path d={path(s.data)} fill="none" stroke={s.color} strokeWidth="2" strokeLinejoin="round" />
                  </g>
                ))}
              </g>
              {markers.filter((m) => m[0] >= x0 && m[0] <= x1).map((m, i) => (
                <path key={i} d={`M${X(m[0])},${pad.t}l4,5l-4,5l-4,-5z`} fill="var(--c3)"><title>{`${new Date(m[0] * 1000).toLocaleDateString("zh-CN")} ${m[1]}`}</title></path>
              ))}
              {hover !== null && (
                <g>
                  <line x1={X(hover)} x2={X(hover)} y1={pad.t} y2={height - pad.b} stroke="var(--faint)" strokeDasharray="3 3" />
                  {view.map((s) => s.data.length > 0 && <circle key={s.name} cx={X(nearest(s.data, hover)[0])} cy={Y(nearest(s.data, hover)[1])} r="4" fill={s.color} stroke="var(--surface)" strokeWidth="2" />)}
                </g>
              )}
            </svg>
            {hover !== null && (
              <div className="pointer-events-none absolute top-2 z-10 rounded-[10px] border border-line bg-surface/85 px-3 py-2 text-xs shadow-lg backdrop-blur" style={X(hover) > w / 2 ? { right: w - X(hover) + 12 } : { left: X(hover) + 12 }}>
                <div className="mb-1 text-mute">{fmtTime(hover, x1 - x0)}</div>
                {view.map((s) => s.data.length > 0 && <div key={s.name} className="flex items-center gap-2 whitespace-nowrap"><i className="h-2 w-2 rounded-full" style={{ background: s.color }} />{s.name}<b className="ml-auto pl-3">{format(nearest(s.data, hover)[1])}</b></div>)}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export function Spark({ data, w = 80, h = 26 }: { data?: number[]; w?: number; h?: number }) {
  if (!data || data.length < 2) return <span className="inline-block text-center text-xs text-faint" style={{ width: w }}>—</span>;
  const lo = Math.min(...data), hi = Math.max(...data);
  const pts = data.map((v, i) => [2 + (i / (data.length - 1)) * (w - 4), h - 3 - ((v - lo) / (hi - lo || 1)) * (h - 6)]);
  const up = data[data.length - 1] >= data[0];
  const c = up ? "var(--up)" : "var(--down)";
  return (
    <svg width={w} height={h} className="shrink-0" role="img" aria-label="近 12 个月评测量趋势">
      <title>{`近 ${data.length} 个月评测量：${data.join(" / ")}`}</title>
      <polyline points={pts.join(" ")} fill="none" stroke={c} strokeWidth="1.5" strokeLinejoin="round" />
      <circle cx={pts[pts.length - 1][0]} cy={pts[pts.length - 1][1]} r="2" fill={c} />
    </svg>
  );
}

export interface Bar { label: string; value: number; down?: number; color?: string; onClick?: () => void; on?: boolean }
export function Bars({ data, height = 120, format = num }: { data: Bar[]; height?: number; format?: (v: number) => string }) {
  const max = Math.max(...data.map((d) => d.value + (d.down ?? 0)), 1);
  const every = Math.ceil(data.length / 8);
  return (
    <div>
      <div className="flex items-end gap-[2px]" style={{ height }}>
        {data.map((d, i) => (
          <button key={i} onClick={d.onClick} className={cn("group flex h-full flex-1 flex-col justify-end rounded-sm hover:bg-raise", !d.onClick && "!cursor-default", d.on && "bg-raise")}
            title={`${d.label}：${d.down != null ? `好评 ${format(d.value)}，差评 ${format(d.down)}` : format(d.value)}`} aria-label={`${d.label} ${format(d.value)}`}>
            {d.down != null && <span style={{ height: `${(d.down / max) * 100}%`, background: "var(--down)" }} className="w-full rounded-t-sm opacity-70" />}
            <span style={{ height: `${(d.value / max) * 100}%`, background: d.color ?? "var(--accent)" }} className={cn("w-full opacity-75 group-hover:opacity-100", d.down == null && "rounded-t-sm")} />
          </button>
        ))}
      </div>
      <div className="mt-1 flex gap-[2px] text-[11px] text-faint">
        {data.map((d, i) => <span key={i} className="flex-1 whitespace-nowrap">{i % every === 0 ? d.label : ""}</span>)}
      </div>
    </div>
  );
}

export function HBars({ data, format = num }: { data: { label: ReactNode; value: number; color?: string; note?: ReactNode; onClick?: () => void }[]; format?: (v: number) => string }) {
  const max = Math.max(...data.map((d) => d.value), 1);
  return (
    <div className="space-y-1.5">
      {data.map((d, i) => (
        <div key={i} className={cn("grid grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-3 text-xs", d.onClick && "cursor-pointer hover:text-accent")} onClick={d.onClick}>
          <span className="truncate">{d.label}</span>
          <span className="h-2.5 rounded-full bg-raise"><span className="block h-full rounded-full transition-all duration-500" style={{ width: `${(d.value / max) * 100}%`, background: d.color ?? "var(--accent)" }} /></span>
          <span className="min-w-14 text-right font-semibold">{format(d.value)}{d.note}</span>
        </div>
      ))}
    </div>
  );
}

// ---------- 矩形树图 ----------
interface Cell { label: string; value: number; onClick?: () => void }
function layout(items: Cell[], x: number, y: number, w: number, h: number, out: (Cell & { x: number; y: number; w: number; h: number })[]) {
  if (!items.length) return;
  if (items.length === 1) { out.push({ ...items[0], x, y, w, h }); return; }
  const total = items.reduce((s, i) => s + i.value, 0);
  let acc = 0, k = 0;
  while (k < items.length - 1 && acc + items[k].value / 2 < total / 2) acc += items[k++].value;
  k = Math.max(1, k);
  const f = items.slice(0, k).reduce((s, i) => s + i.value, 0) / total;
  if (w > h) { layout(items.slice(0, k), x, y, w * f, h, out); layout(items.slice(k), x + w * f, y, w * (1 - f), h, out); }
  else { layout(items.slice(0, k), x, y, w, h * f, out); layout(items.slice(k), x, y + h * f, w, h * (1 - f), out); }
}
export function Treemap({ data, height = 240 }: { data: Cell[]; height?: number }) {
  const [ref, w] = useWidth();
  const cells: (Cell & { x: number; y: number; w: number; h: number })[] = [];
  layout(data, 0, 0, w, height, cells);
  const max = data[0]?.value || 1;
  return (
    <div ref={ref} className="relative" style={{ height }}>
      {cells.map((c) => (
        <button key={c.label} onClick={c.onClick} title={`${c.label}：${num(c.value)}`} className="absolute overflow-hidden rounded-md border-2 border-surface p-1.5 text-left text-xs hover:brightness-110"
          style={{ left: c.x, top: c.y, width: c.w, height: c.h, background: `color-mix(in srgb, var(--accent) ${10 + (c.value / max) * 30}%, var(--surface))` }}>
          {c.w > 40 && c.h > 22 && <span className="block truncate font-semibold">{c.label}</span>}
          {c.w > 40 && c.h > 40 && <span className="text-mute">{num(c.value)}</span>}
        </button>
      ))}
    </div>
  );
}

// ---------- 热力图 ----------
const heat = (v: number, max: number) => (v ? `color-mix(in srgb, var(--accent) ${18 + (v / max) * 82}%, var(--raise))` : "var(--raise)");
export function CalendarHeat({ data, onPick, picked }: { data: Record<string, number>; onPick?: (day: number) => void; picked?: number | null }) {
  const end = Math.floor(Date.now() / 86400000);
  const start = end - 364 - ((new Date((end - 364) * 86400000).getUTCDay() + 6) % 7);
  const max = Math.max(...Object.values(data), 1);
  const days = Array.from({ length: end - start + 1 }, (_, i) => start + i);
  return (
    <div>
      <div className="no-scrollbar overflow-x-auto" dir="rtl">
        <div className="grid min-w-[620px] grid-flow-col grid-rows-7 gap-[2px]" dir="ltr">
          {days.map((d) => (
            <button key={d} onClick={() => onPick?.(d)} className={cn("aspect-square w-full rounded-[2px]", picked === d && "ring-2 ring-fg")} style={{ background: heat(data[d] || 0, max) }}
              title={`${new Date(d * 86400000).toISOString().slice(0, 10)}：发售 ${data[d] || 0} 款`} aria-label={`${new Date(d * 86400000).toISOString().slice(0, 10)} 发售 ${data[d] || 0} 款`} />
          ))}
        </div>
      </div>
      <div className="mt-2 flex items-center justify-end gap-1 text-[11px] text-faint">少{[0, 0.25, 0.6, 1].map((f) => <i key={f} className="h-2.5 w-2.5 rounded-[2px]" style={{ background: heat(f * max, max) }} />)}多</div>
    </div>
  );
}
export function WeekHour({ data }: { data: { dow: number; hour: number; players: number }[] }) {
  const map = new Map(data.map((d) => [`${d.dow}-${d.hour}`, d.players]));
  const max = Math.max(...data.map((d) => d.players), 1);
  const min = Math.min(...data.map((d) => d.players), max);
  return (
    <div className="space-y-[2px]">
      {["一", "二", "三", "四", "五", "六", "日"].map((n, i) => (
        <div key={n} className="flex items-center gap-[2px]">
          <span className="w-4 text-[11px] text-faint">{n}</span>
          {Array.from({ length: 24 }, (_, h) => {
            const v = map.get(`${i + 1}-${h}`);
            return <i key={h} className="h-4 flex-1 rounded-[2px]" title={`周${n} ${h} 时：${v ? num(v) : "暂无"}`} style={{ background: v ? heat(v - min + 1, max - min + 1) : "var(--raise)" }} />;
          })}
        </div>
      ))}
      <div className="flex justify-between pl-4 text-[11px] text-faint"><span>0 时</span><span>6 时</span><span>12 时</span><span>18 时</span><span>23 时</span></div>
    </div>
  );
}

// ---------- 雷达 ----------
export function Radar({ axes, series, size = 260 }: { axes: string[]; series: { name: string; values: number[] }[]; size?: number }) {
  const c = size / 2, R = c - 36;
  const pt = (i: number, v: number) => {
    const a = (i / axes.length) * Math.PI * 2 - Math.PI / 2;
    return [c + Math.cos(a) * R * v, c + Math.sin(a) * R * v];
  };
  return (
    <svg viewBox={`0 0 ${size} ${size}`} className="mx-auto w-full max-w-[300px]" role="img" aria-label="综合雷达图">
      {[0.25, 0.5, 0.75, 1].map((r) => <polygon key={r} points={axes.map((_, i) => pt(i, r).join(",")).join(" ")} fill="none" stroke="var(--line)" />)}
      {axes.map((a, i) => { const [x, y] = pt(i, 1.2); return <text key={a} x={x} y={y + 4} textAnchor="middle" fontSize="11" fill="var(--mute)">{a}</text>; })}
      {series.map((s, k) => (
        <polygon key={s.name} points={s.values.map((v, i) => pt(i, Math.max(0.03, v / 100)).join(",")).join(" ")} fill={COLORS[k]} fillOpacity=".12" stroke={COLORS[k]} strokeWidth="2">
          <title>{`${s.name}：${axes.map((a, i) => `${a} ${Math.round(s.values[i])}`).join("，")}`}</title>
        </polygon>
      ))}
    </svg>
  );
}

// ---------- 散点气泡 ----------
export interface Dot { id: number; x: number; y: number; r: number; color: string; label: string }
export function Scatter({ dots, height = 440, onClick, onBrush }: { dots: Dot[]; height?: number; onClick: (id: number) => void; onBrush: (ids: number[]) => void }) {
  const [ref, w] = useWidth();
  const [hover, setHover] = useState<Dot | null>(null);
  const [drag, setDrag] = useState<[number, number, number, number] | null>(null);
  const pad = { l: 46, r: 10, t: 10, b: 26 };
  const x0 = Math.max(0, Math.min(...dots.map((d) => d.x), 90) - 2);
  const ly = dots.map((d) => Math.log10(d.y + 1));
  const y0 = Math.floor(Math.min(...ly, 1)), y1 = Math.ceil(Math.max(...ly, 2));
  const X = (v: number) => pad.l + ((v - x0) / (100 - x0)) * (w - pad.l - pad.r);
  const Y = (v: number) => pad.t + (1 - (Math.log10(v + 1) - y0) / (y1 - y0)) * (height - pad.t - pad.b);
  const pos = (e: MouseEvent) => { const r = e.currentTarget.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] as const; };
  const gemY = Math.log10(2000);
  return (
    <div ref={ref} className="relative">
      <svg width={w} height={height} className="block select-none touch-pan-y"
        onMouseDown={(e) => { const [x, y] = pos(e); setDrag([x, y, x, y]); }}
        onMouseMove={(e) => { if (drag) { const [x, y] = pos(e); setDrag([drag[0], drag[1], x, y]); } }}
        onMouseUp={() => {
          if (drag && Math.abs(drag[2] - drag[0]) > 8) {
            const [ax, ay, bx, by] = drag;
            onBrush(dots.filter((d) => X(d.x) >= Math.min(ax, bx) && X(d.x) <= Math.max(ax, bx) && Y(d.y) >= Math.min(ay, by) && Y(d.y) <= Math.max(ay, by)).sort((a, b) => b.r - a.r).map((d) => d.id));
          }
          setDrag(null);
        }} role="img" aria-label="好评率与评测数散点图">
        {Array.from({ length: y1 - y0 + 1 }, (_, i) => y0 + i).map((p) => (
          <g key={p}><line x1={pad.l} x2={w - pad.r} y1={Y(10 ** p - 1)} y2={Y(10 ** p - 1)} stroke="var(--line)" strokeDasharray="3 3" /><text x={pad.l - 6} y={Y(10 ** p - 1) + 4} textAnchor="end" fontSize="11" fill="var(--faint)">{num(10 ** p)}</text></g>
        ))}
        {[0, 0.25, 0.5, 0.75, 1].map((f) => <text key={f} x={X(x0 + (100 - x0) * f)} y={height - 8} textAnchor={f === 1 ? "end" : "middle"} fontSize="11" fill="var(--faint)">{Math.round(x0 + (100 - x0) * f)}%</text>)}
        <rect x={X(90)} y={Y(10 ** gemY)} width={X(100) - X(90)} height={height - pad.b - Y(10 ** gemY)} fill="var(--accent)" opacity=".07" />
        <text x={X(100) - 4} y={Y(10 ** gemY) + 14} textAnchor="end" fontSize="11" fill="var(--accent)">高口碑 · 低热度</text>
        {dots.map((d) => (
          <circle key={d.id} cx={X(d.x)} cy={Y(d.y)} r={d.r} fill={d.color} fillOpacity={hover?.id === d.id ? 1 : 0.5} stroke={d.color} className="cursor-pointer"
            onMouseEnter={() => setHover(d)} onMouseLeave={() => setHover(null)} onClick={() => onClick(d.id)} />
        ))}
        {drag && <rect x={Math.min(drag[0], drag[2])} y={Math.min(drag[1], drag[3])} width={Math.abs(drag[2] - drag[0])} height={Math.abs(drag[3] - drag[1])} fill="var(--accent)" opacity=".12" stroke="var(--accent)" />}
      </svg>
      {hover && !drag && (
        <div className="pointer-events-none absolute z-10 max-w-60 rounded-[10px] border border-line bg-surface/90 px-3 py-2 text-xs shadow-lg backdrop-blur"
          style={{ top: Math.max(0, Y(hover.y) - 50), ...(X(hover.x) > w / 2 ? { right: w - X(hover.x) + 12 } : { left: X(hover.x) + 12 }) }}>{hover.label}</div>
      )}
    </div>
  );
}
