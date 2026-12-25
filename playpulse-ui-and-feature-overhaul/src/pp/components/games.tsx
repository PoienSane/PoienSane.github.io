"use client";
import { ArrowUpRight, Bookmark, BookmarkCheck, ChevronDown, Download, LayoutGrid, List, Plus, Scale, Search, SlidersHorizontal, X } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { DECK, F, deckOf, imageChain, loadAll, loadStaticDetail, useData, type Detail, type Game } from "../lib/data";
import { compare, saved, toggleCompare, toggleWatch, watchlist } from "../lib/user";
import { cn, dateOfDay, exportCSV, go, num, parseRoute, setQuery, settings, toast, today, useRoute, yuan } from "../lib/util";
import { useInView } from "./charts";
import { Drawer, Empty, Seg, useMore } from "./ui";

export function GameImage({ g, className, kind = "wide" }: { g: { id: number; header: string; name?: string }; className?: string; kind?: "wide" | "hero" }) {
  const urls = useMemo(() => imageChain(g, kind), [g.id, g.header, kind]);
  const [i, setI] = useState(0);
  useEffect(() => setI(0), [urls]);
  if (i >= urls.length)
    return <div className={cn("grid shrink-0 place-items-center overflow-hidden rounded-lg bg-raise px-1 text-center text-[10px] leading-3 text-faint", className)}>{g.name?.slice(0, 16)}</div>;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={urls[i]} alt="" loading="lazy" decoding="async" onError={() => setI((x) => x + 1)} className={cn("shrink-0 rounded-lg bg-raise object-cover", className)} />;
}

export function Price({ g, className }: { g: { price: number; discount: number; original: number; flags?: number }; className?: string }) {
  if (g.flags !== undefined && g.flags & F.soon && g.price < 0) return <span className={cn("text-mute", className)}>即将发售</span>;
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap", className)}>
      {g.discount > 0 && <span className="rounded-md bg-good/10 px-1.5 py-px text-[11px] text-good">-{g.discount}%</span>}
      {g.discount > 0 && g.original > 0 && <s className="text-[11px] text-faint">{yuan(g.original)}</s>}
      <span>{yuan(g.price)}</span>
    </span>
  );
}

export function Rating({ pct, count, showCount = true }: { pct: number; count: number; showCount?: boolean }) {
  if (pct < 0) return <span className="text-faint">暂无评测</span>;
  const c = pct >= 80 ? "var(--good)" : pct >= 65 ? "var(--c3)" : "var(--bad)";
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <i className="h-1.5 w-1.5 rounded-full" style={{ background: c }} />
      <span>{pct}%</span>
      {showCount && <span className="text-faint">{num(count)}</span>}
    </span>
  );
}

export function Actions({ g, className }: { g: Game; className?: string }) {
  const watched = watchlist.use().some((w) => w.id === g.id);
  const inCmp = compare.use().includes(g.id);
  return (
    <span className={cn("inline-flex shrink-0", className)} onClick={(e) => e.stopPropagation()}>
      <button className={cn("icon-btn", watched && "!text-accent")} aria-pressed={watched} title={watched ? "移出收藏夹" : "加入收藏夹"} aria-label="收藏" onClick={() => toggleWatch(g.id, g.price)}>
        {watched ? <BookmarkCheck size={15} className="pop" /> : <Bookmark size={15} />}
      </button>
      <button className={cn("icon-btn", inCmp && "!text-accent")} aria-pressed={inCmp} title={inCmp ? "移出对比" : "加入对比"} aria-label="对比" onClick={() => toggleCompare(g.id)}>
        <Scale size={15} />
      </button>
    </span>
  );
}

export function GameCard({ g, sub }: { g: Game; sub?: ReactNode }) {
  return (
    <article className="card lift group flex min-w-0 cursor-pointer flex-col overflow-hidden" onClick={() => go(`/game/${g.id}`)} tabIndex={0} onKeyDown={(e) => e.key === "Enter" && go(`/game/${g.id}`)}>
      <div className="overflow-hidden">
        <GameImage g={g} className="aspect-[460/215] w-full !rounded-none transition-transform duration-500 group-hover:scale-[1.03]" />
      </div>
      <div className="flex flex-1 flex-col gap-1.5 p-3">
        <h3 className="truncate text-[13px] font-medium" title={g.name}>{g.name}</h3>
        <div className="flex items-center justify-between gap-2 text-xs">
          <Rating pct={g.pct} count={g.count} />
          <Price g={g} />
        </div>
        <div className="mt-auto flex items-center justify-between gap-2">
          <span className="min-w-0 truncate text-xs text-mute">{sub ?? (g.players > 0 ? `${num(g.players)} 人在玩` : dateOfDay(g.day))}</span>
          <Actions g={g} className="-mr-1.5" />
        </div>
      </div>
    </article>
  );
}

