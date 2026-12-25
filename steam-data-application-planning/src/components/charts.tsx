import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { csv, download, num } from "../lib/format";
import { IDownload, IFull, IImage, ITable } from "./icons";
import { Card, Empty, IconBtn, cx } from "./ui";

export const COLORS = ["var(--accent)", "var(--c2)", "var(--c3)", "var(--c4)"];

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(600);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(200, e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

export interface Series { name: string; color?: string; data: [number, number][] }
export interface Marker { x: number; label: string }

/** 时间序列：面积 / 折线 / 阶梯，十字准线与提示框 */
export function TimeChart({ series, height = 240, format = num, xFormat, step, area = true, zero, markers = [] }: {
  series: Series[]; height?: number; format?: (v: number) => string; xFormat: (v: number) => string;
  step?: boolean; area?: boolean; zero?: boolean; markers?: Marker[];
}) {
  const [ref, W] = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const gid = useId().replace(/:/g, "");
  const xs = [...new Set(series.flatMap((s) => s.data.map((d) => d[0])))].sort((a, b) => a - b);
  if (xs.length < 2)
    return <div ref={ref}><Empty title="数据积累中" text={xs.length ? `目前只有 1 个采样点（${format(series[0].data[0]?.[1] ?? 0)}），下次采集后即可形成曲线。` : "采集器还没有记录到这项数据。"} /></div>;
  const ys = series.flatMap((s) => s.data.map((d) => d[1]));
  let lo = zero ? 0 : Math.min(...ys), hi = Math.max(...ys);
  const span = hi - lo || hi || 1;
  if (!zero) lo = Math.max(0, lo - span * 0.15);
  hi += span * 0.1;
  const L = 52, R = 8, T = 10, B = 22;
  const x0 = xs[0], x1 = xs[xs.length - 1];
  const X = (v: number) => L + ((v - x0) / (x1 - x0)) * (W - L - R);
  const Y = (v: number) => T + (1 - (v - lo) / (hi - lo || 1)) * (height - T - B);
  const path = (d: [number, number][]) =>
    d.map((p, i) => (i === 0 ? `M${X(p[0])},${Y(p[1])}` : step ? `H${X(p[0])}V${Y(p[1])}` : `L${X(p[0])},${Y(p[1])}`)).join("");
  const near = hover == null ? null : xs.reduce((a, b) => (Math.abs(X(b) - hover) < Math.abs(X(a) - hover) ? b : a));
  const ticks = W < 420 ? 3 : 6;
  const yv = [0, 1, 2, 3].map((i) => lo + ((hi - lo) * i) / 3);
  // 数值范围很窄时缩写会重复，改用完整数字
  const fy = new Set(yv.map(format)).size < 4 ? (v: number) => Math.round(v).toLocaleString("en-US") : format;
  return (
    <div ref={ref} className="relative select-none">
      <svg width={W} height={height} className="block touch-pan-y" onPointerMove={(e) => setHover(e.clientX - e.currentTarget.getBoundingClientRect().left)}
        onPointerDown={(e) => setHover(e.clientX - e.currentTarget.getBoundingClientRect().left)} onPointerLeave={() => setHover(null)} role="img" aria-label={series.map((s) => s.name).join("、")}>
        {yv.map((v, i) => {
          return (
            <g key={i}>
              <line x1={L} x2={W - R} y1={Y(v)} y2={Y(v)} stroke="var(--line)" strokeDasharray="3 4" />
              <text x={L - 8} y={Y(v) + 4} textAnchor="end" fontSize="11" fill="var(--faint)">{format === num ? fy(v) : format(v)}</text>
            </g>
          );
        })}
        {Array.from({ length: ticks }, (_, i) => {
          const v = x0 + ((x1 - x0) * i) / (ticks - 1);
          return <text key={i} x={X(v)} y={height - 5} fontSize="11" fill="var(--faint)" textAnchor={i === 0 ? "start" : i === ticks - 1 ? "end" : "middle"}>{xFormat(v)}</text>;
        })}
        {series.map((s, i) => {
          const c = s.color ?? COLORS[i % 4];
          if (s.data.length < 2) return s.data.map((p) => <circle key={c} cx={X(p[0])} cy={Y(p[1])} r="3" fill={c} />);
          return (
            <g key={s.name + s.data.length + x0}>
              {area && series.length === 1 && (
                <>
                  <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={c} stopOpacity=".28" /><stop offset="1" stopColor={c} stopOpacity="0" /></linearGradient>
                  <path d={`${path(s.data)}L${X(s.data[s.data.length - 1][0])},${height - B}L${X(s.data[0][0])},${height - B}Z`} fill={`url(#${gid})`} />
                </>
              )}
              <path className="draw" pathLength={1} d={path(s.data)} fill="none" stroke={c} strokeWidth="2" strokeLinejoin="round" />
            </g>
          );
        })}
        {markers.filter((m) => m.x >= x0 && m.x <= x1).map((m, i) => (
          <path key={i} d={`M${X(m.x)},${T}l4,4l-4,4l-4,-4Z`} fill="var(--c3)"><title>{xFormat(m.x)} {m.label}</title></path>
        ))}
        {near != null && (
          <g pointerEvents="none">
            <line x1={X(near)} x2={X(near)} y1={T} y2={height - B} stroke="var(--faint)" strokeDasharray="2 3" />
            {series.map((s, i) => {
              const p = s.data.find((d) => d[0] === near);
              return p ? <circle key={i} cx={X(near)} cy={Y(p[1])} r="4" fill={s.color ?? COLORS[i % 4]} stroke="var(--surface)" strokeWidth="2" /> : null;
            })}
          </g>
        )}
      </svg>
      {near != null && (
        <div className="pointer-events-none absolute top-2 z-10 min-w-32 rounded-[10px] border border-line bg-surface/85 px-3 py-2 text-xs shadow-lg backdrop-blur"
          style={X(near) > W / 2 ? { right: W - X(near) + 10 } : { left: X(near) + 10 }}>
          <div className="text-faint">{xFormat(near)}</div>
          {series.map((s, i) => {
            const p = s.data.find((d) => d[0] === near);
            return p ? (
              <div key={i} className="flex items-center justify-between gap-3">
                <span className="flex max-w-40 items-center gap-1.5 truncate"><i className="size-1.5 shrink-0 rounded-full" style={{ background: s.color ?? COLORS[i % 4] }} />{s.name}</span>
                <b>{format(p[1])}</b>
              </div>
            ) : null;
          })}
          {markers.filter((m) => Math.abs(m.x - near) < 43200).slice(0, 2).map((m, i) => <div key={i} className="mt-1 max-w-52 truncate text-faint">{m.label}</div>)}
        </div>
      )}
      {series.length > 1 && (
        <div className="mt-2 flex flex-wrap gap-3 text-xs text-sub">
          {series.map((s, i) => <span key={s.name} className="flex items-center gap-1.5"><i className="size-2 rounded-full" style={{ background: s.color ?? COLORS[i % 4] }} />{s.name}</span>)}
        </div>
      )}
    </div>
  );
}

/** 带工具栏的图表卡片：导出图片 / CSV、数据表、全屏 */
export function ChartCard({ title, icon, extra, children, table, name, className }: {
  title: ReactNode; icon?: ReactNode; extra?: ReactNode; children: ReactNode; className?: string; name: string;
  table?: (string | number)[][];
}) {
  const box = useRef<HTMLDivElement>(null);
  const [showTable, setTable] = useState(false);
  const png = () => {
    const svg = box.current?.querySelector<SVGSVGElement>("svg[role=img]");
    if (!svg) return;
    const css = getComputedStyle(document.documentElement);
    const w = svg.clientWidth, h = svg.clientHeight;
    const xml = new XMLSerializer().serializeToString(svg).replace(/var\(--([\w-]+)\)/g, (_, v) => css.getPropertyValue("--" + v).trim()).replace(/class="draw"|pathLength="1"/g, "");
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = w * 2; c.height = (h + 40) * 2;
      const x = c.getContext("2d")!;
      x.scale(2, 2);
      x.fillStyle = css.getPropertyValue("--surface"); x.fillRect(0, 0, w, h + 40);
      x.drawImage(img, 0, 20, w, h);
      x.fillStyle = css.getPropertyValue("--faint"); x.font = "12px sans-serif";
      x.fillText(`PlayPulse · ${name} · ${new Date().toLocaleDateString("zh-CN")}`, 8, h + 34);
      c.toBlob((b) => b && download(name + ".png", b, "image/png"));
    };
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(xml);
  };
  return (
    <Card title={title} icon={icon} className={className} extra={
      <div className="flex flex-wrap items-center gap-1">
        {extra}
        {table && <IconBtn label="查看数据表" active={showTable} onClick={() => setTable(!showTable)}><ITable size={14} /></IconBtn>}
        {table && <IconBtn label="下载 CSV" onClick={() => csv(name + ".csv", table)}><IDownload size={14} /></IconBtn>}
        <IconBtn label="导出图片" onClick={png}><IImage size={14} /></IconBtn>
        <IconBtn label="全屏" onClick={() => (document.fullscreenElement ? document.exitFullscreen() : box.current?.requestFullscreen?.())}><IFull size={14} /></IconBtn>
      </div>}>
      <div ref={box} className="chart-full">
        {showTable && table ? (
          <div className="max-h-64 overflow-auto text-xs">
            <table className="w-full text-left"><tbody>{table.map((r, i) => <tr key={i} className={cx("border-b border-line", i === 0 && "text-faint")}>{r.map((c, j) => <td key={j} className="py-1 pr-3">{c}</td>)}</tr>)}</tbody></table>
          </div>
        ) : children}
      </div>
    </Card>
  );
}

