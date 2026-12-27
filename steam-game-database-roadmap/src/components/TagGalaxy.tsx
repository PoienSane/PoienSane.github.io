/**
 * 类型星图：替代原来的气泡图。
 * - 气泡云：螺旋装填，任意两圆不相交，名称写在圆内（放不下就换行，再放不下只留指向提示）。
 * - 口碑象限：x = 游戏数量（对数）、y = 中位好评，做碰撞松弛后再夹回画布，保证不出界、不互相盖住。
 */
import { ArrowRight, Filter } from "lucide-react";
import { useMemo, useState } from "react";
import { F, useData, type Game } from "../lib/data";
import { cn, median, num, yuan } from "../lib/util";
import { useWidth } from "./charts";
import { Img, Seg } from "./ui";

export interface TagStat { t: number; n: number; rev: number; pct: number }
type Mode = "cloud" | "quad";
type Metric = "n" | "rev";
interface Node extends TagStat { label: string; x: number; y: number; r: number }

/** 口碑色：≤68% 偏红，≥92% 青绿，中间平滑过渡 */
export const ratingHue = (pct: number, lo = 76, hi = 89) => {
  // 按当前展示类型的实际区间拉开色差：红 → 琥珀 → 绿 → 青蓝
  const k = Math.max(0, Math.min(1, (pct - lo) / (hi - lo || 1)));
  return Math.round(k < 0.5 ? 12 + k * 2 * 58 : 70 + (k - 0.5) * 2 * 128);
};

function pack(items: { r: number }[], aspect: number) {
  const placed: { x: number; y: number; r: number }[] = [];
  const out = items.map(({ r }, i) => {
    if (!i) { placed.push({ x: 0, y: 0, r }); return { x: 0, y: 0 }; }
    for (let a = 0; ; a += 5 / Math.max(5, 2.2 * a)) {
      const d = 2.2 * a;
      const x = Math.cos(a) * d * aspect, y = Math.sin(a) * d;
      if (placed.every((p) => (p.x - x) ** 2 + (p.y - y) ** 2 >= (p.r + r + 2.5) ** 2)) {
        placed.push({ x, y, r });
        return { x, y };
      }
    }
  });
  return { out, placed };
}

function cloudLayout(stats: (TagStat & { label: string })[], w: number, h: number, metric: Metric): Node[] {
  const max = Math.max(1, ...stats.map((s) => s[metric]));
  const raw = stats.map((s) => ({ r: 30 + Math.sqrt(s[metric] / max) * 62 }));
  const { out, placed } = pack(raw, Math.max(0.8, Math.min(2.4, w / h)));
  const x0 = Math.min(...placed.map((p) => p.x - p.r)), x1 = Math.max(...placed.map((p) => p.x + p.r));
  const y0 = Math.min(...placed.map((p) => p.y - p.r)), y1 = Math.max(...placed.map((p) => p.y + p.r));
  const k = Math.min((w - 8) / (x1 - x0), (h - 8) / (y1 - y0), 1.5);
  return stats.map((s, i) => ({ ...s, r: raw[i].r * k, x: w / 2 + (out[i].x - (x0 + x1) / 2) * k, y: h / 2 + (out[i].y - (y0 + y1) / 2) * k }));
}