/** 紧凑行：榜单、搜索结果、增量列表共用 */
export function GameRow({ g, index, right, sub }: { g: { id: number; name: string; header: string }; index?: number; right?: ReactNode; sub?: ReactNode }) {
  return (
    <button className="flex w-full min-w-0 items-center gap-3 rounded-xl px-2 py-2 text-left transition-colors hover:bg-raise" onClick={() => go(`/game/${g.id}`)}>
      {index !== undefined && <span className={cn("w-5 shrink-0 text-center text-xs", index < 3 ? "text-accent" : "text-faint")}>{index + 1}</span>}
      <GameImage g={g} className="h-9 w-[76px]" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px]">{g.name}</span>
        {sub && <span className="block truncate text-[11px] text-faint">{sub}</span>}
      </span>
      {right && <span className="shrink-0 text-right text-xs">{right}</span>}
    </button>
  );
}

// ---------- 筛选 ----------
export function useFilters() {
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
  };
}
export type Filters = ReturnType<typeof useFilters>;
export function applyFilters(games: Game[], f: Filters) {
  const s = f.q.trim().toLowerCase();
  const [pl, ph] = f.price ? f.price.split("-").map(Number) : [0, 0];
  return games.filter((g) => {
    if (s && !g.lower.includes(s)) return false;
    if (f.tag && !g.tags.includes(f.tag)) return false;
    if (f.pct && g.pct < f.pct) return false;
    if (f.min && g.count < f.min) return false;
    if (f.price && (g.price < 0 || g.price < pl * 100 || g.price > ph * 100)) return false;
    if (f.disc && g.discount < f.disc) return false;
    if (f.cn === "ui" && !(g.flags & F.cnUI)) return false;
    if (f.cn === "audio" && !(g.flags & F.cnAudio)) return false;
    if (f.deck === "v" && deckOf(g) !== 3) return false;
    if (f.deck === "p" && deckOf(g) < 2) return false;
    if (f.os === "mac" && !(g.flags & F.mac)) return false;
    if (f.os === "linux" && !(g.flags & F.linux)) return false;
    if (f.free && !(g.flags & F.free)) return false;
    if (f.pad && !(g.flags & F.pad)) return false;
    if (f.vr && !(g.flags & F.vr)) return false;
    if (f.year && new Date(g.day * 86400000).getUTCFullYear() !== f.year) return false;
    return true;
  });
}

export type SortKey = "rank" | "players" | "count" | "pct" | "price" | "disc" | "day" | "value";
export const SORTS: [SortKey, string][] = [["rank", "默认"], ["players", "当前在线"], ["count", "评测热度"], ["pct", "修正好评"], ["value", "入手分"], ["price", "价格从低"], ["disc", "折扣力度"], ["day", "发售时间"]];
export function sortGames(list: Game[], k: SortKey) {
  if (k === "rank") return list;
  const f: Record<Exclude<SortKey, "rank">, (a: Game, b: Game) => number> = {
    players: (a, b) => b.players - a.players,
    count: (a, b) => b.count - a.count,
    pct: (a, b) => b.wilson - a.wilson,
    value: (a, b) => b.value - a.value || b.count - a.count,
    price: (a, b) => (a.price < 0 ? 1e9 : a.price) - (b.price < 0 ? 1e9 : b.price),
    disc: (a, b) => b.discount - a.discount || b.count - a.count,
    day: (a, b) => b.day - a.day,
  };
  return [...list].sort(f[k]);
}

function Select({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: [string, string][] }) {
  return (
    <label className={cn("relative inline-flex items-center", value && "text-accent")}>
      <span className="sr-only">{label}</span>
      <select className={cn("select", value && "!border-accent/50")} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{label}</option>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
      <ChevronDown size={13} className="pointer-events-none absolute right-2.5 text-faint" />
    </label>
  );
}

