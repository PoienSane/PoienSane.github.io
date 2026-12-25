import { useEffect, useState, type ReactNode } from "react";
import { asset, assetAlt, iconUrl, useData, tagsOf } from "../lib/data";
import { pct, yuan } from "../lib/format";
import { navigate } from "../lib/router";
import { useStore } from "../lib/store";
import type { G, Game } from "../lib/types";
import { IBookmark, IBookmarked, ICompare, IExternal, IEye, IInfo } from "./icons";

export const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(" ");

export function Card({ title, icon, extra, children, className, id }: { title?: ReactNode; icon?: ReactNode; extra?: ReactNode; children: ReactNode; className?: string; id?: string }) {
  return (
    <section id={id} className={cx("min-w-0 rounded-xl border border-line bg-surface p-4", className)}>
      {(title || extra) && (
        <header className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-1.5 text-[15px] font-semibold">
            {icon && <span className="text-faint">{icon}</span>}
            {title}
          </h2>
          {extra}
        </header>
      )}
      {children}
    </section>
  );
}

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { id: T; label: ReactNode }[] }) {
  return (
    <div role="tablist" className="scrollbar-none flex max-w-full gap-1 overflow-x-auto border-b border-line">
      {items.map((i) => (
        <button key={i.id} role="tab" aria-selected={value === i.id} onClick={() => onChange(i.id)}
          className={cx("-mb-px shrink-0 border-b-2 px-3 py-2 transition-colors", value === i.id ? "border-accent font-semibold text-ink" : "border-transparent text-sub hover:text-ink")}>
          {i.label}
        </button>
      ))}
    </div>
  );
}

export function Seg<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { id: T; label: ReactNode; title?: string }[] }) {
  return (
    <div className="inline-flex shrink-0 rounded-lg bg-surface2 p-0.5 text-xs">
      {items.map((i) => (
        <button key={i.id} title={i.title} aria-pressed={value === i.id} onClick={() => onChange(i.id)}
          className={cx("flex items-center gap-1 rounded-md px-2 py-1", value === i.id ? "bg-surface font-semibold text-ink shadow-sm" : "text-sub hover:text-ink")}>
          {i.label}
        </button>
      ))}
    </div>
  );
}

export function IconBtn({ label, onClick, children, active, className }: { label: string; onClick?: (e: React.MouseEvent) => void; children: ReactNode; active?: boolean; className?: string }) {
  return (
    <button type="button" title={label} aria-label={label} aria-pressed={active}
      onClick={(e) => { e.stopPropagation(); e.preventDefault(); onClick?.(e); }}
      className={cx("inline-grid size-8 shrink-0 place-items-center rounded-lg transition-colors hover:bg-surface2", active ? "text-accent" : "text-faint hover:text-ink", className)}>
      {children}
    </button>
  );
}

export function Btn({ children, onClick, primary, disabled, className }: { children: ReactNode; onClick?: () => void; primary?: boolean; disabled?: boolean; className?: string }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled}
      className={cx("inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 transition-colors", primary ? "bg-accent font-semibold text-white hover:brightness-110" : "border border-line hover:bg-surface2", className)}>
      {children}
    </button>
  );
}

export const Chip = ({ children, onClick, active }: { children: ReactNode; onClick?: () => void; active?: boolean }) => {
  const c = cx("inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-0.5 text-xs", active ? "bg-accent/15 text-accent" : "bg-surface2 text-sub", onClick && "hover:text-ink");
  return onClick ? <button type="button" onClick={onClick} aria-pressed={active} className={c}>{children}</button> : <span className={c}>{children}</span>;
};

export const Hint = ({ text }: { text: string }) => (
  <span title={text} aria-label={text} tabIndex={0} className="inline-flex cursor-help text-faint"><IInfo size={14} /></span>
);

export function Delta({ v, digits }: { v: number | null | undefined; digits?: "rank" }) {
  if (v == null) return <span className="text-faint">—</span>;
  if (Math.abs(v) < (digits ? 1 : 0.005)) return <span className="text-faint">–</span>;
  const up = v > 0;
  return (
    <span className={cx("inline-flex items-center gap-0.5 text-xs", up ? "text-up" : "text-down")}>
      <svg width="8" height="8" viewBox="0 0 8 8" aria-label={up ? "上升" : "下降"}><path d={up ? "M4 1 8 7H0Z" : "M4 7 0 1h8Z"} fill="currentColor" /></svg>
      {digits ? Math.abs(v) : pct(Math.abs(v), false)}
    </span>
  );
}