function quadLayout(stats: (TagStat & { label: string })[], w: number, h: number, metric: Metric) {
  const L = 44, R = 12, T = 12, B = 30;
  const max = Math.max(1, ...stats.map((s) => s[metric]));
  const lx = stats.map((s) => Math.log10(s.n));
  const x0 = Math.min(...lx), x1 = Math.max(...lx);
  const y0 = Math.floor(Math.min(...stats.map((s) => s.pct)) - 2), y1 = Math.min(100, Math.ceil(Math.max(...stats.map((s) => s.pct)) + 2));
  const rk = Math.max(0.55, Math.min(1.1, w / 900));
  const rs = stats.map((s) => (15 + Math.sqrt(s[metric] / max) * 26) * rk);
  const X = (n: number) => L + 34 * rk + ((Math.log10(n) - x0) / (x1 - x0 || 1)) * (w - L - R - 68 * rk);
  const Y = (p: number) => T + 30 * rk + (1 - (p - y0) / (y1 - y0 || 1)) * (h - T - B - 60 * rk);
  const home = stats.map((s) => ({ x: X(s.n), y: Y(s.pct) }));
  const pos = home.map((p) => ({ ...p }));
  for (let it = 0; it < 260; it++) {
    const pull = it < 200 ? 0.02 : 0;
    for (let i = 0; i < pos.length; i++) {
      pos[i].x += (home[i].x - pos[i].x) * pull;
      pos[i].y += (home[i].y - pos[i].y) * pull;
    }
    for (let i = 0; i < pos.length; i++) {
      for (let j = i + 1; j < pos.length; j++) {
        const dx = pos[j].x - pos[i].x || 0.01, dy = pos[j].y - pos[i].y || 0.01;
        const d = Math.hypot(dx, dy), min = rs[i] + rs[j] + 2;
        if (d >= min) continue;
        const push = ((min - d) / d) * 0.5;
        pos[i].x -= dx * push; pos[i].y -= dy * push;
        pos[j].x += dx * push; pos[j].y += dy * push;
      }
    }
    for (let i = 0; i < pos.length; i++) {
      pos[i].x = Math.max(L + rs[i], Math.min(w - R - rs[i], pos[i].x));
      pos[i].y = Math.max(T + rs[i], Math.min(h - B - rs[i], pos[i].y));
    }
  }
  const medN = median(stats.map((s) => s.n)), medP = median(stats.map((s) => s.pct));
  return {
    nodes: stats.map((s, i) => ({ ...s, ...pos[i], r: rs[i] })) as Node[],
    axis: { L, R, T, B, midX: X(medN), midY: Y(medP), ticks: [0, 1, 2, 3, 4].map((i) => { const v = y0 + ((y1 - y0) * i) / 4; return { v, y: Y(v) }; }), lo: Math.min(...stats.map((s) => s.n)), hi: Math.max(...stats.map((s) => s.n)) },
  };
}

/** 名称分行：按圆的可用宽度决定字号与断行 */
function fit(label: string, r: number): { size: number; lines: string[] } | null {
  const width = (s: string) => [...s].reduce((a, c) => a + (c.charCodeAt(0) > 255 ? 1 : 0.58), 0);
  const size = Math.max(10.5, Math.min(16, r / 3.1));
  const room = (r * 1.72) / size;
  if (width(label) <= room) return { size, lines: [label] };
  const chars = [...label];
  const half = Math.ceil(chars.length / 2);
  // 有空格时优先按词断行，避免把英文单词从中间劈开
  const space = label.lastIndexOf(" ");
  const two = space > 0 ? [label.slice(0, space), label.slice(space + 1)] : [chars.slice(0, half).join(""), chars.slice(half).join("")];
  if (r > 21 && two.every((s) => width(s) <= room)) return { size, lines: two };
  return r > 18 ? { size: 10.5, lines: [chars.slice(0, 2).join("") + "…"] } : null;
}