export function Spark({ data, w = 96, h = 28, title }: { data: number[]; w?: number; h?: number; title?: string }) {
  if (data.length < 2) return <span className="inline-block text-center text-xs text-faint" style={{ width: w }}>积累中</span>;
  const lo = Math.min(...data), hi = Math.max(...data);
  const X = (i: number) => 3 + (i / (data.length - 1)) * (w - 6);
  const Y = (v: number) => h - 4 - ((v - lo) / (hi - lo || 1)) * (h - 8);
  const d = data.map((v, i) => `${i ? "L" : "M"}${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join("");
  return (
    <svg width={w} height={h} aria-hidden>
      {title && <title>{title}</title>}
      <path d={d} fill="none" stroke="var(--accent)" strokeWidth="1.5" strokeLinejoin="round" />
      <circle cx={X(data.length - 1)} cy={Y(data[data.length - 1])} r="2.5" fill="var(--accent)" />
    </svg>
  );
}

export function Bars({ data, height = 200, format = num, labels }: {
  data: { label: string; values: number[] }[]; height?: number; format?: (v: number) => string; labels: { name: string; color: string }[];
}) {
  const [ref, W] = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  if (!data.length) return <div ref={ref}><Empty title="暂无数据" /></div>;
  const max = Math.max(1, ...data.map((d) => d.values.reduce((a, b) => a + b, 0)));
  const L = 48, B = 20, T = 6;
  const bw = (W - L) / data.length;
  const every = Math.ceil(data.length / (W < 420 ? 4 : 8));
  return (
    <div ref={ref} className="relative">
      <svg width={W} height={height} role="img" aria-label={labels.map((l) => l.name).join("、")} onPointerLeave={() => setHover(null)}>
        {[0, 0.5, 1].map((f) => {
          const y = T + (1 - f) * (height - T - B);
          return <g key={f}><line x1={L} x2={W} y1={y} y2={y} stroke="var(--line)" strokeDasharray="3 4" /><text x={L - 8} y={y + 4} fontSize="11" textAnchor="end" fill="var(--faint)">{format(max * f)}</text></g>;
        })}
        {data.map((d, i) => {
          let y = height - B;
          return (
            <g key={i} onPointerEnter={() => setHover(i)} onPointerDown={() => setHover(i)}>
              <rect x={L + i * bw} y={T} width={bw} height={height - T - B} fill={hover === i ? "var(--surface2)" : "transparent"} />
              {d.values.map((v, j) => {
                const h = (v / max) * (height - T - B);
                y -= h;
                return <rect key={j} x={L + i * bw + bw * 0.18} y={y} width={Math.max(1, bw * 0.64)} height={h} fill={labels[j].color} rx={Math.min(2, bw / 4)} />;
              })}
              {i % every === 0 && <text x={L + i * bw + bw / 2} y={height - 5} fontSize="11" textAnchor="middle" fill="var(--faint)">{d.label}</text>}
            </g>
          );
        })}
      </svg>
      {hover != null && data[hover] && (
        <div className="pointer-events-none absolute right-2 top-0 rounded-[10px] border border-line bg-surface/90 px-3 py-2 text-xs shadow-lg backdrop-blur">
          <div className="text-faint">{data[hover].label}</div>
          {labels.map((l, j) => <div key={j} className="flex justify-between gap-4"><span className="flex items-center gap-1.5"><i className="size-1.5 rounded-full" style={{ background: l.color }} />{l.name}</span><b>{format(data[hover].values[j])}</b></div>)}
        </div>
      )}
      <div className="mt-1 flex gap-3 text-xs text-sub">{labels.map((l) => <span key={l.name} className="flex items-center gap-1.5"><i className="size-2 rounded-full" style={{ background: l.color }} />{l.name}</span>)}</div>
    </div>
  );
}

export function BarList({ items, format = num }: { items: { label: ReactNode; value: number; color?: string; key: string | number; onClick?: () => void; note?: string }[]; format?: (v: number) => string }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <div className="space-y-2">
      {items.map((i) => (
        <button key={i.key} type="button" onClick={i.onClick} disabled={false} className={cx("block w-full text-left", !i.onClick && "cursor-default")}>
          <span className="flex justify-between gap-2 text-xs"><span className="truncate">{i.label}</span><span className="shrink-0 text-sub">{format(i.value)}{i.note && <span className="ml-1 text-faint">{i.note}</span>}</span></span>
          <span className="mt-1 block h-1.5 rounded-full bg-surface2"><span className="block h-full rounded-full transition-[width] duration-500" style={{ width: `${(i.value / max) * 100}%`, background: i.color ?? "var(--accent)" }} /></span>
        </button>
      ))}
    </div>
  );
}

const heat = (v: number) => (v <= 0 ? "var(--surface2)" : `color-mix(in srgb, var(--accent) ${Math.round(18 + v * 82)}%, var(--surface2))`);

export function WeekHeat({ cells }: { cells: { dow: number; hour: number; value: number }[] }) {
  const max = Math.max(...cells.map((c) => c.value), 1);
  const map = new Map(cells.map((c) => [c.dow * 24 + c.hour, c.value]));
  return (
    <div className="overflow-x-auto">
      <div className="grid min-w-[420px] gap-0.5 text-[11px] text-faint" style={{ gridTemplateColumns: "24px repeat(24, 1fr)" }}>
        {["日", "一", "二", "三", "四", "五", "六"].map((d, dow) => (
          <div key={d} className="contents">
            <span>{d}</span>
            {Array.from({ length: 24 }, (_, h) => {
              const v = map.get(dow * 24 + h);
              return <span key={h} className="h-4 rounded-sm" title={`周${d} ${h} 时：${v ? num(v) : "暂无采样"}`} style={{ background: heat(v ? v / max : 0) }} />;
            })}
          </div>
        ))}
        <span />
        {[0, 6, 12, 18].map((h) => <span key={h} style={{ gridColumn: "span 6" }}>{h} 时</span>)}
      </div>
    </div>
  );
}

export function CalendarHeat({ counts, end, onPick, picked }: { counts: Map<string, number>; end: number; onPick: (day: string) => void; picked?: string }) {
  const last = new Date(end * 1000);
  const start = new Date(last);
  start.setDate(start.getDate() - 52 * 7 - start.getDay());
  const days: string[] = [];
  for (const d = new Date(start); d <= last; d.setDate(d.getDate() + 1)) days.push(dayKey(d.getTime() / 1000));
  const max = Math.max(1, ...days.map((d) => counts.get(d) ?? 0));
  return (
    <div className="overflow-x-auto pb-1">
      <div className="grid min-w-[560px] grid-flow-col grid-rows-7 gap-[2px]" style={{ gridAutoColumns: "1fr" }}>
        {days.map((d) => {
          const v = counts.get(d) ?? 0;
          return <button key={d} type="button" aria-label={`${d} 发售 ${v} 款`} title={`${d}：${v} 款`} onClick={() => v && onPick(d)}
            className={cx("aspect-square w-full rounded-[2px]", picked === d && "ring-1 ring-ink", !v && "cursor-default")} style={{ background: heat(v / max) }} />;
        })}
      </div>
    </div>
  );
}
export const dayKey = (s: number) => new Date(s * 1000).toLocaleDateString("sv-SE", { timeZone: "Asia/Shanghai" });

/** 矩形树图（二分切割布局） */
export function Treemap({ items, height = 220, onPick }: { items: { id: number; label: string; value: number }[]; height?: number; onPick: (id: number) => void }) {
  const [ref, W] = useWidth();
  type R = { x: number; y: number; w: number; h: number; it: (typeof items)[0]; i: number };
  const out: R[] = [];
  const sorted = [...items].sort((a, b) => b.value - a.value);
  const split = (list: typeof items, x: number, y: number, w: number, h: number, offset: number) => {
    if (!list.length) return;
    if (list.length === 1) return void out.push({ x, y, w, h, it: list[0], i: offset });
    const total = list.reduce((a, b) => a + b.value, 0);
    let acc = 0, k = 0;
    while (k < list.length - 1 && acc + list[k].value / 2 < total / 2) acc += list[k++].value;
    k = Math.max(1, k);
    const f = list.slice(0, k).reduce((a, b) => a + b.value, 0) / total;
    if (w > h) {
      split(list.slice(0, k), x, y, w * f, h, offset);
      split(list.slice(k), x + w * f, y, w * (1 - f), h, offset + k);
    } else {
      split(list.slice(0, k), x, y, w, h * f, offset);
      split(list.slice(k), x, y + h * f, w, h * (1 - f), offset + k);
    }
  };
  split(sorted, 0, 0, W, height, 0);
  return (
    <div ref={ref} className="relative" style={{ height }}>
      {out.map((r) => (
        <button key={r.it.id} type="button" onClick={() => onPick(r.it.id)} title={`${r.it.label}：在线合计 ${num(r.it.value)}`}
          className="absolute overflow-hidden rounded-md border-2 border-surface p-1.5 text-left text-xs hover:brightness-125"
          style={{ left: r.x, top: r.y, width: r.w, height: r.h, background: `color-mix(in srgb, var(--accent) ${Math.max(8, 42 - r.i * 3)}%, var(--surface2))` }}>
          {r.w > 44 && r.h > 22 && <span className="block truncate font-semibold">{r.it.label}</span>}
          {r.w > 56 && r.h > 40 && <span className="block truncate text-sub">{num(r.it.value)}</span>}
        </button>
      ))}
    </div>
  );
}

export function Radar({ axes, series, size = 260 }: { axes: string[]; series: { name: string; values: number[]; color?: string }[]; size?: number }) {
  const c = size / 2, r = size / 2 - 50;
  const pt = (i: number, v: number) => {
    const a = (Math.PI * 2 * i) / axes.length - Math.PI / 2;
    return [c + Math.cos(a) * r * v, c + Math.sin(a) * r * v];
  };
  const poly = (vals: number[]) => vals.map((v, i) => pt(i, v).join(",")).join(" ");
  return (
    <svg width="100%" viewBox={`0 0 ${size} ${size}`} style={{ maxWidth: size }} className="mx-auto block" role="img" aria-label="雷达图">
      {[0.25, 0.5, 0.75, 1].map((k) => <polygon key={k} points={poly(axes.map(() => k))} fill="none" stroke="var(--line)" />)}
      {axes.map((a, i) => {
        const [x, y] = pt(i, 1.22);
        return <text key={a} x={x} y={y + 4} fontSize="12" textAnchor="middle" fill="var(--sub)">{a}</text>;
      })}
      {series.map((s, i) => (
        <polygon key={s.name} points={poly(s.values.map((v) => v / 100))} fill={s.color ?? COLORS[i % 4]} fillOpacity=".12" stroke={s.color ?? COLORS[i % 4]} strokeWidth="2">
          <title>{s.name}：{axes.map((a, k) => `${a} ${s.values[k]}`).join("，")}</title>
        </polygon>
      ))}
    </svg>
  );
}

export function Donut({ value, size = 44 }: { value: number; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 36 36" aria-label={`好评率 ${Math.round(value * 100)}%`}>
      <circle cx="18" cy="18" r="15" fill="none" stroke="var(--surface2)" strokeWidth="4" />
      <circle cx="18" cy="18" r="15" fill="none" stroke="var(--accent)" strokeWidth="4" pathLength="100" strokeDasharray={`${value * 100} 100`} transform="rotate(-90 18 18)" strokeLinecap="round" />
    </svg>
  );
}

export interface Dot { id: number; x: number; y: number; r: number; color: string; label: string }
/** 气泡散点图：Y 为对数轴，支持框选 */
export function Scatter({ dots, height = 440, onClick, onSelect }: { dots: Dot[]; height?: number; onClick: (id: number) => void; onSelect: (ids: number[]) => void }) {
  const [ref, W] = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const [box, setBox] = useState<[number, number, number, number] | null>(null);
  if (!dots.length) return <div ref={ref}><Empty title="没有符合条件的游戏" text="试着放宽筛选条件" /></div>;
  const L = 48, B = 28, T = 10, R = 12;
  const xmin = Math.max(0, Math.floor(Math.min(...dots.map((d) => d.x)) / 10) * 10);
  const ly = dots.map((d) => Math.log10(Math.max(1, d.y)));
  const ymin = Math.floor(Math.min(...ly)), ymax = Math.max(ymin + 1, Math.ceil(Math.max(...ly)));
  const X = (v: number) => L + ((v - xmin) / (100 - xmin || 1)) * (W - L - R);
  const Y = (v: number) => T + (1 - (Math.log10(Math.max(1, v)) - ymin) / (ymax - ymin)) * (height - T - B);
  const pos = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top] as const;
  };
  const h = dots.find((d) => d.id === hover);
  const zoneY = Y(10 ** (ymin + (ymax - ymin) * 0.45));
  return (
    <div ref={ref} className="relative">
      <svg width={W} height={height} role="img" aria-label="好评率与在线人数散点图" className="block select-none"
        onPointerDown={(e) => { if (e.pointerType === "mouse") { const [x, y] = pos(e); setBox([x, y, x, y]); } }}
        onPointerMove={(e) => { if (box) { const [x, y] = pos(e); setBox([box[0], box[1], x, y]); } }}
        onPointerLeave={() => setBox(null)}
        onPointerUp={() => {
          if (box && Math.abs(box[2] - box[0]) > 8) {
            const [a, b, c, d] = box;
            onSelect(dots.filter((p) => X(p.x) >= Math.min(a, c) && X(p.x) <= Math.max(a, c) && Y(p.y) >= Math.min(b, d) && Y(p.y) <= Math.max(b, d)).map((p) => p.id));
          }
          setBox(null);
        }}>
        {X(90) < W - R && <><rect x={X(90)} y={zoneY} width={W - R - X(90)} height={height - B - zoneY} fill="var(--gold)" opacity=".08" rx="6" />
          <text x={W - R - 6} y={height - B - 8} textAnchor="end" fontSize="11" fill="var(--gold)">高口碑 · 低热度</text></>}
        {Array.from({ length: ymax - ymin + 1 }, (_, i) => 10 ** (ymin + i)).map((v) => (
          <g key={v}><line x1={L} x2={W - R} y1={Y(v)} y2={Y(v)} stroke="var(--line)" strokeDasharray="3 4" /><text x={L - 8} y={Y(v) + 4} fontSize="11" textAnchor="end" fill="var(--faint)">{num(v)}</text></g>
        ))}
        {[0, 0.25, 0.5, 0.75, 1].map((f) => {
          const v = xmin + (100 - xmin) * f;
          return <text key={f} x={X(v)} y={height - 8} fontSize="11" textAnchor={f === 1 ? "end" : "middle"} fill="var(--faint)">{Math.round(v)}%</text>;
        })}
        {dots.map((d) => (
          <circle key={d.id} cx={X(d.x)} cy={Y(d.y)} r={d.r} fill={d.color} fillOpacity={hover === d.id ? 1 : 0.55} stroke={d.color} className="cursor-pointer"
            onPointerEnter={() => setHover(d.id)} onPointerLeave={() => setHover(null)} onClick={() => onClick(d.id)} />
        ))}
        {box && <rect x={Math.min(box[0], box[2])} y={Math.min(box[1], box[3])} width={Math.abs(box[2] - box[0])} height={Math.abs(box[3] - box[1])} fill="var(--accent)" fillOpacity=".1" stroke="var(--accent)" />}
      </svg>
      {h && (
        <div className="pointer-events-none absolute z-10 w-48 rounded-[10px] border border-line bg-surface/95 px-3 py-2 text-xs shadow-lg"
          style={{ left: Math.min(W - 200, Math.max(0, X(h.x) - 96)), top: Math.max(0, Y(h.y) - 70) }}>
          <b className="block truncate">{h.label}</b>
          <span className="text-sub">好评 {Math.round(h.x)}% · 在线 {num(h.y)}</span>
        </div>
      )}
    </div>
  );
}