const FILTER_KEYS = ["q", "tag", "pct", "min", "price", "disc", "cn", "deck", "os", "free", "year", "pad", "vr"];

export function FilterBar({ search, disc }: { search?: boolean; disc?: boolean }) {
  const data = useData();
  const f = useFilters();
  const route = useRoute();
  const mine = saved.use();
  const [open, setOpen] = useState(false);
  const [naming, setNaming] = useState<string | null>(null);
  const tags = useMemo(() => {
    const c = new Map<number, number>();
    data.games.slice(0, 4000).forEach((g) => g.tags.forEach((t) => c.set(t, (c.get(t) || 0) + 1)));
    return [...c].sort((a, b) => b[1] - a[1]).slice(0, 80).filter(([t]) => data.meta.tags[t]).map(([t]) => [String(t), data.meta.tags[t]] as [string, string]);
  }, [data.meta, data.games.length > 0]);
  const year = new Date().getUTCFullYear();
  const active = FILTER_KEYS.filter((k) => route.q.get(k)).length;
  const views = mine.filter((s) => s.hash.startsWith(route.path));
  const set = (k: string) => (v: string) => setQuery({ [k]: v || null });
  return (
    <div className="card p-3">
      <div className="flex flex-wrap items-center gap-2">
        {search && (
          <label className="relative min-w-44 flex-1 sm:max-w-64">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
            <input className="input !pl-8" placeholder="按名称筛选" value={f.q} onChange={(e) => set("q")(e.target.value)} />
          </label>
        )}
        <button className="btn sm:hidden" onClick={() => setOpen((v) => !v)} aria-expanded={open}><SlidersHorizontal size={14} />筛选{active ? ` · ${active}` : ""}</button>
        <div className={cn("flex-wrap items-center gap-2 sm:flex", open ? "flex w-full" : "hidden")}>
          <Select label="全部标签" value={f.tag ? String(f.tag) : ""} onChange={set("tag")} options={tags} />
          <Select label="好评率" value={f.pct ? String(f.pct) : ""} onChange={set("pct")} options={[["95", "95% 以上"], ["90", "90% 以上"], ["80", "80% 以上"], ["70", "70% 以上"]]} />
          <Select label="评测数" value={f.min ? String(f.min) : ""} onChange={set("min")} options={[["100", "100+"], ["1000", "1000+"], ["10000", "1 万+"], ["100000", "10 万+"]]} />
          <Select label="价格" value={f.price} onChange={set("price")} options={[["0-0", "免费"], ["0-30", "¥30 以内"], ["30-70", "¥30–70"], ["70-150", "¥70–150"], ["150-2000", "¥150 以上"]]} />
          {disc && <Select label="折扣" value={f.disc ? String(f.disc) : ""} onChange={set("disc")} options={[["1", "打折中"], ["30", "-30% 以上"], ["50", "-50% 以上"], ["75", "-75% 以上"], ["90", "-90% 以上"]]} />}
          <Select label="中文" value={f.cn} onChange={set("cn")} options={[["ui", "支持简中"], ["audio", "中文配音"]]} />
          <Select label="Steam Deck" value={f.deck} onChange={set("deck")} options={[["v", "已验证"], ["p", "可运行及以上"]]} />
          <Select label="系统" value={f.os} onChange={set("os")} options={[["mac", "macOS"], ["linux", "Linux"]]} />
          <Select label="发售年份" value={f.year ? String(f.year) : ""} onChange={set("year")} options={Array.from({ length: 10 }, (_, i) => [String(year - i), `${year - i} 年`])} />
          {([["free", "免费", f.free], ["pad", "手柄", f.pad], ["vr", "VR", f.vr]] as const).map(([k, l, on]) => (
            <button key={k} className={cn("btn", on && "!border-accent/50 !text-accent")} aria-pressed={on} onClick={() => set(k)(on ? "" : "1")}>{l}</button>
          ))}
        </div>
        {active > 0 && (
          <div className="ml-auto flex items-center gap-1">
            <button className="btn-ghost" onClick={() => setQuery(Object.fromEntries(FILTER_KEYS.map((k) => [k, null])))}><X size={13} />清空</button>
            {naming === null ? (
              <button className="btn-ghost" onClick={() => setNaming("")}><Plus size={13} />保存视图</button>
            ) : (
              <form className="flex gap-1" onSubmit={(e) => {
                e.preventDefault();
                if (!naming.trim()) return;
                saved.set((s) => [...s.filter((x) => x.name !== naming.trim()), { name: naming.trim(), hash: location.hash.slice(1) }]);
                toast("筛选视图已保存");
                setNaming(null);
              }}>
                <input autoFocus className="input w-32" placeholder="视图名称" value={naming} onChange={(e) => setNaming(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setNaming(null)} />
                <button className="btn">保存</button>
              </form>
            )}
          </div>
        )}
      </div>
      {views.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {views.map((v) => (
            <span key={v.name} className="chip">
              <button onClick={() => go(v.hash)}>{v.name}</button>
              <button aria-label={`删除视图 ${v.name}`} className="text-faint hover:text-bad" onClick={() => {
                const before = saved.get();
                saved.set((s) => s.filter((x) => x.name !== v.name));
                toast("已删除视图", () => saved.set(before));
              }}><X size={11} /></button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------- 列表 ----------
export function GameList({ games, sort, onSort, name = "games", extra, toolbar }: { games: Game[]; sort: SortKey; onSort: (k: SortKey) => void; name?: string; extra?: (g: Game) => ReactNode; toolbar?: ReactNode }) {
  const data = useData();
  const view = settings.use().view;
  const [preview, setPreview] = useState<Game | null>(null);
  const more = useMore(games.length, 48, `${parseRoute().path}?${parseRoute().q}`);
  const [ref, seen] = useInView<HTMLDivElement>();
  const [armed, setArmed] = useState(false);
  useEffect(() => setArmed(seen), [seen]);
  const needMore = data.loadedShards < data.meta.shards.length;
  const shown = games.slice(0, more.n);
  const th = (k: SortKey, label: string, cls = "") => (
    <th className={cn("px-3 py-2.5 font-normal", cls)}>
      <button className={cn("inline-flex items-center gap-1 hover:text-fg", sort === k && "text-accent")} onClick={() => onSort(sort === k ? "rank" : k)}>{label}{sort === k && <ChevronDown size={12} />}</button>
    </th>
  );
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <span className="text-xs text-mute">{games.length.toLocaleString()} 款</span>
        {toolbar}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <Select label="默认排序" value={sort === "rank" ? "" : sort} onChange={(v) => onSort((v || "rank") as SortKey)} options={SORTS.slice(1)} />
          <Seg value={view} onChange={(v) => settings.set((s) => ({ ...s, view: v }))} items={[["list", <List key="l" size={14} aria-label="表格视图" />], ["grid", <LayoutGrid key="g" size={14} aria-label="卡片视图" />]]} />
          <button className="btn" onClick={() => exportCSV(`playpulse-${name}.csv`, [
            ["AppID", "名称", "当前在线", "评测数", "好评率", "价格(元)", "折扣%", "发售日", "商店链接"],
            ...games.slice(0, 5000).map((g) => [g.id, g.name, g.players < 0 ? "" : g.players, g.count, g.pct < 0 ? "" : g.pct, g.price < 0 ? "" : g.price / 100, g.discount, dateOfDay(g.day), `https://store.steampowered.com/app/${g.id}`]),
          ])}><Download size={13} />CSV</button>
        </div>
      </div>
      {!games.length ? (
        <div className="card">
          <Empty title="没有符合条件的游戏" hint={needMore ? "当前只在热门库中查找，可以加载全库后再试。" : "放宽一些筛选条件试试。"}
            action={needMore ? <button className="btn btn-primary" disabled={data.loadingAll} onClick={() => void loadAll()}>{data.loadingAll ? "加载中…" : "加载全库"}</button> : undefined} />
        </div>
      ) : view === "grid" ? (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-4">
          {shown.map((g) => <GameCard key={g.id} g={g} sub={extra?.(g)} />)}
        </div>
      ) : (
        <div className="card overflow-x-auto p-1.5">
          <table className="w-full min-w-[320px] text-xs">
            <thead className="text-left text-faint">
              <tr>
                <th className="w-10 px-2 py-2.5 text-center font-normal">#</th>
                <th className="px-2 py-2.5 font-normal">游戏</th>
                {th("players", "在线", "hidden text-right md:table-cell")}
                {th("pct", "好评", "hidden sm:table-cell")}
                {th("price", "价格", "text-right")}
                {th("day", "发售", "hidden xl:table-cell")}
                <th className="hidden px-3 py-2.5 font-normal lg:table-cell" />
              </tr>
            </thead>
            <tbody>
              {shown.map((g, i) => (
                <tr key={g.id} className="cursor-pointer border-t border-line transition-colors hover:bg-raise/60" onClick={() => (innerWidth < 640 ? go(`/game/${g.id}`) : setPreview(g))}>
                  <td className={cn("text-center", i < 3 && sort === "rank" ? "text-accent" : "text-faint")}>{i + 1}</td>
                  <td className="max-w-0 px-2 py-2.5">
                    <div className="flex items-center gap-3">
                      <GameImage g={g} className="h-10 w-[86px]" />
                      <div className="min-w-0">
                        <a href={`#/game/${g.id}`} onClick={(e) => e.stopPropagation()} className="block truncate text-[13px] hover:text-accent">{g.name}</a>
                        <div className="truncate text-[11px] text-faint">{extra?.(g) ?? g.tags.slice(0, 3).map((t) => data.meta.tags[t]).filter(Boolean).join(" · ")}</div>
                      </div>
                    </div>
                  </td>
                  <td className="hidden px-3 text-right md:table-cell">{g.players >= 0 ? num(g.players) : <span className="text-faint">—</span>}</td>
                  <td className="hidden px-3 sm:table-cell"><Rating pct={g.pct} count={g.count} /></td>
                  <td className="px-3 text-right"><Price g={g} /></td>
                  <td className="hidden px-3 text-faint xl:table-cell">{dateOfDay(g.day)}</td>
                  <td className="hidden w-px px-2 lg:table-cell"><Actions g={g} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!more.done && games.length > 0 && (
        <div ref={ref} className="mt-4 flex justify-center">
          <button className="btn" onClick={more.more}>继续显示（{more.n.toLocaleString()} / {games.length.toLocaleString()}）{armed ? "" : ""}</button>
        </div>
      )}
      {more.done && needMore && games.length > 0 && (
        <div className="mt-4 flex justify-center">
          <button className="btn" disabled={data.loadingAll} onClick={() => void loadAll()}>{data.loadingAll ? `加载全库 ${data.loadedShards}/${data.meta.shards.length}…` : "当前为热门库，加载全库 18 万+ 款"}</button>
        </div>
      )}
      <Preview g={preview} close={() => setPreview(null)} />
    </div>
  );
}

export function Preview({ g, close }: { g: Game | null; close: () => void }) {
  const data = useData();
  const [d, setD] = useState<Detail | null>(null);
  useEffect(() => {
    setD(null);
    if (!g) return;
    let live = true;
    void loadStaticDetail(g.id).then((x) => live && setD(x));
    return () => { live = false; };
  }, [g?.id]);
  return (
    <Drawer open={!!g} onClose={close} title={g?.name}>
      {g && (
        <div className="space-y-4">
          <GameImage g={g} className="aspect-[460/215] w-full !rounded-xl" />
          {d?.desc && <p className="text-[13px] leading-6 text-mute">{d.desc}</p>}
          <div className="flex flex-wrap gap-1.5">{g.tags.map((t) => data.meta.tags[t] && <span key={t} className="chip">{data.meta.tags[t]}</span>)}</div>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-[13px]">
            {([
              ["价格", <Price key="p" g={g} />],
              ["好评", <Rating key="r" pct={g.pct} count={g.count} />],
              ["当前在线", g.players >= 0 ? num(g.players) : "—"],
              ["发售", g.day > today() ? "即将发售" : dateOfDay(g.day)],
              ["中文", g.flags & F.cnAudio ? "含配音" : g.flags & F.cnUI ? "支持" : "不支持"],
              ["Steam Deck", DECK[deckOf(g)]],
            ] as [string, ReactNode][]).map(([k, v]) => (
              <div key={k}><dt className="text-xs text-faint">{k}</dt><dd className="mt-0.5">{v}</dd></div>
            ))}
          </dl>
          <div className="flex items-center gap-2 pt-1">
            <a className="btn btn-primary flex-1 justify-center" href={`#/game/${g.id}`} onClick={close}>完整详情<ArrowUpRight size={14} /></a>
            <Actions g={g} />
          </div>
        </div>
      )}
    </Drawer>
  );
}
