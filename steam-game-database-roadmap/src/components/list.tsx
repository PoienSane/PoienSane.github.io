import { useEffect, useState, type ReactNode } from "react";
import { cn } from "../utils/cn";
import { dateOfDay, exportCSV, go, num, setQuery, settings, useRoute } from "../lib/app";
import { F, deckOf, loadAll, useData, type Game } from "../lib/data";
import { Actions, Delta, Empty, GameCard, GameImage, Price, Rating, TagList, VirtualList } from "./ui";
import { Spark } from "./charts";
import { IDownload, IExternal, IFilter, IGrid, ITable, IClose } from "./icons";

// ---------- 筛选（状态存于 URL） ----------
export interface Filters { q: string; tag: number[]; max: number; pct: number; disc: number; min: number; free: boolean; cn: boolean; deck: boolean; mac: boolean; linux: boolean; pad: boolean; vr: boolean; year: number }
export function useFilters(): Filters {
  const q = useRoute().q;
  const n = (k: string) => Number(q.get(k) || 0);
  return {
    q: q.get("q") || "", tag: (q.get("tag") || "").split(",").filter(Boolean).map(Number), max: n("max"), pct: n("pct"), disc: n("disc"), min: n("min"),
    free: !!n("free"), cn: !!n("cn"), deck: !!n("deck"), mac: !!n("mac"), linux: !!n("linux"), pad: !!n("pad"), vr: !!n("vr"), year: n("year"),
  };
}
export function applyFilters(games: Game[], f: Filters) {
  const s = f.q.trim().toLowerCase();
  const y0 = f.year ? Date.UTC(f.year, 0, 1) / 86400000 : 0;
  const y1 = f.year ? Date.UTC(f.year + 1, 0, 1) / 86400000 : 0;
  return games.filter((g) =>
    (!s || g.lower.includes(s)) &&
    (!f.tag.length || f.tag.every((t) => g.tags.includes(t))) &&
    (!f.max || (g.price >= 0 && g.price <= f.max * 100)) &&
    (!f.pct || g.pct >= f.pct) &&
    (!f.disc || g.discount >= f.disc) &&
    (!f.min || g.count >= f.min) &&
    (!f.free || g.flags & F.free) &&
    (!f.cn || g.flags & F.cnUI) &&
    (!f.deck || deckOf(g) === 3) &&
    (!f.mac || g.flags & F.mac) &&
    (!f.linux || g.flags & F.linux) &&
    (!f.pad || g.flags & F.pad) &&
    (!f.vr || g.flags & F.vr) &&
    (!f.year || (g.day >= y0 && g.day < y1)),
  );
}

const TOGGLES: [keyof Filters, string][] = [["free", "免费"], ["cn", "支持中文"], ["deck", "Deck 已验证"], ["pad", "手柄支持"], ["mac", "macOS"], ["linux", "Linux"], ["vr", "VR"]];
export function FilterBar({ showSearch, showDisc }: { showSearch?: boolean; showDisc?: boolean }) {
  const f = useFilters();
  const { meta } = useData();
  const [more, setMore] = useState(false);
  const sel = (k: string, v: number, label: string, opts: [number, string][]) => (
    <select className="field" value={v} aria-label={label} onChange={(e) => setQuery({ [k]: Number(e.target.value) ? e.target.value : null })}>
      <option value={0}>{label}</option>
      {opts.map(([val, l]) => <option key={val} value={val}>{l}</option>)}
    </select>
  );
  const years = Array.from({ length: new Date().getFullYear() - 2005 }, (_, i) => new Date().getFullYear() - i);
  const active = f.tag.length + [f.max, f.pct, f.disc, f.min, f.year].filter(Boolean).length + TOGGLES.filter(([k]) => f[k]).length + (f.q ? 1 : 0);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {showSearch && <input className="field w-full sm:w-56" placeholder="按名称过滤" defaultValue={f.q} key={f.q ? "q" : "e"} autoFocus={!!f.q} onChange={(e) => setQuery({ q: e.target.value || null })} />}
        <select className="field" value="" aria-label="添加标签" onChange={(e) => setQuery({ tag: [...f.tag, Number(e.target.value)].join(",") })}>
          <option value="" disabled>标签</option>
          {Object.entries(meta.tags).filter(([id]) => !f.tag.includes(+id)).map(([id, n]) => <option key={id} value={id}>{n}</option>)}
        </select>
        {sel("max", f.max, "价格不限", [[20, "¥20 以内"], [50, "¥50 以内"], [100, "¥100 以内"], [200, "¥200 以内"]])}
        {sel("pct", f.pct, "好评不限", [[70, "好评 70%+"], [80, "好评 80%+"], [90, "好评 90%+"], [95, "好评 95%+"]])}
        {sel("min", f.min, "评测数不限", [[10, "10+ 评测"], [100, "100+ 评测"], [1000, "1000+ 评测"], [10000, "1万+ 评测"]])}
        {showDisc && sel("disc", f.disc, "折扣不限", [[20, "-20% 起"], [50, "-50% 起"], [75, "-75% 起"], [90, "-90% 起"]])}
        <button className="chip !h-[34px]" data-on={more} onClick={() => setMore(!more)}><IFilter />更多</button>
      </div>
      {more && (
        <div className="fade flex flex-wrap items-center gap-2">
          {sel("year", f.year, "发售年份不限", years.map((y) => [y, `${y} 年`]))}
          {TOGGLES.map(([k, l]) => <button key={k} className="chip" data-on={!!f[k]} onClick={() => setQuery({ [k]: f[k] ? null : "1" })}>{l}</button>)}
        </div>
      )}
      {active > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {f.tag.map((t) => <button key={t} className="chip" data-on="true" onClick={() => setQuery({ tag: f.tag.filter((x) => x !== t).join(",") || null })}>{meta.tags[t] ?? t}<IClose size={12} /></button>)}
          <button className="text-xs text-mute hover:text-accent" onClick={() => setQuery({ q: null, tag: null, max: null, pct: null, disc: null, min: null, year: null, ...Object.fromEntries(TOGGLES.map(([k]) => [k, null])) })}>清除全部（{active}）</button>
        </div>
      )}
    </div>
  );
}