export const Rank = ({ n }: { n: number }) => (
  <span className={cx("inline-grid size-6 shrink-0 place-items-center text-xs", n <= 3 ? "rounded-md border font-semibold" : "text-faint")}
    style={n <= 3 ? { color: ["var(--gold)", "#98a2b0", "#c07a45"][n - 1], borderColor: "currentColor" } : undefined}>
    {n}
  </span>
);

export const LowBadge = () => (
  <span title="当前价等于本站记录到的最低价" className="inline-flex items-center gap-1 rounded-md border border-gold/60 px-1.5 text-[11px] font-semibold text-gold">
    <svg width="10" height="10" viewBox="0 0 10 10"><path d="M5 0 9.5 1.5V5C9.5 7.5 7 9.3 5 10 3 9.3.5 7.5.5 5V1.5Z" fill="currentColor" /></svg>
    本站低价
  </span>
);
// 只有记录里出现过更高价格时，才能说当前是“本站低价”
export const isLow = (g: G) => !!g.pr && g.pr[2] > 0 && g.m.low != null && g.pr[0] <= g.m.low && g.ph.some((p) => p[1] > g.pr![0]);

export function PriceTag({ g, big }: { g: Game; big?: boolean }) {
  if (g.free) return <span className="text-sub">免费</span>;
  if (!g.pr) return <span className="text-faint">{g.soon ? "未发售" : "—"}</span>;
  const [f, i, off] = g.pr;
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      {off > 0 && <span className="rounded bg-up/15 px-1 text-xs font-semibold text-up">-{off}%</span>}
      <span className={cx("font-semibold", big && "text-3xl")}>{yuan(f)}</span>
      {off > 0 && <s className="text-xs text-faint">{yuan(i)}</s>}
    </span>
  );
}

/** 图片回退链：首选 → 备用 CDN → 下一张 → 渐变字母占位，任何位置不出现破图 */
export function GameImage({ g, kind = "capsule", className, eager }: { g: Game; kind?: "icon" | "capsule" | "header" | "portrait" | "hero"; className?: string; eager?: boolean }) {
  const list = {
    icon: [iconUrl(g), asset(g.c_), asset(g.h_)],
    capsule: [asset(g.c_), asset(g.h_)],
    header: [asset(g.h_), asset(g.c_)],
    portrait: [asset(g.p_), asset(g.h_)],
    hero: [asset(g.e_), asset(g.h_)],
  }[kind].filter(Boolean).flatMap((u) => (assetAlt(u) !== u ? [u, assetAlt(u)] : [u]));
  const [i, setI] = useState(0);
  useEffect(() => setI(0), [g.id, kind]);
  const hue = (g.id * 47) % 360;
  const bg = g.col ?? `hsl(${hue} 35% 35%)`;
  if (i >= list.length)
    return (
      <span role="img" aria-label={g.n} className={cx("grid shrink-0 place-items-center overflow-hidden font-semibold text-white", className)}
        style={{ background: `linear-gradient(135deg, ${bg}, hsl(${(hue + 50) % 360} 35% 22%))` }}>
        {[...g.n][0]}
      </span>
    );
  return <img src={list[i]} alt={g.n} loading={eager ? "eager" : "lazy"} onError={() => setI(i + 1)} className={cx("shrink-0 object-cover", className)} style={{ background: bg + "33" }} />;
}

export function Actions({ g, preview }: { g: G; preview?: boolean }) {
  const s = useStore();
  const w = s.isWatched(g.id);
  return (
    <span className="inline-flex">
      {preview && <IconBtn label="快速预览" onClick={() => s.setPreview(g.id)}><IEye size={16} /></IconBtn>}
      <IconBtn label={w ? "取消关注" : "关注"} active={w} onClick={() => s.toggleWatch(g.id, g.pr?.[0])}>
        <span key={String(w)} className={w ? "pop" : ""}>{w ? <IBookmarked size={16} /> : <IBookmark size={16} />}</span>
      </IconBtn>
      <IconBtn label="加入对比" active={s.compare.includes(g.id)} onClick={() => s.toggleCompare(g.id)}><ICompare size={16} /></IconBtn>
      <IconBtn label="在 Steam 打开" onClick={() => window.open(`https://store.steampowered.com/app/${g.id}/`, "_blank", "noopener")}><IExternal size={16} /></IconBtn>
    </span>
  );
}

