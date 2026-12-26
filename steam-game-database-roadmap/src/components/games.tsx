import {
  Bookmark, BookmarkCheck, ChevronDown, Download, ImageOff, LayoutGrid, List, Plus, Scale, Search, SlidersHorizontal, X,
} from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  DECK, F, allLoaded, deckOf, iconUrl, imageChain, isNew, loadAll, loadDetail, reviewColor, useData, yearOf, type Detail, type Game,
} from "../lib/data";
import { compare, saved, toggleCompare, toggleWatch, watchlist } from "../lib/user";
import {
  cn, dateOfDay, density, exportCSV, go, num, queryKey, setQuery, settings, toast, today, useIsMobile, useRoute, yuan,
} from "../lib/util";
import { useInView } from "./charts";
import { Drawer, Empty, Seg, useMore } from "./ui";

export function GameImage({
  g, className, kind = "wide", rounded = "rounded-md", scrim = false, sizes = "(max-width: 640px) 45vw, (max-width: 1280px) 22vw, 300px",
}: {
  g: { id: number; header: string; name?: string; icon?: string }; className?: string; kind?: "wide" | "hero" | "portrait" | "thumb" | "shot";
  rounded?: string; scrim?: boolean; sizes?: string;
}) {
  const art = settings.use().art;
  const urls = useMemo(() => (art ? imageChain(g, kind === "shot" ? "hero" : kind) : []), [g.id, g.header, kind, art]);
  const [i, setI] = useState(0);
  const [ok, setOk] = useState(false);
  useEffect(() => {
    setI(0);
    setOk(false);
  }, [urls]);
  const hue = (g.id * 47) % 360;
  return (
    <span
      className={cn("relative block shrink-0 overflow-hidden bg-raise", rounded, scrim && "media", className)}
      style={art ? undefined : { background: `linear-gradient(135deg,hsl(${hue} 26% 32%),hsl(${(hue + 46) % 360} 30% 20%))` }}
    >
      {!ok && (
        <span className="absolute inset-0 grid place-items-center text-[12.5px] font-semibold text-white/75">
          {art ? (i >= urls.length ? <ImageOff size={14} /> : "") : (g.name?.slice(0, 2) ?? "")}
        </span>
      )}
      {i < urls.length && (
        <img
          src={urls[i]}
          alt={g.name ? `${g.name} 封面` : ""}
          loading="lazy"
          decoding="async"
          sizes={sizes}
          onLoad={() => setOk(true)}
          onError={() => setI((x) => x + 1)}
          className={cn("absolute inset-0 h-full w-full object-cover", ok ? "opacity-100" : "opacity-0")}
        />
      )}
    </span>
  );
}

export function Price({ g, className }: { g: Pick<Game, "price" | "discount" | "original" | "flags">; className?: string }) {
  if (g.flags & F.soon) return <span className={cn("text-mute", className)}>未发售</span>;
  return (
    <span className={cn("inline-flex items-center justify-end gap-1 whitespace-nowrap", className)}>
      {g.discount > 0 && <span className="rounded bg-good/12 px-1 py-px text-[11px] font-medium text-good">-{g.discount}%</span>}
      {g.discount > 0 && g.original > 0 && <s className="hidden text-[11px] text-faint sm:inline">{yuan(g.original)}</s>}
      <span className="font-medium">{yuan(g.price)}</span>
    </span>
  );
}

export function Rating({ pct, count, showCount = true, className }: { pct: number; count: number; showCount?: boolean; className?: string }) {
  if (pct < 0) return <span className={cn("text-faint", className)}>暂无评测</span>;
  return (
    <span className={cn("inline-flex items-center gap-1 whitespace-nowrap", className)}>
      <i className="h-1.5 w-1.5 rounded-full" style={{ background: reviewColor(pct) }} />
      <span>{pct}%</span>
      {showCount && <span className="text-[11px] text-faint">{count < 10 ? "样本少" : num(count)}</span>}
    </span>
  );
}