// ---------- 排序 ----------
export type SortKey = "rank" | "name" | "players" | "count" | "pct" | "price" | "discount" | "date" | "value";
const cmp: Record<Exclude<SortKey, "rank">, (a: Game, b: Game) => number> = {
  name: (a, b) => a.name.localeCompare(b.name, "zh"),
  players: (a, b) => b.players - a.players,
  count: (a, b) => b.count - a.count,
  pct: (a, b) => b.wilson - a.wilson,
  price: (a, b) => (a.price < 0 ? 1e12 : a.price) - (b.price < 0 ? 1e12 : b.price),
  discount: (a, b) => b.discount - a.discount || b.count - a.count,
  date: (a, b) => b.day - a.day,
  value: (a, b) => b.value - a.value || b.count - a.count,
};
export const sortGames = (list: Game[], key: SortKey) => (key === "rank" ? list : [...list].sort(cmp[key]));

export function useIsMobile() {
  const [m, set] = useState(() => matchMedia("(max-width: 767px)").matches);
  useEffect(() => {
    const q = matchMedia("(max-width: 767px)");
    const f = () => set(q.matches);
    q.addEventListener("change", f);
    return () => q.removeEventListener("change", f);
  }, []);
  return m;
}

/** 表格 / 网格两用列表：排序、虚拟滚动、导出、快速预览 */
export function GameList({ games, sort, onSort, change, name = "games", toolbar, onPreview }: {
  games: Game[]; sort: SortKey; onSort: (k: SortKey) => void; change?: (g: Game) => number | null; name?: string; toolbar?: ReactNode; onPreview?: (g: Game) => void;
}) {
  const s = settings.use();
  const { meta } = useData();
  const mobile = useIsMobile();
  const [grid, setGrid] = useState(false);
  const [limit, setLimit] = useState(48);
  useEffect(() => setLimit(48), [games]);
  const h = s.dense ? 44 : 60;
  const cols = "grid items-center gap-2 px-2 md:gap-3 md:px-3 grid-cols-[1.6rem_minmax(0,1fr)_auto] md:grid-cols-[2.5rem_3rem_minmax(0,1fr)_5.5rem_5.5rem_6.5rem_9.5rem] xl:grid-cols-[2.5rem_3rem_minmax(0,1fr)_5.5rem_6rem_7rem_6rem_10rem_7rem]";
  const th = (k: SortKey, label: string, cls = "") => (
    <button className={cn("text-right hover:text-fg", sort === k && "font-semibold text-accent", cls)} onClick={() => onSort(sort === k ? "rank" : k)}>{label}{sort === k ? " ↓" : ""}</button>
  );
  const rankColor = ["border-[#d4a72c] text-gold", "border-[#9aa4b2]", "border-[#b87333] text-[#b87333]"];
  const csv = () => exportCSV(`playpulse-${name}.csv`, [["排名", "AppID", "名称", "当前在线", "评测数", "好评率", "现价(元)", "折扣%", "发售日"],
    ...games.slice(0, 5000).map((g, i) => [i + 1, g.id, g.name, g.players < 0 ? "" : g.players, g.count, g.pct < 0 ? "" : g.pct, g.price < 0 ? "" : g.price / 100, g.discount, dateOfDay(g.day)])]);

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs text-mute">共 <b className="text-fg">{games.length.toLocaleString()}</b> 款</div>
        <div className="flex items-center gap-1">
          {toolbar}
          <select className="field !h-8 md:hidden" value={sort} aria-label="排序" onChange={(e) => onSort(e.target.value as SortKey)}>
            {[["rank", "默认"], ["players", "在线"], ["count", "评测数"], ["pct", "好评"], ["price", "价格"], ["discount", "折扣"], ["date", "发售日"]].map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
          <button className="chip !hidden !border-0 md:!inline-flex" onClick={() => settings.set({ ...s, dense: !s.dense })}>{s.dense ? "紧凑" : "舒适"}</button>
          <button className="icon-btn" data-on={!grid} title="表格视图" aria-label="表格视图" onClick={() => setGrid(false)}><ITable /></button>
          <button className="icon-btn" data-on={grid} title="网格视图" aria-label="网格视图" onClick={() => setGrid(true)}><IGrid /></button>
          <button className="icon-btn" title="导出 CSV（前 5000 行）" aria-label="导出 CSV" onClick={csv}><IDownload /></button>
        </div>
      </div>
      {!games.length ? (
        <div className="card"><Empty title="没有符合条件的游戏" hint="尝试放宽筛选条件，或在“全库”页加载全部游戏。" action={<button className="btn" onClick={() => void loadAll()}>加载全库后再找</button>} /></div>
      ) : grid ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{games.slice(0, limit).map((g) => <GameCard key={g.id} g={g} />)}</div>
          {limit < games.length && <div className="mt-4 text-center"><button className="btn" onClick={() => setLimit(limit + 48)}>加载更多</button></div>}
        </>
      ) : (
        <div className="card">
          <div className={cn(cols, "sticky top-14 z-10 h-9 rounded-t-xl border-b border-line bg-surface/85 text-xs text-mute backdrop-blur")}>
            <span>#</span><span className="hidden md:block">{change ? "变化" : ""}</span>{th("name", "游戏", "!text-left")}
            <span className="hidden xl:block" title="近 12 个月每月评测量">评测趋势</span>{th("players", "当前在线", "hidden md:block")}{th("pct", "好评", "hidden md:block")}{th("date", "发售日", "hidden xl:block")}{th("price", "价格")}<span className="hidden xl:block" />
          </div>
          <VirtualList items={games} height={mobile ? 60 : h} render={(g, i) => (
            <div className={cn(cols, "group h-full cursor-pointer border-b border-line/70 transition-colors hover:bg-raise")} onClick={() => (onPreview && !mobile ? onPreview(g) : go(`/game/${g.id}`))}
              role="link" tabIndex={0} onKeyDown={(e) => e.key === "Enter" && go(`/game/${g.id}`)}>
              <span className={cn("grid h-6 w-6 place-items-center rounded-full text-xs font-semibold", i < 3 ? `border ${rankColor[i]}` : "text-faint")}>{i + 1}</span>
              <span className="hidden md:block">{change && <Delta v={change(g)} />}</span>
              <span className="flex min-w-0 items-center gap-3">
                <GameImage g={g} className={s.dense && !mobile ? "h-8 w-[68px]" : "h-8 w-[64px] md:h-10 md:w-[86px]"} />
                <span className="flex min-w-0 flex-col">
                  <span className="truncate font-semibold" title={g.name}>{g.name}</span>
                  {mobile ? <span className="truncate text-xs"><Rating pct={g.pct} count={g.count} showCount={false} />{g.players >= 0 && <span className="ml-2 text-faint">{num(g.players)} 在线</span>}</span> : !s.dense && <TagList g={g} />}
                </span>
              </span>
              <span className="hidden xl:block"><Spark data={meta.trends[g.id]} /></span>
              <span className="hidden text-right font-semibold md:block">{num(g.players)}</span>
              <span className="hidden text-right md:block"><Rating pct={g.pct} count={g.count} /></span>
              <span className="hidden text-right text-xs text-mute xl:block">{dateOfDay(g.day)}</span>
              <span className="flex justify-end"><Price g={g} /></span>
              <span className="hidden justify-end opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 xl:flex">
                <Actions g={g} />
                <a className="icon-btn" href={`https://store.steampowered.com/app/${g.id}`} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} title="前往 Steam" aria-label="前往 Steam"><IExternal /></a>
              </span>
            </div>
          )} />
        </div>
      )}
    </div>
  );
}
