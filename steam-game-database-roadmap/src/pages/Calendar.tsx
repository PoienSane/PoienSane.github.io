import { ChevronLeft, ChevronRight, Star } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Empty, Img, More, Panel, Price, Score, Seg } from "../components/ui";
import { useAsync } from "../lib/cloud";
import { F, useData, type Game } from "../lib/data";
import { loadCharts } from "../lib/extra";
import { cn, num, setQuery, today, useRoute } from "../lib/util";

const WEEK = ["一", "二", "三", "四", "五", "六", "日"];
const iso = (d: number) => new Date(d * 86400000).toISOString().slice(0, 10);

export default function Calendar() {
  const data = useData();
  const route = useRoute();
  const t = today();
  const month = route.q.get("m") || iso(t).slice(0, 7);
  const picked = Number(route.q.get("d") || 0);
  const [only, setOnly] = useState<"all" | "cn" | "hot">("all");
  const [n, setN] = useState(24);
  const charts = useAsync("charts", loadCharts);
  const wish = useMemo(() => new Map((charts.data?.wishlist ?? []).map(([id], i) => [id, i + 1])), [charts.data]);

  const [y, m] = month.split("-").map(Number);
  const first = Math.floor(Date.UTC(y, m - 1, 1) / 86400000);
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const lead = (new Date(first * 86400000).getUTCDay() + 6) % 7;
  const shift = (k: number) => setQuery({ m: iso(Math.floor(Date.UTC(y, m - 1 + k, 1) / 86400000)).slice(0, 7), d: "" });

  // 热度：愿望单名次优先（未发售游戏没有评测），其次评测量与在线
  const heat = (g: Game) => (wish.has(g.id) ? 1e8 - wish.get(g.id)! : 0) + g.count + Math.max(0, g.players);

  const byDay = useMemo(() => {
    const map = new Map<number, Game[]>();
    for (const g of data.games) {
      if (g.day < first || g.day >= first + days) continue;
      if (only === "cn" && !(g.flags & F.cnUI)) continue;
      if (only === "hot" && !wish.has(g.id) && g.count < 50) continue;
      const list = map.get(g.day);
      if (list) list.push(g); else map.set(g.day, [g]);
    }
    for (const list of map.values()) list.sort((a, b) => heat(b) - heat(a));
    return map;
  }, [data.games, first, days, only, wish]);

  const total = [...byDay.values()].reduce((a, l) => a + l.length, 0);
  const busiest = Math.max(1, ...[...byDay.values()].map((l) => l.length));
  const sel = picked >= first && picked < first + days ? picked : t >= first && t < first + days ? t : first;
  const list = byDay.get(sel) ?? [];
  const highlights = useMemo(() => [...byDay.values()].flat().sort((a, b) => heat(b) - heat(a)).slice(0, 8), [byDay]);
  useEffect(() => setN(24), [sel, only]);

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="page-title">发售日历</h1>
        <div className="inline-flex items-center gap-1">
          <button className="btn btn-sm" aria-label="上个月" onClick={() => shift(-1)}><ChevronLeft size={15} /></button>
          <b className="num min-w-[92px] text-center text-[15px]">{y} 年 {m} 月</b>
          <button className="btn btn-sm" aria-label="下个月" onClick={() => shift(1)}><ChevronRight size={15} /></button>
          <button className="btn btn-sm" onClick={() => setQuery({ m: "", d: "" })}>回到今天</button>
        </div>
        <Seg value={only} onChange={setOnly} options={[["all", "全部"], ["cn", "有中文"], ["hot", "受关注"]]} />
        <span className="ml-auto text-[13px] text-mute">本月 <b className="num text-fg">{num(total)}</b> 款</span>
      </div>

      {highlights.length > 0 && (
        <div className="no-bar grid grid-flow-col gap-2 overflow-x-auto pb-0.5" style={{ gridAutoColumns: "minmax(176px,1fr)" }}>
          {highlights.map((g) => (
            <a key={g.id} href={`#/game/${g.id}`} className="card">
              <div className="aspect-[616/353] overflow-hidden"><Img g={g} className="h-full w-full" /></div>
              <div className="px-2 py-1"><div className="truncate text-[13px] font-semibold">{g.name}</div><div className="text-[12px] text-faint">{iso(g.day).slice(5)}{wish.has(g.id) ? ` · 期待 #${wish.get(g.id)}` : g.count ? ` · ${num(g.count)} 评测` : ""}</div></div>
            </a>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 items-start gap-2.5 xl:grid-cols-[minmax(0,1fr)_400px]">
        <div className="panel p-2">
          <div className="grid grid-cols-7 gap-1 pb-1 text-center text-[12px] text-faint">{WEEK.map((w) => <span key={w}>周{w}</span>)}</div>
          <div className="grid grid-cols-7 gap-1">
            {Array.from({ length: lead }, (_, i) => <span key={`b${i}`} />)}
            {Array.from({ length: days }, (_, i) => {
              const d = first + i;
              const games = byDay.get(d) ?? [];
              return (
                <button key={d} onClick={() => setQuery({ d: String(d) })} aria-pressed={d === sel} aria-label={`${iso(d)}，${games.length} 款`}
                  className={cn("flex min-h-[64px] min-w-0 flex-col gap-1 overflow-hidden rounded-lg border p-1 text-left transition-colors sm:min-h-[104px]",
                    d === sel ? "border-accent bg-accent/10" : "border-line bg-bg hover:border-faint", d < t && d !== sel && "opacity-80")}>
                  <span className="flex items-baseline justify-between gap-1">
                    <b className={cn("num text-[13px]", d === t && "rounded bg-accent px-1 text-[var(--accent-ink)]")}>{i + 1}</b>
                    {games.length > 0 && <span className="num text-[11px] text-faint">{games.length}</span>}
                  </span>
                  <span className="hidden flex-col gap-0.5 sm:flex">
                    {games.slice(0, 2).map((g) => <Img key={g.id} g={g} kind="thumb" className="h-[30px] w-full rounded" />)}
                  </span>
                  <span className="mt-auto h-[3px] rounded-full bg-accent" style={{ width: `${(games.length / busiest) * 100}%`, opacity: games.length ? 0.75 : 0 }} />
                </button>
              );
            })}
          </div>
          <p className="m-0 px-1 pt-2 text-[12px] text-faint">细条长度 = 当天款数。月末、季末、年末的款数常偏高：Steam 上只写了月份或年份的作品会被记在这些占位日期上。</p>
        </div>

        <Panel title={`${iso(sel).slice(5).replace("-", " 月 ")} 日 · 周${WEEK[(new Date(sel * 86400000).getUTCDay() + 6) % 7]}`} extra={`${num(list.length)} 款`} className="xl:sticky xl:top-[64px] xl:max-h-[calc(100vh-76px)]">
          {!list.length ? <Empty title="这一天没有发售记录">换一天看看，或切换上面的筛选。</Empty> : (
            <div className="min-h-0 overflow-auto">
              {list.slice(0, n).map((g) => (
                <a key={g.id} href={`#/game/${g.id}`} className="row flex items-center gap-2.5 p-1">
                  <Img g={g} className="h-[45px] w-[96px] shrink-0 rounded-md" />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1"><b className="truncate text-[13.5px] font-medium">{g.name}</b>{wish.has(g.id) && <Star size={12} className="shrink-0 text-[var(--gold)]" fill="currentColor" />}</span>
                    <span className="flex items-center justify-between gap-2 text-[12.5px]">{g.flags & F.soon ? <span className="text-faint">待发售</span> : <Score g={g} />}{!(g.flags & F.soon) && <Price g={g} />}</span>
                  </span>
                </a>
              ))}
              <More total={list.length} shown={Math.min(n, list.length)} onMore={() => setN((x) => x + 48)} />
            </div>
          )}
        </Panel>
      </div>
    </>
  );
}