export function Actions({ g, className, compact }: { g: Game; className?: string; compact?: boolean }) {
  const watched = watchlist.use().some((w) => w.id === g.id);
  const inCmp = compare.use().includes(g.id);
  return (
    <span className={cn("inline-flex shrink-0", className)} onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        className={cn("icon-btn", compact && "!h-7 !w-7", watched && "!text-accent")}
        aria-pressed={watched}
        title={watched ? "移出收藏夹" : "加入收藏夹"}
        aria-label={watched ? "移出收藏夹" : "加入收藏夹"}
        onClick={() => toggleWatch(g.id, g.price)}
      >
        {watched ? <BookmarkCheck size={14} className="pop" /> : <Bookmark size={14} />}
      </button>
      <button
        type="button"
        className={cn("icon-btn", compact && "!h-7 !w-7", inCmp && "!text-accent")}
        aria-pressed={inCmp}
        title={inCmp ? "移出对比" : "加入对比"}
        aria-label={inCmp ? "移出对比" : "加入对比"}
        onClick={() => toggleCompare(g.id)}
      >
        <Scale size={14} />
      </button>
    </span>
  );
}

/** 卡片：大封面 + 一行名称 + 一行数据，底部留给标签或推荐理由 */
export function GameCard({ g, sub, badge, tag }: { g: Game; sub?: ReactNode; badge?: ReactNode; tag?: ReactNode }) {
  const meta = useData().meta;
  const showTags = settings.use().showTags;
  const tags = showTags ? g.tags.slice(0, 3).map((t) => meta.tags[t]).filter(Boolean) : [];
  return (
    <article
      className="card lift group flex min-w-0 cursor-pointer flex-col overflow-hidden"
      onClick={() => go(`/game/${g.id}`)}
      tabIndex={0}
      role="link"
      onKeyDown={(e) => e.key === "Enter" && go(`/game/${g.id}`)}
    >
      <div className="relative">
        <GameImage g={g} rounded="rounded-none" scrim className="aspect-[460/215] w-full" />
        {badge && <span className="on-media left-1.5 top-1.5">{badge}</span>}
        <span className="on-media left-1.5 bottom-1.5 flex items-center gap-1.5 text-[11.5px]">
          {g.discount > 0 && <span className="rounded bg-bad px-1 py-px text-[11px] font-semibold text-white">-{g.discount}%</span>}
          {g.flags & F.free ? <span className="rounded bg-black/45 px-1 py-px backdrop-blur-sm">免费</span> : null}
          {deckOf(g) >= 2 ? <span className="rounded bg-black/45 px-1 py-px backdrop-blur-sm">Deck</span> : null}
        </span>
        <span className="on-media bottom-1.5 right-1.5 flex items-baseline gap-1">
          {g.discount > 0 && g.original > 0 && <s className="text-[11px] text-white/60">{yuan(g.original)}</s>}
          <span className={cn("text-[13.5px] font-semibold", g.discount > 0 && "text-[#8ff0c0]")}>{yuan(g.price)}</span>
        </span>
        <span className="absolute right-1 top-1 z-10 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
          <span className="rounded-md bg-black/45 p-0.5 backdrop-blur-sm"><Actions g={g} compact /></span>
        </span>
      </div>
      <div className="flex min-w-0 flex-col gap-0.5 px-2.5 pb-2 pt-1.5">
        <h3 className="truncate text-[14px] font-semibold leading-5" title={g.name}>{g.name}</h3>
        <div className="flex min-w-0 items-center gap-1.5 text-[12px] leading-4 text-mute">
          <Rating pct={g.pct} count={g.count} />
          {g.players > 0 && <><i className="h-2.5 w-px bg-line-strong" /><span className="truncate text-faint">{num(g.players)} 在线</span></>}
        </div>
        {sub != null ? (
          <div className="line-clamp-2 text-[12px] leading-[1.45] text-mute">{sub}</div>
        ) : tags.length ? (
          <div className="mt-0.5 flex flex-wrap gap-1 overflow-hidden">{tags.map((n) => <span key={n} className="tag-mini">{n}</span>)}</div>
        ) : null}
        {tag}
      </div>
    </article>
  );
}