export default function TagGalaxy({ stats, selected, onSelect, onApply }: {
  stats: TagStat[]; selected: number; onSelect: (t: number) => void; onApply: (t: number) => void;
}) {
  const data = useData();
  const [mode, setMode] = useState<Mode>("cloud");
  const [metric, setMetric] = useState<Metric>("n");
  const [ref, w] = useWidth<HTMLDivElement>();
  const [hot, setHot] = useState<number | null>(null);
  const narrow = w < 560;
  const h = narrow ? 440 : 520;
  const list = useMemo(() => stats.slice(0, narrow ? 26 : 44).map((s) => ({ ...s, label: data.meta.tags[s.t] ?? String(s.t) })), [stats, narrow, data.meta]);
  const view = useMemo(() => {
    if (!list.length) return null;
    if (mode === "cloud") return { nodes: cloudLayout(list, w, h, metric), axis: null };
    return quadLayout(list, w, h, metric);
  }, [list, w, h, mode, metric]);
  const active = list.find((s) => s.t === selected) ?? list[0];
  const range = useMemo(() => {
    const p = list.map((s) => s.pct).sort((a, b) => a - b);
    return [p[Math.floor(p.length * 0.05)] ?? 76, p[Math.floor(p.length * 0.95)] ?? 89] as const;
  }, [list]);

  const info = useMemo(() => {
    if (!active) return null;
    const games: Game[] = data.games.filter((g) => g.tags.includes(active.t));
    const paid = games.filter((g) => g.price > 0).map((g) => g.original || g.price);
    const top = games.filter((g) => g.count >= 500).sort((a, b) => b.wilson * Math.log10(b.count) - a.wilson * Math.log10(a.count)).slice(0, 5);
    let cnCount = 0, sale = 0, hit = 0;
    for (const g of games) { if (g.flags & F.cnUI) cnCount++; if (g.discount > 0) sale++; if (g.count >= 1000) hit++; }
    return { price: median(paid), cn: games.length ? cnCount / games.length : 0, sale, hit: games.length ? hit / games.length : 0, top };
  }, [active?.t, data.games]);

  if (!view || !active) return <div ref={ref} className="grid h-60 place-items-center text-faint">暂无可绘制的类型</div>;
  const hovered = view.nodes.find((n) => n.t === hot);

  return (
    <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_320px]">
      <div className="min-w-0">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <Seg value={mode} onChange={setMode} options={[["cloud", "气泡云"], ["quad", "口碑象限"]]} />
          <Seg value={metric} onChange={setMetric} options={[["n", "面积 = 游戏数"], ["rev", "面积 = 评测量"]]} />
          <span className="ml-auto flex items-center gap-2 text-[12px] text-faint">
            中位好评 {Math.round(range[0])}%
            <i className="h-2 w-24 rounded-full" style={{ background: "linear-gradient(90deg,hsl(12 55% 40%),hsl(41 55% 40%),hsl(70 55% 36%),hsl(134 55% 36%),hsl(198 55% 40%))" }} />
            {Math.round(range[1])}%
          </span>
        </div>
        <div ref={ref} className="relative min-w-0 overflow-hidden rounded-xl border border-line bg-bg" style={{ height: h }}>
          <svg width={w} height={h} className="block select-none" onPointerLeave={() => setHot(null)}>
            {view.axis && (
              <g>
                {view.axis.ticks.map((t) => (
                  <g key={t.v}><line x1={view.axis!.L} x2={w - view.axis!.R} y1={t.y} y2={t.y} stroke="var(--line)" strokeDasharray="2 5" /><text x={view.axis!.L - 7} y={t.y + 4} textAnchor="end" fontSize="11.5" fill="var(--faint)">{t.v.toFixed(0)}%</text></g>
                ))}
                <line x1={view.axis.midX} x2={view.axis.midX} y1={view.axis.T} y2={h - view.axis.B} stroke="var(--faint)" strokeDasharray="4 4" opacity=".6" />
                <line x1={view.axis.L} x2={w - view.axis.R} y1={view.axis.midY} y2={view.axis.midY} stroke="var(--faint)" strokeDasharray="4 4" opacity=".6" />
                {([["小而美 · 供给少口碑高", view.axis.L + 6, view.axis.T + 12, "start"], ["热门优等生", w - view.axis.R - 6, view.axis.T + 12, "end"], ["冷门慎选", view.axis.L + 6, h - view.axis.B - 6, "start"], ["红海 · 供给多口碑低", w - view.axis.R - 6, h - view.axis.B - 6, "end"]] as const).map(([text, x, y, anchor]) => (
                  <text key={text} x={x} y={y} textAnchor={anchor} fontSize="12" fontWeight="600" fill="var(--faint)">{text}</text>
                ))}
                <text x={view.axis.L} y={h - 9} fontSize="11.5" fill="var(--faint)">{num(view.axis.lo)} 款</text>
                <text x={w - view.axis.R} y={h - 9} textAnchor="end" fontSize="11.5" fill="var(--faint)">游戏数量 → {num(view.axis.hi)} 款</text>
              </g>
            )}
            {view.nodes.map((n, i) => {
              const on = n.t === active.t;
              const hover = n.t === hot;
              const text = fit(n.label, n.r);
              const hue = ratingHue(n.pct, ...range);
              const sub = text && n.r >= 34 && text.lines.length === 1;
              return (
                <g key={n.t} role="button" tabIndex={0} aria-pressed={on} aria-label={`${n.label}：${num(n.n)} 款，中位好评 ${Math.round(n.pct)}%`}
                  className="cursor-pointer outline-none focus-visible:[&>g>circle]:stroke-white"
                  style={{ transform: `translate(${n.x}px, ${n.y}px)`, transition: "transform .6s cubic-bezier(.2,.8,.2,1)" }}
                  onPointerEnter={() => setHot(n.t)} onFocus={() => setHot(n.t)} onBlur={() => setHot(null)}
                  onClick={() => onSelect(n.t)} onDoubleClick={() => onApply(n.t)}
                  onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect(n.t); } }}>
                  <g className="pop" style={{ animationDelay: `${Math.min(i * 14, 500)}ms` }}>
                    <circle r={Math.max(0, n.r - 1)} fill={`hsl(${hue} 55% ${hover || on ? 46 : 36}%)`} stroke={on ? "var(--fg)" : `hsl(${hue} 60% 58%)`} strokeWidth={on ? 2.5 : 1} strokeOpacity={on ? 1 : 0.55} style={{ transition: "r .5s, fill .15s" }} />
                    {text && (
                      <g className="pointer-events-none" fill="#fff" textAnchor="middle">
                        {text.lines.map((line, k) => (
                          <text key={k} y={(k - (text.lines.length - 1) / 2) * (text.size + 2) + text.size * 0.36 - (sub ? 7 : 0)} fontSize={text.size} fontWeight="650">{line}</text>
                        ))}
                        {sub && <text y={text.size * 0.36 + 10} fontSize={Math.max(10, text.size - 3)} opacity=".82">{Math.round(n.pct)}%</text>}
                      </g>
                    )}
                  </g>
                </g>
              );
            })}
          </svg>
          {hovered && (
            <div className="tip-card pointer-events-none absolute z-10 w-max max-w-[230px] px-2.5 py-1.5 text-[12.5px]"
              style={{ left: Math.max(6, Math.min(w - 236, hovered.x - 100)), top: hovered.y - hovered.r - 68 < 6 ? Math.min(h - 70, hovered.y + hovered.r + 6) : hovered.y - hovered.r - 68 }}>
              <b className="block truncate text-[13.5px]">{hovered.label}</b>
              <div className="text-mute">{num(hovered.n)} 款 · 中位好评 {Math.round(hovered.pct)}%</div>
              <div className="text-faint">累计 {num(hovered.rev)} 条评测</div>
            </div>
          )}
        </div>
        <p className="m-0 mt-1.5 text-[12px] text-faint">单击查看右侧详情，双击按该类型重算整页。展示游戏数最多的 {list.length} 个类型。</p>
      </div>

      {info && (
        <aside key={active.t} className="fade flex min-w-0 flex-col gap-2.5 rounded-xl border border-line bg-bg p-3">
          <div className="flex items-center gap-2.5">
            <i className="h-9 w-9 shrink-0 rounded-full" style={{ background: `hsl(${ratingHue(active.pct, ...range)} 55% 42%)` }} />
            <div className="min-w-0">
              <div className="truncate text-[18px] font-bold leading-tight">{active.label}</div>
              <div className="text-[12.5px] text-faint">{num(active.n)} 款游戏 · {num(active.rev)} 条评测</div>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {[["中位好评", `${Math.round(active.pct)}%`], ["中位原价", info.price > 0 ? yuan(info.price) : "—"], ["支持中文", `${Math.round(info.cn * 100)}%`], ["千评以上", `${(info.hit * 100).toFixed(1)}%`]].map(([k, v]) => (
              <div key={k} className="rounded-lg bg-raise px-2.5 py-1.5">
                <div className="text-[12px] text-faint">{k}</div>
                <div className="num text-[17px] font-bold">{v}</div>
              </div>
            ))}
          </div>
          <div className="min-h-0 flex-1">
            <div className="mb-1 text-[12px] text-faint">代表作（口碑 × 热度）</div>
            {info.top.map((g) => (
              <a key={g.id} href={`#/game/${g.id}`} className="row flex items-center gap-2 p-1">
                <Img g={g} className="h-[34px] w-[72px] shrink-0 rounded" />
                <span className="min-w-0 flex-1 truncate text-[13px]">{g.name}</span>
                <b className="num text-[12.5px] text-up">{g.pct}%</b>
              </a>
            ))}
            {!info.top.length && <div className="text-[13px] text-mute">全库加载后显示。</div>}
          </div>
          <div className={cn("grid grid-cols-2 gap-1.5")}>
            <button className="btn btn-main" onClick={() => onApply(active.t)}><Filter size={14} />按此类型分析</button>
            <a className="btn" href={`#/library?tags=${active.t}`}>游戏库<ArrowRight size={14} /></a>
          </div>
        </aside>
      )}
    </div>
  );
}
