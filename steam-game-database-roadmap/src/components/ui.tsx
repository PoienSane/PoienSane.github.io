import { useEffect, useMemo, useState, type ReactNode } from "react";
import { cn } from "../utils/cn";
import { compare, go, num, toggleCompare, toggleWatch, watchlist, yuan } from "../lib/app";
import { F, iconUrl, imageChain, useData, type Game } from "../lib/data";
import { ICompare, IInfo, IWatch, IWatched } from "./icons";

export function GameImage({ g, kind = "wide", className, icon }: { g: Game; kind?: "wide" | "portrait" | "hero"; className?: string; icon?: boolean }) {
  const chain = useMemo(() => (icon && g.icon ? [iconUrl(g), ...imageChain(g)] : imageChain(g, kind)), [g.id, g.header, kind, icon]);
  const [i, setI] = useState(0);
  const [ok, setOk] = useState(false);
  useEffect(() => { setI(0); setOk(false); }, [chain]);
  const hue = (g.id * 47) % 360;
  return (
    <span className={cn("relative block overflow-hidden rounded-md shrink-0", className)} style={{ background: `linear-gradient(135deg,hsl(${hue} 30% 32%),hsl(${(hue + 40) % 360} 35% 20%))` }}>
      {!ok && <span className="absolute inset-0 grid place-items-center text-sm font-semibold text-white/80">{g.name.slice(0, 1)}</span>}
      {i < chain.length && (
        <img src={chain[i]} alt={g.name} loading="lazy" decoding="async" onLoad={() => setOk(true)} onError={() => setI(i + 1)}
          className={cn("absolute inset-0 h-full w-full object-cover transition-opacity duration-300", ok ? "opacity-100" : "opacity-0")} />
      )}
    </span>
  );
}

export function Price({ g, className }: { g: Game; className?: string }) {
  if (g.flags & F.soon) return <span className={cn("text-mute", className)}>未发售</span>;
  return (
    <span className={cn("inline-flex items-center justify-end gap-1.5 whitespace-nowrap", className)}>
      {g.discount > 0 && <span className="rounded bg-up/15 px-1 text-xs font-semibold text-up">-{g.discount}%</span>}
      {g.discount > 0 && <s className="hidden text-xs text-faint sm:inline">{yuan(g.original)}</s>}
      <span className="font-semibold">{yuan(g.price)}</span>
    </span>
  );
}
export function Rating({ pct, count, showCount = true }: { pct: number; count: number; showCount?: boolean }) {
  if (pct < 0) return <span className="text-faint">暂无评测</span>;
  const color = pct >= 80 ? "text-up" : pct >= 60 ? "text-gold" : "text-down";
  return (
    <span className="whitespace-nowrap">
      <span className={cn("font-semibold", color)}>{pct}%</span>
      {showCount && <span className="ml-1 text-xs text-faint">{count < 10 ? "样本少" : num(count)}</span>}
    </span>
  );
}
export function Delta({ v, suffix = "" }: { v: number | null; suffix?: string }) {
  if (v === null) return <span className="rounded-full border border-accent/40 px-1.5 text-[10px] font-semibold text-accent">NEW</span>;
  if (!v) return <span className="inline-block h-0.5 w-2 bg-faint align-middle" />;
  return (
    <span className={cn("inline-flex items-center gap-1 text-xs", v > 0 ? "text-up" : "text-down")}>
      <svg width="8" height="7" viewBox="0 0 8 7" aria-label={v > 0 ? "上升" : "下降"}><path d={v > 0 ? "M4 0l4 7H0z" : "M4 7L0 0h8z"} fill="currentColor" /></svg>
      {Math.abs(v)}{suffix}
    </span>
  );
}

export function Actions({ g, className }: { g: Game; className?: string }) {
  const w = watchlist.use().some((x) => x.id === g.id);
  const c = compare.use().includes(g.id);
  return (
    <span className={cn("inline-flex", className)} onClick={(e) => { e.stopPropagation(); e.preventDefault(); }}>
      <button className="icon-btn" data-on={w} title={w ? "取消关注" : "关注"} aria-label="关注" onClick={() => toggleWatch(g.id, g.price)}>
        {w ? <IWatched /> : <IWatch />}
      </button>
      <button className="icon-btn" data-on={c} title={c ? "移出对比" : "加入对比"} aria-label="对比" onClick={() => toggleCompare(g.id)}><ICompare /></button>
    </span>
  );
}

export function TagList({ g, n = 3 }: { g: Game; n?: number }) {
  const { meta } = useData();
  return <span className="truncate text-xs text-faint">{g.tags.map((t) => meta.tags[t]).filter(Boolean).slice(0, n).join(" · ")}</span>;
}