/** 相似 / 推荐：大图 + 描述文字，不用小列表 */
export function SimilarCards({ items, tags, columns = 2 }: { items: { g: Game; common: number[]; near: boolean }[]; tags: Record<string, string>; columns?: 2 | 3 }) {
  const [desc, setDesc] = useState<Record<number, string>>({});
  useEffect(() => {
    let live = true;
    items.slice(0, 6).forEach(({ g }) => {
      void loadDetail(g.id).then((r) => {
        const text = r?.detail?.desc?.trim();
        if (live && text) setDesc((d) => (d[g.id] ? d : { ...d, [g.id]: text }));
      });
    });
    return () => {
      live = false;
    };
  }, [items.map((x) => x.g.id).join(",")]);

  return (
    <div className={cn("grid gap-2.5", columns === 3 ? "sm:grid-cols-2 xl:grid-cols-3" : "sm:grid-cols-2")}>
      {items.map(({ g, common, near }) => {
        const names = common.slice(0, 2).map((t) => tags[t]).filter(Boolean);
        const why = [
          names.length ? `同为「${names.join("」「")}」` : "",
          near && g.price > 0 ? "同价位段" : "",
          g.pct >= 90 ? "高口碑" : "",
          isNew(g) ? "近期新作" : "",
        ].filter(Boolean).join(" · ");
        return (
          <article key={g.id} className="card lift group flex min-w-0 cursor-pointer flex-col overflow-hidden" onClick={() => go(`/game/${g.id}`)} role="link" tabIndex={0} onKeyDown={(e) => e.key === "Enter" && go(`/game/${g.id}`)}>
            <GameImage g={g} kind="hero" rounded="rounded-none" scrim className="aspect-[460/215] w-full" />
            <div className="flex flex-col gap-1 px-2.5 pb-2.5 pt-2">
              <div className="flex items-start justify-between gap-2">
                <h4 className="min-w-0 truncate text-[14px] font-semibold" title={g.name}>{g.name}</h4>
                <Price g={g} className="shrink-0 text-[12.5px]" />
              </div>
              <div className="flex items-center gap-1.5 text-[12px] text-mute">
                <Rating pct={g.pct} count={g.count} />
                {g.players > 0 && <><i className="h-2.5 w-px bg-line-strong" /><span className="text-faint">{num(g.players)} 在线</span></>}
                {g.day ? <><i className="h-2.5 w-px bg-line-strong" /><span className="text-faint">{dateOfDay(g.day)}</span></> : null}
              </div>
              <p className="line-clamp-2 min-h-[2.9em] text-[12.5px] leading-[1.45] text-mute">
                {desc[g.id] ?? why ?? ""}
              </p>
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-[11.5px] font-medium text-accent">{why}</span>
                <span className="shrink-0 text-[11.5px] text-faint">入手分 {g.value}</span>
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}

/** 紧凑行：榜单、搜索结果、增量列表共用 */
export function GameRow({
  g, index, right, sub, onClick, actions, dense,
}: {
  g: { id: number; name: string; header: string; icon?: string; pct?: number; count?: number; tags?: number[]; discount?: number; price?: number; original?: number; flags?: number; players?: number; day?: number };
  index?: number; right?: ReactNode; sub?: ReactNode; onClick?: () => void; actions?: boolean; dense?: boolean;
}) {
  const d = density(settings.use().density);
  const thumb = dense ? "h-8 w-[64px]" : d.thumb;
  return (
    <div
      className="row-hover flex w-full min-w-0 cursor-pointer items-center gap-2 rounded-lg px-1.5 py-[3px] text-left"
      onClick={() => (onClick ? onClick() : go(`/game/${g.id}`))}
      role="link"
      tabIndex={0}
      onKeyDown={(e) => e.key === "Enter" && (onClick ? onClick() : go(`/game/${g.id}`))}
    >
      {index !== undefined && <span className={cn("w-4 shrink-0 text-center text-[11px]", index < 3 ? "font-semibold text-accent" : "text-faint")}>{index + 1}</span>}
      <GameImage g={g} kind="thumb" className={thumb} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13.5px] leading-[1.35]">{g.name}</span>
        {sub != null && <span className="block truncate text-[11.5px] leading-[1.35] text-faint">{sub}</span>}
      </span>
      {right && <span className="shrink-0 text-right text-[12px] leading-4">{right}</span>}
      {actions && <Actions g={g as Game} compact className="-mr-1 hidden sm:inline-flex" />}
    </div>
  );
}

// ---------- 筛选 ----------
export interface Filters {
  q: string;
  tag: number;
  pct: number;
  min: number;
  price: string;
  disc: number;
  cn: string;
  deck: string;
  os: string;
  free: boolean;
  year: number;
  pad: boolean;
  vr: boolean;
  sale: boolean;
}
export function readFilters(): Filters {
  const q = useRoute().q;
  return {
    q: q.get("q") || "",
    tag: Number(q.get("tag")) || 0,
    pct: Number(q.get("pct")) || 0,
    min: Number(q.get("min")) || 0,
    price: q.get("price") || "",
    disc: Number(q.get("disc")) || 0,
    cn: q.get("cn") || "",
    deck: q.get("deck") || "",
    os: q.get("os") || "",
    free: q.get("free") === "1",
    year: Number(q.get("year")) || 0,
    pad: q.get("pad") === "1",
    vr: q.get("vr") === "1",
    sale: q.get("sale") === "1",
  };
}
export const useFilters = () => readFilters();
export const FILTER_KEYS = ["q", "tag", "pct", "min", "price", "disc", "cn", "deck", "os", "free", "year", "pad", "vr", "sale"];

export function applyFilters(games: Game[], f: Filters) {
  const s = f.q.trim().toLowerCase();
  const [pl, ph] = f.price ? f.price.split("-").map(Number) : [0, 0];
  const out: Game[] = [];
  for (const g of games) {
    if (s && !g.lower.includes(s) && !(s.length >= 2 && String(g.id) === s)) continue;
    if (f.tag && !g.tags.includes(f.tag)) continue;
    if (f.pct && g.pct < f.pct) continue;
    if (f.min && g.count < f.min) continue;
    if (f.price && (g.price < 0 || g.price < pl * 100 || g.price > ph * 100)) continue;
    if (f.disc && g.discount < f.disc) continue;
    if (f.cn === "ui" && !(g.flags & F.cnUI)) continue;
    if (f.cn === "audio" && !(g.flags & F.cnAudio)) continue;
    if (f.cn === "none" && g.flags & F.cnUI) continue;
    if (f.deck === "v" && deckOf(g) !== 3) continue;
    if (f.deck === "p" && deckOf(g) < 2) continue;
    if (f.os === "win" && !(g.flags & F.win)) continue;
    if (f.os === "mac" && !(g.flags & F.mac)) continue;
    if (f.os === "linux" && !(g.flags & F.linux)) continue;
    if (f.free && !(g.flags & F.free)) continue;
    if (f.pad && !(g.flags & F.pad)) continue;
    if (f.vr && !(g.flags & F.vr)) continue;
    if (f.sale && g.discount <= 0) continue;
    if (f.year && yearOf(g) !== f.year) continue;
    out.push(g);
  }
  return out;
}

export type SortKey = "rank" | "name" | "players" | "count" | "pct" | "price" | "disc" | "day" | "value";
export const SORTS: [SortKey, string][] = [
  ["rank", "默认"], ["players", "当前在线"], ["count", "评测热度"], ["pct", "修正好评"], ["value", "入手分"],
  ["price", "价格从低"], ["disc", "折扣力度"], ["day", "发售时间"], ["name", "名称"],
];
export function sortGames(list: Game[], k: SortKey) {
  if (k === "rank") return list;
  const cmp: Record<Exclude<SortKey, "rank">, (a: Game, b: Game) => number> = {
    name: (a, b) => a.name.localeCompare(b.name, "zh"),
    players: (a, b) => b.players - a.players,
    count: (a, b) => b.count - a.count,
    pct: (a, b) => b.wilson - a.wilson,
    value: (a, b) => b.value - a.value || b.count - a.count,
    price: (a, b) => (a.price < 0 ? 1e12 : a.price) - (b.price < 0 ? 1e12 : b.price),
    disc: (a, b) => b.discount - a.discount || b.count - a.count,
    day: (a, b) => b.day - a.day,
  };
  return [...list].sort(cmp[k]);
}

function Select({ label, value, onChange, options, icon }: { label: string; value: string; onChange: (v: string) => void; options: [string, string][]; icon?: ReactNode }) {
  return (
    <label className={cn("relative inline-flex items-center", value && "text-accent")}>
      <span className="sr-only">{label}</span>
      <select className={cn("select !h-8 !pl-2 !pr-6 !text-[12.5px]", value && "!border-accent/50")} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{label}</option>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
      <ChevronDown size={12} className="pointer-events-none absolute right-1.5 text-faint" />
      {icon}
    </label>
  );
}

export function FilterBar({ search, disc }: { search?: boolean; disc?: boolean }) {
  const data = useData();
  const f = readFilters();
  const route = useRoute();
  const mine = saved.use();
  const [open, setOpen] = useState(false);
  const [naming, setNaming] = useState<string | null>(null);
  const [q, setQ] = useState(f.q);
  useEffect(() => setQ(f.q), [f.q]);

  const tags = useMemo(() => {
    const c = new Map<number, number>();
    const list = data.games.length > 4000 ? data.games.slice(0, 4000) : data.games;
    for (const g of list) for (const t of g.tags) c.set(t, (c.get(t) || 0) + 1);
    return [...c]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 90)
      .filter(([t]) => data.meta.tags[t])
      .map(([t]) => [String(t), data.meta.tags[t]] as [string, string]);
  }, [data.meta, data.games.length]);
  const year = new Date().getUTCFullYear();
  const active = FILTER_KEYS.filter((k) => route.q.get(k)).length;
  const views = mine.filter((s) => s.hash.startsWith(route.path));
  const set = (k: string) => (v: string) => setQuery({ [k]: v || null });
  const clearAll = () => setQuery(Object.fromEntries(FILTER_KEYS.map((k) => [k, null])));
  const enter = () => {
    if (q !== f.q) setQuery({ q: q || null });
  };

  return (
    <div className="card px-2.5 py-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {search && (
          <label className="relative min-w-40 flex-1 sm:max-w-64">
            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-faint" />
            <input
              className="input !h-8 !pl-7 !text-[12.5px]"
              placeholder="按名称 / AppID 过滤"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                if (!e.target.value) setQuery({ q: null });
              }}
              onKeyDown={(e) => e.key === "Enter" && enter()}
              onBlur={enter}
              aria-label="按名称过滤"
            />
            {q && <button className="absolute right-1.5 top-1/2 -translate-y-1/2 text-faint hover:text-fg" aria-label="清除" onClick={() => { setQ(""); setQuery({ q: null }); }}><X size={12} /></button>}
          </label>
        )}
        <Select label="标签" value={f.tag ? String(f.tag) : ""} onChange={set("tag")} options={tags} />
        <Select label="价格" value={f.price} onChange={set("price")} options={[["0-20", "≤ ¥20"], ["0-50", "≤ ¥50"], ["0-100", "≤ ¥100"], ["0-200", "≤ ¥200"], ["0-0", "免费"]]} />
        <Select label="好评" value={f.pct ? String(f.pct) : ""} onChange={set("pct")} options={[["70", "70%+"], ["80", "80%+"], ["90", "90%+"], ["95", "95%+"]]} />
        <Select label="评测" value={f.min ? String(f.min) : ""} onChange={set("min")} options={[["10", "10+"], ["100", "100+"], ["1000", "1000+"], ["10000", "1 万+"]]} />
        {disc && <Select label="折扣" value={f.disc ? String(f.disc) : ""} onChange={set("disc")} options={[["20", "-20% 起"], ["50", "-50% 起"], ["75", "-75% 起"], ["90", "-90% 起"]]} />}
        <button type="button" className={cn("chip !h-8", open && "!border-accent/50 !text-accent")} data-on={open} onClick={() => setOpen(!open)} aria-expanded={open}>
          <SlidersHorizontal size={12} />更多{active > 0 && ` · ${active}`}
        </button>
        {active > 0 && (
          <>
            <button type="button" className="btn-ghost !h-8" onClick={clearAll}><X size={12} />清空</button>
            {naming === null ? (
              <button type="button" className="btn-ghost !h-8" onClick={() => setNaming("")}><Plus size={12} />保存视图</button>
            ) : (
              <form
                className="flex items-center gap-1"
                onSubmit={(e) => {
                  e.preventDefault();
                  const name = naming.trim();
                  if (!name) return;
                  saved.set((s) => [...s.filter((x) => x.name !== name), { name, hash: location.hash.slice(1), at: Date.now() }]);
                  toast("筛选视图已保存");
                  setNaming(null);
                }}
              >
                <input autoFocus className="input !h-8 !w-28 !text-xs" placeholder="视图名称" value={naming} onChange={(e) => setNaming(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setNaming(null)} />
                <button className="btn !h-8 !px-2 !text-xs">保存</button>
              </form>
            )}
          </>
        )}
        {views.length > 0 && (
          <div className="ml-auto flex flex-wrap items-center gap-1">
            <span className="text-[11px] text-faint">我的视图</span>
            {views.map((v) => (
              <span key={v.name} className="chip !h-6">
                <button type="button" onClick={() => go(v.hash)}>{v.name}</button>
                <button
                  type="button"
                  aria-label={`删除视图 ${v.name}`}
                  className="text-faint hover:text-bad"
                  onClick={() => {
                    const before = saved.get();
                    saved.set((s) => s.filter((x) => x.name !== v.name));
                    toast("已删除视图", () => saved.set(before));
                  }}
                >
                  <X size={10} />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>
      {open && (
        <div className="fade-in mt-1.5 flex flex-wrap items-center gap-1.5 border-t border-line pt-1.5">
          <Select label="中文" value={f.cn} onChange={set("cn")} options={[["ui", "支持简中"], ["audio", "中文配音"], ["none", "无中文"]]} />
          <Select label="Deck" value={f.deck} onChange={set("deck")} options={[["v", "已验证"], ["p", "可运行及以上"]]} />
          <Select label="系统" value={f.os} onChange={set("os")} options={[["win", "Windows"], ["mac", "macOS"], ["linux", "Linux"]]} />
          <Select label="年份" value={f.year ? String(f.year) : ""} onChange={set("year")} options={Array.from({ length: 12 }, (_, i) => [String(year - i), `${year - i} 年`])} />
          {([
            ["free", "免费", f.free],
            ["sale", "打折中", f.sale],
            ["pad", "手柄", f.pad],
            ["vr", "VR", f.vr],
          ] as const).map(([k, l, on]) => (
            <button key={k} type="button" className={cn("chip !h-8", on && "!border-accent/50 !text-accent")} data-on={on} aria-pressed={on} onClick={() => set(k)(on ? "" : "1")}>{l}</button>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------- 列表 ----------
export function GameList({
  games, sort, onSort, name = "games", extra, toolbar, badgeOf,
}: {
  games: Game[]; sort: SortKey; onSort: (k: SortKey) => void; name?: string; extra?: (g: Game) => ReactNode; toolbar?: ReactNode; badgeOf?: (g: Game) => ReactNode;
}) {
  const data = useData();
  const s = settings.use();
  const d = density(s.density);
  const mobile = useIsMobile();
  const route = useRoute();
  const [preview, setPreview] = useState<Game | null>(null);
  const more = useMore(games.length, mobile ? 40 : 70, `${queryKey()}::${sort}`);
  const [ref, seen] = useInView<HTMLDivElement>();
  useEffect(() => {
    if (seen && !more.done) more.more();
  }, [seen, more.n, more.done]);

  const needMore = !allLoaded();
  const shown = games.slice(0, more.n);
  const th = (k: SortKey, label: string, cls = "") => (
    <th className={cn("px-2 py-1.5 font-normal", cls)}>
      <button type="button" className={cn("inline-flex items-center gap-0.5 whitespace-nowrap hover:text-fg", sort === k && "font-medium text-accent")} onClick={() => onSort(sort === k ? "rank" : k)}>
        {label}{sort === k && <ChevronDown size={11} />}
      </button>
    </th>
  );
  const csv = () =>
    exportCSV(`playpulse-${name}.csv`, [
      ["AppID", "名称", "当前在线", "评测数", "好评率", "中文好评率", "价格(元)", "原价(元)", "折扣%", "发售日", "商店链接"],
      ...games.slice(0, 20000).map((g) => [
        g.id, g.name, g.players < 0 ? "" : g.players, g.count, g.pct < 0 ? "" : g.pct, g.cnPct < 0 ? "" : g.cnPct,
        g.price < 0 ? "" : g.price / 100, g.original < 0 ? "" : g.original / 100, g.discount, dateOfDay(g.day), `https://store.steampowered.com/app/${g.id}`,
      ]),
    ]);

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        <span className="text-[12px] text-mute">共 <b className="text-fg">{games.length.toLocaleString()}</b> 款</span>
        {data.loadingAll && <span className="chip !h-6 !text-accent">正在载入长尾 {data.loadedShards}/{data.meta.shards.length}</span>}
        {toolbar}
        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          <Select label="默认排序" value={sort === "rank" ? "" : sort} onChange={(v) => onSort((v || "rank") as SortKey)} options={SORTS.slice(1)} />
          <Seg
            value={s.view}
            onChange={(v) => settings.set((x) => ({ ...x, view: v }))}
            items={[["list", <List key="l" size={13} aria-label="表格视图" />], ["grid", <LayoutGrid key="g" size={13} aria-label="卡片视图" />]]}
          />
          <button type="button" className="btn !h-8 !px-2 !text-[12px]" onClick={csv} title="导出当前筛选结果（最多 2 万行）"><Download size={12} />CSV</button>
        </div>
      </div>

      {!games.length ? (
        <div className="card">
          <Empty
            title="没有符合条件的游戏"
            hint={needMore ? "当前只在热门库中查找，可以载入全库后再试；也可以放宽筛选条件。" : "放宽一些筛选条件试试。"}
            action={
              needMore ? (
                <button className="btn btn-primary" disabled={data.loadingAll} onClick={() => void loadAll()}>{data.loadingAll ? "加载中…" : "载入全库"}</button>
              ) : (
                <button className="btn" onClick={() => setQuery(Object.fromEntries(FILTER_KEYS.map((k) => [k, null])))}>清空筛选</button>
              )
            }
          />
        </div>
      ) : s.view === "grid" ? (
        <div className="grid" style={{ gap: d.gap, gridTemplateColumns: `repeat(auto-fill,minmax(${d.cardMin}px,1fr))` }}>
          {shown.map((g) => <GameCard key={g.id} g={g} sub={extra?.(g)} badge={badgeOf?.(g)} />)}
        </div>
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[460px] border-collapse text-[13px]">
              <thead className="sticky-head border-b border-line text-left text-faint">
                <tr>
                  <th className="w-8 px-1.5 py-1.5 text-center font-normal">#</th>
                  <th className="px-1.5 py-1.5 font-normal">游戏</th>
                  {th("players", "在线", "hidden text-right md:table-cell")}
                  {th("pct", "好评", "hidden text-left sm:table-cell")}
                  {th("price", "价格", "text-right")}
                  {th("day", "发售", "hidden text-right xl:table-cell")}
                  <th className="hidden w-px px-1.5 py-1.5 lg:table-cell" />
                </tr>
              </thead>
              <tbody>
                {shown.map((g, i) => (
                  <tr
                    key={g.id}
                    className="row-hover cursor-pointer border-t border-line/70"
                    style={{ height: d.row }}
                    onClick={() => (mobile ? go(`/game/${g.id}`) : setPreview(g))}
                  >
                    <td className={cn("text-center text-[11.5px]", i < 3 && sort === "rank" ? "font-semibold text-accent" : "text-faint")}>{i + 1}</td>
                    <td className="max-w-0 px-1.5">
                      <div className="flex items-center gap-2">
                        <GameImage g={g} kind="thumb" className={d.thumb} />
                        <div className="min-w-0">
                          <a href={`#/game/${g.id}`} onClick={(e) => e.stopPropagation()} className="block truncate text-[13.5px] font-medium hover:text-accent" title={g.name}>{g.name}</a>
                          <div className="truncate text-[11.5px] leading-[1.35] text-faint">
                            {extra?.(g) ?? defaultSub(g, data.meta.tags)}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="hidden px-2 text-right md:table-cell">{g.players >= 0 ? num(g.players) : <span className="text-faint">—</span>}</td>
                    <td className="hidden px-2 sm:table-cell"><Rating pct={g.pct} count={g.count} /></td>
                    <td className="px-2 text-right"><Price g={g} /></td>
                    <td className="hidden px-2 text-right text-[11px] text-faint xl:table-cell">{g.day ? dateOfDay(g.day) : "—"}</td>
                    <td className="hidden w-px px-1 lg:table-cell"><Actions g={g} compact /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {games.length > 0 && (
        <div ref={ref} className="mt-2.5 flex flex-wrap items-center justify-center gap-2">
          {!more.done ? (
            <button className="btn" onClick={more.more}>继续显示（{more.n.toLocaleString()} / {games.length.toLocaleString()}）</button>
          ) : needMore ? (
            <button className="btn" disabled={data.loadingAll} onClick={() => void loadAll()}>
              {data.loadingAll ? `载入全库 ${data.loadedShards}/${data.meta.shards.length}…` : "当前为热门库，载入全库 18 万+ 款"}
            </button>
          ) : (
            <span className="text-[11.5px] text-faint">已到末尾 · {route.path.slice(1) || "home"} · 共 {games.length.toLocaleString()} 款</span>
          )}
        </div>
      )}
      <Preview g={preview} close={() => setPreview(null)} />
    </div>
  );
}

function defaultSub(g: Game, tags: Record<string, string>) {
  const list = g.tags.slice(0, 3).map((t) => tags[t]).filter(Boolean);
  if (list.length) return list.join(" · ");
  if (g.day) return dateOfDay(g.day);
  return `AppID ${g.id}`;
}

/** 快速预览：不动用整页详情，只取简介与关键指标 */
export function Preview({ g, close }: { g: Game | null; close: () => void }) {
  const data = useData();
  const [d, setD] = useState<Detail | null>(null);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    setD(null);
    if (!g) return;
    let live = true;
    setLoading(true);
    void loadDetail(g.id).then((x) => {
      if (!live) return;
      setD(x.detail);
      setLoading(false);
    });
    return () => {
      live = false;
    };
  }, [g?.id]);
  return (
    <Drawer open={!!g} onClose={close} title={g?.name ?? ""}>
      {g && (
        <div className="space-y-2.5">
          <GameImage g={g} className="aspect-[460/215] w-full !rounded-lg" />
          {loading && <div className="shimmer h-12 rounded-md" />}
          {d?.desc && <p className="text-[12.5px] leading-[1.6] text-mute">{d.desc}</p>}
          <div className="flex flex-wrap gap-1">
            {g.tags.slice(0, 6).map((t) => data.meta.tags[t] && (
              <button key={t} className="chip" onClick={() => { close(); go(`/library?tag=${t}`); }}>{data.meta.tags[t]}</button>
            ))}
          </div>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-[13px]">
            {([
              ["价格", <Price key="p" g={g} />],
              ["好评", <Rating key="r" pct={g.pct} count={g.count} />],
              ["当前在线", g.players >= 0 ? num(g.players) : "—"],
              ["发售", g.day > today() ? "即将发售" : g.day ? dateOfDay(g.day) : "—"],
              ["中文", g.flags & F.cnAudio ? "含配音" : g.flags & F.cnUI ? "支持" : "不支持"],
              ["Steam Deck", DECK[deckOf(g)]],
            ] as [string, ReactNode][]).map(([k, v]) => (
              <div key={k} className="min-w-0">
                <dt className="text-[11px] text-faint">{k}</dt>
                <dd className="mt-0.5 truncate">{v}</dd>
              </div>
            ))}
          </dl>
          <div className="flex items-center gap-1.5 pt-0.5">
            <a className="btn btn-primary flex-1 justify-center" href={`#/game/${g.id}`} onClick={close}>完整详情</a>
            <Actions g={g} />
            <a className="icon-btn" href={`https://store.steampowered.com/app/${g.id}`} target="_blank" rel="noreferrer" aria-label="在 Steam 打开" title="在 Steam 打开">
              <Plus size={14} className="rotate-45" />
            </a>
          </div>
        </div>
      )}
    </Drawer>
  );
}

/** 供详情页 / 收藏夹使用的图标头像 */
export function GameAvatar({ g, size = 26 }: { g: { id: number; name: string; icon: string; header: string }; size?: number }) {
  const src = iconUrl(g);
  const [bad, setBad] = useState(false);
  if (!src || bad) {
    return (
      <span className="inline-block shrink-0 overflow-hidden rounded" style={{ width: size, height: size }}>
        <GameImage g={g} kind="thumb" className="!h-full !w-full !rounded" />
      </span>
    );
  }
  return <img src={src} alt="" width={size} height={size} loading="lazy" onError={() => setBad(true)} className="shrink-0 rounded bg-raise object-cover" style={{ width: size, height: size }} />;
}

