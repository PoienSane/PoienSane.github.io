import { useEffect, useMemo, useRef, useState } from "react";
import { Spark } from "../components/charts";
import { IDownload, IGrid, ISort, ITable } from "../components/icons";
import { Actions, Btn, Chip, Delta, Empty, GameCard, GameImage, Hint, LowBadge, PriceTag, Rank, Seg, Tabs, cx, isLow, openGame } from "../components/ui";
import { BOARDS, board, tagsOf, useData, type Board } from "../lib/data";
import { csv, num, pct } from "../lib/format";
import { setQuery, useRoute } from "../lib/router";
import { useStore } from "../lib/store";
import type { G } from "../lib/types";

const BUCKETS = [-Infinity, -0.5, -0.3, -0.15, -0.05, 0.05, 0.15, 0.3, 0.5, 1, Infinity];
type SortKey = "rank" | "name" | "ccu" | "chg" | "rate" | "price";

export default function Rankings() {
  const { games, cat } = useData();
  const s = useStore();
  const { query } = useRoute();
  const tab = (query.get("tab") as Board) || "online";
  const view = query.get("view") === "grid" ? "grid" : "table";
  const [sort, setSort] = useState<{ k: SortKey; dir: 1 | -1 }>({ k: "rank", dir: 1 });
  const [limit, setLimit] = useState(50);
  const sentinel = useRef<HTMLDivElement>(null);
  const info = BOARDS.find((b) => b.id === tab)!;
  const price = query.get("price") ?? "";
  const tag = query.get("tag") ?? "";
  const zh = query.get("zh") === "1";
  const deck = query.get("deck") === "1";
  const bucket = query.get("chg");
  const set = (patch: Record<string, string | undefined>) => setQuery("/rankings", { ...Object.fromEntries(query), ...patch });

  // 有足够在线历史时用 24h 变化，否则用评价热度变化
  const has24 = useMemo(() => games.filter((g) => g.m.chg24 != null).length > games.length * 0.5, [games]);
  const chgOf = (g: G) => (has24 ? g.m.chg24 : g.m.surge);
  const usePlayers = useMemo(() => games.filter((g) => g.h.length >= 12).length > games.length * 0.5, [games]);

  const base = useMemo(() => board(games, tab).map((g, i) => ({ g, rank: i + 1 })), [games, tab]);
  const filtered = base.filter(({ g }) =>
    (!price || (price === "free" ? g.free : price === "sale" ? g.pr && g.pr[2] > 0 : g.pr && g.pr[0] <= Number(price) * 100)) &&
    (!tag || g.tags.some((t) => String(t[0]) === tag)) && (!zh || g.zh > 0) && (!deck || g.deck === 3));
  const hist = BUCKETS.slice(0, -1).map((lo, i) => filtered.filter(({ g }) => { const v = chgOf(g); return v != null && v >= lo && v < BUCKETS[i + 1]; }).length);
  const rows = filtered
    .filter(({ g }) => { if (bucket == null) return true; const i = Number(bucket), v = chgOf(g); return v != null && v >= BUCKETS[i] && v < BUCKETS[i + 1]; })
    .sort((a, b) => {
      const f = ({ g, rank }: { g: G; rank: number }) =>
        ({ rank, name: 0, ccu: g.ccu ?? 0, chg: chgOf(g) ?? -9, rate: g.m.rate ?? 0, price: g.free ? 0 : g.pr?.[0] ?? 1e9 })[sort.k];
      return (sort.k === "name" ? a.g.n.localeCompare(b.g.n, "zh-CN") : f(a) - f(b)) * sort.dir;
    });

  useEffect(() => setLimit(50), [tab, price, tag, zh, deck, bucket]);
  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setLimit((l) => l + 50), { rootMargin: "400px" });
    io.observe(el);
    return () => io.disconnect();
  }, [rows.length, view]);

  const topTags = useMemo(() => {
    const m = new Map<number, number>();
    games.forEach((g) => g.tags.slice(0, 5).forEach(([t]) => m.set(t, (m.get(t) ?? 0) + 1)));
    return [...m].sort((a, b) => b[1] - a[1]).slice(0, 30);
  }, [games]);

  const Th = ({ k, children, className }: { k: SortKey; children: string; className?: string }) => (
    <th className={cx("px-2 py-2 font-normal", className)} aria-sort={sort.k === k ? (sort.dir === 1 ? "ascending" : "descending") : "none"}>
      <button type="button" className={cx("group inline-flex items-center gap-1", sort.k === k && "text-ink")}
        onClick={() => setSort({ k, dir: sort.k === k ? (-sort.dir as 1 | -1) : k === "rank" || k === "name" || k === "price" ? 1 : -1 })}>
        {children}<span className={sort.k === k ? "" : "opacity-0 group-hover:opacity-60"}><ISort size={14} /></span>
      </button>
    </th>
  );
  const rankChange = (g: G) => tab !== "online" || !g.mr || g.lw == null ? <span className="text-faint">—</span> : g.lw < 0 ? <span className="rounded bg-accent/15 px-1 text-[11px] font-semibold text-accent">NEW</span> : <Delta v={g.lw - g.mr} digits="rank" />;
  const spark = (g: G) => usePlayers ? <Spark data={g.h.map((p) => p[1])} title="近 72 小时在线" /> : <Spark data={(g.dy ?? []).map((d) => d[1] + d[2])} title="近 30 天每日评价数" />;
  const compact = s.prefs.density === "compact";
  const max = Math.max(1, ...hist);

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-2xl font-semibold">榜单</h1>
        <div className="flex flex-wrap items-center gap-2">
          <Seg value={s.prefs.density} onChange={(density) => s.setPrefs({ density })} items={[{ id: "compact", label: "紧凑" }, { id: "cozy", label: "舒适" }]} />
          <Seg value={view} onChange={(v) => set({ view: v === "grid" ? "grid" : undefined })} items={[{ id: "table", label: <ITable size={14} />, title: "表格" }, { id: "grid", label: <IGrid size={14} />, title: "卡片" }]} />
          <Btn onClick={() => csv(`playpulse-${tab}.csv`, [["排名", "AppID", "名称", "在线", "好评率", "价格(元)", "折扣%"], ...rows.map(({ g, rank }) => [rank, g.id, g.n, g.ccu, g.m.rate, g.pr ? g.pr[0] / 100 : g.free ? 0 : "", g.pr?.[2]])])}><IDownload size={14} />CSV</Btn>
        </div>
      </div>
      <Tabs value={tab} onChange={(t) => { setSort({ k: "rank", dir: 1 }); set({ tab: t, chg: undefined }); }} items={BOARDS} />
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="text-faint">{info.note}</span>
        <span className="ml-auto flex flex-wrap items-center gap-2">
          <select aria-label="价格" value={price} onChange={(e) => set({ price: e.target.value })} className="rounded-lg border border-line bg-surface px-2 py-1">
            <option value="">价格不限</option><option value="free">免费</option><option value="sale">折扣中</option><option value="50">¥50 以内</option><option value="100">¥100 以内</option><option value="200">¥200 以内</option>
          </select>
          <select aria-label="类型标签" value={tag} onChange={(e) => set({ tag: e.target.value })} className="rounded-lg border border-line bg-surface px-2 py-1">
            <option value="">全部标签</option>{topTags.map(([t]) => <option key={t} value={t}>{cat.tags[t]}</option>)}
          </select>
          <Chip active={zh} onClick={() => set({ zh: zh ? undefined : "1" })}>支持简中</Chip>
          <Chip active={deck} onClick={() => set({ deck: deck ? undefined : "1" })}>Deck 已验证</Chip>
        </span>
      </div>

      <div className="flex items-end gap-4 rounded-xl border border-line bg-surface px-4 py-2">
        <div className="shrink-0 text-xs text-faint">{has24 ? "24 小时在线变化分布" : "评价热度变化分布"}<Hint text={has24 ? "当前在线对比 24 小时前" : "近 7 天日均评价相对此前三周。在线历史积累满 24 小时后切换为在线变化。"} />
          <div>共 {rows.length} 款{bucket != null && <button type="button" className="ml-2 text-accent" onClick={() => set({ chg: undefined })}>清除区间</button>}</div></div>
        <div className="flex h-10 flex-1 items-end gap-0.5">
          {hist.map((n, i) => {
            const label = `${isFinite(BUCKETS[i]) ? pct(BUCKETS[i]) : "更低"} ~ ${isFinite(BUCKETS[i + 1]) ? pct(BUCKETS[i + 1]) : "更高"}：${n} 款`;
            return <button key={i} type="button" title={label} aria-label={label} onClick={() => set({ chg: bucket === String(i) ? undefined : String(i) })} className="flex h-full flex-1 items-end">
              <span className="block w-full rounded-sm" style={{ height: `${Math.max(6, (n / max) * 100)}%`, background: i < 4 ? "var(--down)" : i > 4 ? "var(--up)" : "var(--faint)", opacity: bucket == null || bucket === String(i) ? 0.8 : 0.25 }} />
            </button>;
          })}
        </div>
      </div>

      {!rows.length ? <Empty title="没有符合条件的游戏" action={<Btn onClick={() => set({ price: undefined, tag: undefined, zh: undefined, deck: undefined, chg: undefined })}>放宽筛选条件</Btn>} /> : view === "grid" ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">{rows.slice(0, limit).map(({ g, rank }) => <GameCard key={g.id} g={g} note={`第 ${rank} 名 · 在线 ${num(g.ccu)}`} />)}</div>
      ) : (
        <div className="rounded-xl border border-line bg-surface">
          <table className="w-full table-fixed border-collapse text-left">
            <thead className="sticky top-[86px] z-10 text-xs text-faint">
              <tr className="border-b border-line bg-surface/90 backdrop-blur">
                <Th k="rank" className="w-12">#</Th>
                <th className="hidden w-16 px-2 font-normal sm:table-cell">变化</th>
                <Th k="name">游戏</Th>
                <th className="hidden w-32 px-2 font-normal lg:table-cell">{usePlayers ? "72 小时在线" : "30 天评价热度"}</th>
                <Th k="ccu" className="w-20 text-right">在线</Th>
                <Th k="chg" className="hidden w-24 text-right md:table-cell">{has24 ? "24H" : "热度变化"}</Th>
                <Th k="rate" className="hidden w-20 text-right md:table-cell">好评</Th>
                <Th k="price" className="hidden w-44 text-right xl:table-cell">价格</Th>
                <th className="hidden w-44 lg:table-cell"><span className="sr-only">操作</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, limit).map(({ g, rank }) => (
                <tr key={g.id} onClick={(e) => openGame(g.id, e)} tabIndex={0} onKeyDown={(e) => e.key === "Enter" && openGame(g.id)}
                  className="group cursor-pointer border-b border-line/60 last:border-0 hover:bg-surface2" style={{ height: compact ? 40 : 56 }}>
                  <td className="px-2"><Rank n={rank} /></td>
                  <td className="hidden px-2 sm:table-cell">{rankChange(g)}</td>
                  <td className="px-2">
                    <span className="flex items-center gap-3">
                      <GameImage g={g} className={cx("rounded", compact ? "h-6 w-[52px]" : "h-9 w-[78px]")} />
                      <span className="min-w-0">
                        <span className="block truncate" title={g.en}>{g.n}</span>
                        {!compact && <span className="block truncate text-xs text-faint">{tagsOf(cat, g).join(" · ")}</span>}
                      </span>
                    </span>
                  </td>
                  <td className="hidden px-2 lg:table-cell">{spark(g)}</td>
                  <td className="px-2 text-right font-semibold">{num(g.ccu)}</td>
                  <td className="hidden px-2 text-right md:table-cell"><Delta v={chgOf(g)} /></td>
                  <td className="hidden px-2 text-right md:table-cell">{g.m.rate != null ? Math.round(g.m.rate * 100) + "%" : "—"}</td>
                  <td className="hidden px-2 text-right xl:table-cell">{isLow(g) && <span className="mr-1"><LowBadge /></span>}<PriceTag g={g} /></td>
                  <td className="hidden px-1 text-right lg:table-cell"><span className="row-actions"><Actions g={g} preview /></span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {limit < rows.length && <div ref={sentinel} className="py-4 text-center text-xs text-faint">加载更多…</div>}
    </>
  );
}