export function GameCard({ g, sub }: { g: Game; sub?: ReactNode }) {
  return (
    <div className="card group fade cursor-pointer overflow-hidden transition hover:-translate-y-0.5 hover:border-accent/50" onClick={() => go(`/game/${g.id}`)} role="link" tabIndex={0} onKeyDown={(e) => e.key === "Enter" && go(`/game/${g.id}`)}>
      <div className="relative">
        <GameImage g={g} className="aspect-[460/215] w-full rounded-none" />
        {g.discount > 0 && <span className="absolute left-2 top-2 rounded bg-[#1a7f37] px-1.5 py-0.5 text-xs font-semibold text-white">-{g.discount}%</span>}
        <Actions g={g} className="absolute right-1 top-1 rounded-lg bg-surface/90 opacity-100 md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100" />
      </div>
      <div className="space-y-1 p-3">
        <div className="truncate font-semibold" title={g.name}>{g.name}</div>
        <div className="flex items-center justify-between gap-2">
          <Rating pct={g.pct} count={g.count} />
          <Price g={g} />
        </div>
        <div className="flex h-4 items-center justify-between gap-2 text-xs text-faint">{sub ?? <><TagList g={g} />{g.players > 0 && <span className="flex shrink-0 items-center gap-1" title="当前在线"><i className="live-dot" />{num(g.players)} 在线</span>}</>}</div>
      </div>
    </div>
  );
}

export function Section({ title, icon, extra, children, className, info }: { title: ReactNode; icon?: ReactNode; extra?: ReactNode; children: ReactNode; className?: string; info?: string }) {
  return (
    <section className={cn("card min-w-0 p-4", className)}>
      <header className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-1.5 text-[15px] font-semibold">
          <span className="text-mute">{icon}</span>{title}
          {info && <span className="text-faint" title={info} tabIndex={0} aria-label={info}><IInfo size={14} /></span>}
        </h2>
        {extra}
      </header>
      {children}
    </section>
  );
}
export function Tabs<T extends string>({ items, value, onChange }: { items: [T, string][]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="no-scrollbar flex gap-4 overflow-x-auto border-b border-line" role="tablist">
      {items.map(([k, label]) => (
        <button key={k} role="tab" aria-selected={k === value} onClick={() => onChange(k)}
          className={cn("-mb-px whitespace-nowrap border-b-2 px-1 py-2 text-sm transition-colors", k === value ? "border-accent font-semibold" : "border-transparent text-mute hover:text-fg")}>
          {label}
        </button>
      ))}
    </div>
  );
}
export function Empty({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 py-10 text-center">
      <svg width="88" height="56" viewBox="0 0 88 56" fill="none" stroke="var(--faint)" strokeWidth="1.5" strokeLinecap="round" aria-hidden>
        <path d="M4 50h80M14 50V34M30 50V24M46 50V38" opacity=".6" /><circle cx="62" cy="22" r="13" /><path d="M72 32l10 10" />
      </svg>
      <div className="font-semibold">{title}</div>
      {hint && <div className="max-w-md text-xs text-mute">{hint}</div>}
      {action}
    </div>
  );
}
export const Skeleton = ({ h = 200 }: { h?: number }) => <div className="skeleton w-full" style={{ height: h }} />;
export function Stat({ label, value, sub, children }: { label: string; value: ReactNode; sub?: ReactNode; children?: ReactNode }) {
  return (
    <div className="min-w-0 p-3">
      <div className="text-xs text-mute">{label}</div>
      <div className="truncate text-xl font-semibold leading-8">{value}</div>
      <div className="min-h-4 text-xs text-faint">{sub}</div>
      {children}
    </div>
  );
}

/** 窗口滚动虚拟列表 */
export function VirtualList<T>({ items, height, render }: { items: T[]; height: number; render: (item: T, index: number) => ReactNode }) {
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  const [range, setRange] = useState([0, 30]);
  useEffect(() => {
    if (!el) return;
    const update = () => {
      const top = -el.getBoundingClientRect().top;
      const a = Math.max(0, Math.floor(top / height) - 8);
      const b = Math.max(0, Math.ceil((top + innerHeight) / height) + 8);
      setRange((r) => (r[0] === a && r[1] === b ? r : [a, b]));
    };
    update();
    addEventListener("scroll", update, { passive: true });
    addEventListener("resize", update);
    return () => { removeEventListener("scroll", update); removeEventListener("resize", update); };
  }, [el, height, items]);
  return (
    <div ref={setEl} style={{ height: items.length * height, position: "relative" }}>
      {items.slice(range[0], range[1]).map((item, i) => (
        <div key={range[0] + i} style={{ position: "absolute", top: (range[0] + i) * height, height, left: 0, right: 0 }}>{render(item, range[0] + i)}</div>
      ))}
    </div>
  );
}