export function openGame(id: number, e?: React.MouseEvent) {
  const img = (e?.currentTarget as HTMLElement | undefined)?.querySelector("img");
  navigate(`/game/${id}`, img as HTMLElement | null);
}

/** 紧凑游戏行 */
export function GameRow({ g, rank, right, sub }: { g: G; rank?: number; right?: ReactNode; sub?: ReactNode }) {
  const { cat } = useData();
  return (
    <a href={`#/game/${g.id}`} onClick={(e) => { e.preventDefault(); openGame(g.id, e); }}
      className="group flex items-center gap-3 rounded-lg border-b border-line/60 px-1 py-2 last:border-0 hover:bg-surface2">
      {rank != null && <Rank n={rank} />}
      <GameImage g={g} className="h-8 w-[68px] rounded" />
      <span className="min-w-0 flex-1">
        <span className="block truncate" title={g.en}>{g.n}</span>
        <span className="block truncate text-xs text-faint">{sub ?? tagsOf(cat, g, 2).join(" · ")}</span>
      </span>
      {right && <span className="shrink-0 text-right">{right}</span>}
    </a>
  );
}

/** 折扣/推荐卡片 */
export function GameCard({ g, note, className }: { g: G; note?: ReactNode; className?: string }) {
  return (
    <a href={`#/game/${g.id}`} onClick={(e) => { e.preventDefault(); openGame(g.id, e); }}
      className={cx("group relative block min-w-0 overflow-hidden rounded-xl border border-line bg-surface transition-transform hover:-translate-y-0.5", className)}>
      <GameImage g={g} kind="header" className="aspect-[460/215] w-full" />
      <span className="row-actions absolute right-1 top-1 rounded-lg bg-surface/90"><Actions g={g} preview /></span>
      <span className="block p-3">
        <span className="block truncate font-semibold" title={g.en}>{g.n}</span>
        <span className="mt-1 flex items-center justify-between gap-2"><PriceTag g={g} />{isLow(g) && <LowBadge />}</span>
        <span className="mt-1.5 flex items-center justify-between gap-2 text-xs text-faint">
          <span>{g.m.rate != null ? `好评 ${Math.round(g.m.rate * 100)}%` : "暂无评价"}</span>
          <span title="值得入手分：好评 40% + 价格 35% + 热度趋势 25%">入手分 <b className="text-ink">{g.m.worth}</b></span>
        </span>
        {note && <span className="mt-2 block border-t border-line pt-2 text-xs text-sub">{note}</span>}
      </span>
    </a>
  );
}

export function Empty({ title, text, action }: { title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-4 py-10 text-center">
      <svg width="96" height="56" viewBox="0 0 96 56" fill="none" stroke="var(--faint)" strokeWidth="1.5" strokeLinecap="round" aria-hidden>
        <path d="M6 48h84M14 48V34m14 14V22m14 26V30" opacity=".5" />
        <circle cx="66" cy="22" r="13" /><path d="m76 32 10 10" />
      </svg>
      <p className="mt-3 font-semibold">{title}</p>
      {text && <p className="mt-1 max-w-sm text-xs text-sub">{text}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

export function Stat({ label, value, sub, hint, children }: { label: string; value: ReactNode; sub?: ReactNode; hint?: string; children?: ReactNode }) {
  return (
    <div className="min-w-0 rounded-xl border border-line bg-surface p-3">
      <div className="flex items-center gap-1 text-xs text-faint">{label}{hint && <Hint text={hint} />}</div>
      <div className="mt-1 truncate text-2xl font-semibold leading-tight">{value}</div>
      <div className="mt-0.5 min-h-5 text-xs text-sub">{sub}</div>
      {children}
    </div>
  );
}
