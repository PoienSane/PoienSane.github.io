import { ExternalLink, Flame, Sparkles, TrendingUp } from "lucide-react";
import { useMemo } from "react";
import { Empty, Img, Kpi, Price, Score, Seg, Skel, releaseText } from "../components/ui";
import { useAsync } from "../lib/cloud";
import { useData, type Game } from "../lib/data";
import { atRecordLow, loadCharts, useRecords } from "../lib/extra";
import { cn, dateOf, num, setQuery, useRoute } from "../lib/util";

type Tab = "cn" | "us" | "now" | "wishlist";
interface Row { id: number; name: string; rank: number; last: number; weeks: number }

const HINT: Record<Tab, string> = {
  cn: "Steam 官方国区周销量榜（按收入），每周二更新",
  us: "Steam 官方美区周销量榜（按收入），每周二更新",
  now: "Steam 商店此刻的热销排序",
  wishlist: "尚未发售、愿望单热度最高的作品",
};

function Move({ row, weekly }: { row: Row; weekly: boolean }) {
  if (!weekly) return null;
  if (!row.last) return <span className="rounded bg-accent/15 px-1 text-[11px] font-bold text-accent">{row.weeks > 1 ? "回榜" : "新上榜"}</span>;
  const d = row.last - row.rank;
  if (!d) return <span className="text-[12px] text-faint">持平</span>;
  return <span className={cn("num text-[12.5px] font-semibold", d > 0 ? "text-up" : "text-down")}>{d > 0 ? "▲" : "▼"} {Math.abs(d)}</span>;
}

export default function Charts() {
  const data = useData();
  const route = useRoute();
  const tab = (route.q.get("tab") as Tab) || "cn";
  const charts = useAsync("charts", loadCharts);
  const records = useRecords();
  const weekly = tab === "cn" || tab === "us";
  const rows = useMemo<Row[]>(() => {
    const c = charts.data;
    if (!c) return [];
    if (tab === "cn" || tab === "us") return (c[tab]?.rows ?? []).map(([id, rank, last, weeks, name]) => ({ id, rank, last, weeks, name }));
    return c[tab].map(([id, name], i) => ({ id, name, rank: i + 1, last: 0, weeks: 0 }));
  }, [charts.data, tab]);

  const stats = useMemo(() => {
    const fresh = rows.filter((r) => !r.last && r.weeks <= 1).length;
    const climber = rows.filter((r) => r.last).sort((a, b) => b.last - b.rank - (a.last - a.rank))[0];
    const veteran = [...rows].sort((a, b) => b.weeks - a.weeks)[0];
    return { fresh, climber, veteran };
  }, [rows]);

  const sub = (r: Row, g?: Game) => {
    if (tab === "wishlist") return g ? releaseText(g) : "即将推出";
    if (weekly) return `连续上榜 ${r.weeks} 周`;
    return g?.players && g.players > 0 ? `${num(g.players)} 人在线` : g ? releaseText(g) : "";
  };

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="page-title">热销榜</h1>
        <Seg value={tab} onChange={(v) => setQuery({ tab: v })} options={[["cn", "国区周销"], ["us", "美区周销"], ["now", "当前热销"], ["wishlist", "愿望单期待"]]} />
        <span className="text-[12.5px] text-faint">{HINT[tab]}{charts.data ? ` · 采集于 ${dateOf(charts.data.at)}` : ""}</span>
      </div>

      {charts.loading ? <><Skel h={180} /><Skel h={480} /></> : !rows.length ? (
        <Empty title="榜单数据还没有生成">下一次定时采集（collector/charts.mjs）运行后这里就会出现。</Empty>
      ) : (
        <>
          {weekly && (
            <div className="grid grid-cols-3 gap-2">
              <Kpi label="本周新上榜" value={`${stats.fresh} 款`} color="var(--accent)" sub="上周不在榜内" />
              <Kpi label="蹿升最快" value={stats.climber ? `▲ ${stats.climber.last - stats.climber.rank}` : "—"} color="var(--up)" sub={stats.climber?.name} />
              <Kpi label="常青树" value={stats.veteran ? `${stats.veteran.weeks} 周` : "—"} color="var(--gold)" sub={stats.veteran?.name} />
            </div>
          )}

          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
            {rows.slice(0, 3).map((r, i) => {
              const g = data.byId.get(r.id);
              return (
                <a key={r.id} href={`#/game/${r.id}`} className="panel hoverlift group relative block overflow-hidden">
                  <Img g={g ?? { id: r.id, header: "", name: r.name }} eager className="aspect-[616/353] w-full" />
                  <span className="num absolute left-2 top-2 grid h-9 min-w-9 place-items-center rounded-lg bg-black/75 px-2 text-[18px] font-extrabold" style={{ color: ["#f4c14d", "#c3cede", "#dd9560"][i] }}>{r.rank}</span>
                  <div className="space-y-0.5 px-3 py-2">
                    <div className="flex items-center gap-2"><b className="min-w-0 flex-1 truncate text-[15.5px]">{g?.name ?? r.name}</b><Move row={r} weekly={weekly} /></div>
                    <div className="flex items-center justify-between gap-2 text-[13px]"><span className="truncate text-faint">{sub(r, g)}</span>{g && <Price g={g} />}</div>
                  </div>
                </a>
              );
            })}
          </div>

          <div className="panel p-1.5">
            {rows.slice(3).map((r) => {
              const g = data.byId.get(r.id);
              return (
                <a key={r.id} href={`#/game/${r.id}`} className="row grid grid-cols-[34px_56px_92px_minmax(0,1fr)_auto] items-center gap-2 px-1.5 py-1 md:grid-cols-[40px_64px_120px_minmax(0,1fr)_130px_150px]">
                  <span className="num text-center text-[15px] font-bold text-mute">{r.rank}</span>
                  <span className="text-center">{weekly ? <Move row={r} weekly /> : tab === "wishlist" ? <Sparkles size={14} className="mx-auto text-faint" /> : r.rank <= 20 ? <Flame size={14} className="mx-auto text-[var(--warn)]" /> : <TrendingUp size={14} className="mx-auto text-faint" />}</span>
                  <Img g={g ?? { id: r.id, header: "", name: r.name }} className="aspect-[616/353] w-full rounded-md" />
                  <span className="min-w-0">
                    <span className="flex items-center gap-1.5"><b className="truncate text-[14px] font-semibold">{g?.name ?? r.name}</b>{g && atRecordLow(g, records) && <span className="badge-low">史低</span>}</span>
                    <span className="block truncate text-[12.5px] text-faint">{sub(r, g)}</span>
                  </span>
                  <span className="max-md:hidden">{g ? <Score g={g} /> : <span className="text-faint">—</span>}</span>
                  <span className="text-right text-[13px]">{g ? <Price g={g} /> : <span className="inline-flex items-center gap-1 text-faint">详情<ExternalLink size={12} /></span>}</span>
                </a>
              );
            })}
          </div>
        </>
      )}
    </>
  );
}
