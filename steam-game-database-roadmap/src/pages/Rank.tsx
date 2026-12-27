import { LineChart } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { BumpChart, PALETTE, Spark, TimeChart } from "../components/charts";
import { Actions, Cover, Delta, Img, Live, More, Panel, Price, Score, Seg, Skel, released } from "../components/ui";
import { useData, type Game } from "../lib/data";
import { dbRating, useRecords } from "../lib/extra";
import { useBoard, useSite, type Ranked } from "../lib/hooks";
import { ago, cn, go, num, setQuery, today, topBy, useRoute } from "../lib/util";

type Board = "live" | "peak" | "rising" | "week" | "rated" | "db" | "record" | "reviews" | "fresh" | "year" | "value" | "cn";
const BOARDS: [Board, string][] = [["live", "实时在线"], ["peak", "区间峰值"], ["rising", "飙升榜"], ["week", "周热玩"], ["fresh", "新品热度"], ["rated", "好评榜"], ["db", "综合评分"], ["record", "记录峰值"], ["year", "年度佳作"], ["value", "性价比"], ["cn", "中文口碑"], ["reviews", "评测总量"]];
const GENRES = [19, 122, 9, 599, 597, 701, 699, 492, 1662, 1667, 1695, 3959, 1663, 113];
const MEDAL = ["#e8a33d", "#9aa8bb", "#c8804c"];
/** 每个榜单一句话说明排序依据，避免“凭什么它第一”的疑问 */
const HINT: Record<Board, string> = {
  live: "按当前在线人数排序，每分钟刷新",
  peak: "所选区间内出现过的最高在线人数",
  rising: "与区间起点相比的在线人数涨幅",
  week: "Steam 官方近一周累计游玩时长",
  fresh: "近 90 天新作，按评测量 × 好评加权",
  rated: "1000+ 评测，按平滑后的好评率排序",
  year: "近一年发售，口碑优先、热度次之",
  value: "好评率⁴ × 评测量 ÷ 价格，衡量每块钱的快乐",
  cn: "中文评测 1000+，按好评率与样本量排序",
  db: "SteamDB 公开评分算法：评测越少越向 50% 收缩",
  record: "本站累积观测到的最高在线人数",
  reviews: "按评测总量排序",
};

const COLS = "grid-cols-[40px_92px_minmax(0,1fr)_78px] md:grid-cols-[44px_132px_minmax(0,1fr)_120px_96px] xl:grid-cols-[48px_132px_minmax(0,1fr)_150px_130px_160px_100px_110px]";

/** 排序变化时让行从旧位置滑到新位置 */
function useFlip(key: string) {
  const ref = useRef<HTMLDivElement>(null);
  const prev = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    const next = new Map<string, number>();
    ref.current?.querySelectorAll<HTMLElement>("[data-flip]").forEach((el) => {
      const id = el.dataset.flip!;
      const top = el.offsetTop;
      next.set(id, top);
      const old = prev.current.get(id);
      if (old != null && old !== top) el.animate([{ transform: `translateY(${old - top}px)` }, { transform: "none" }], { duration: 550, easing: "cubic-bezier(.2,.7,.2,1)" });
    });
    prev.current = next;
  }, [key]);
  return ref;
}

export default function Rank() {
  const data = useData();
  const route = useRoute();
  const board = (route.q.get("board") as Board) || "live";
  const tag = Number(route.q.get("tag") ?? 0);
  const [view, setView] = useState<"table" | "cover">("table");
  const [hours, setHours] = useState(24);
  const [n, setN] = useState(50);
  const [picked, setPicked] = useState<number[]>([]);
  // 表头吸附到顶部导航下沿时加一点投影，滚动时过渡更自然
  const [stuck, setStuck] = useState(false);
  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = sentinel.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setStuck(!e.isIntersecting), { rootMargin: "-54px 0px 0px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [board, view]);
  const { ranks, at, loading, source } = useBoard(hours);
  const records = useRecords();
  const site = useSite();
  const live = board === "live" || board === "peak" || board === "rising";
  const byId = useMemo(() => new Map<number, Ranked>(ranks.map((r) => [r.g.id, r])), [ranks]);
  const week = useMemo(() => new Map(data.meta.mostPlayed.map((r) => [r[0], r])), [data.meta]);
  // 区间起点的名次，用来显示名次升降
  const before = useMemo(() => new Map([...ranks].filter((r) => r.base > 0).sort((a, b) => b.base - a.base).map((r, i) => [r.g.id, i + 1])), [ranks]);
  const nowRank = useMemo(() => new Map(ranks.filter((r) => r.base > 0).map((r, i) => [r.g.id, i + 1])), [ranks]);

  const rows = useMemo(() => {
    const t = today();
    const has = (g: Game) => !tag || g.tags.includes(tag);
    // 只取前 500：先算分数（单次遍历），再用定长有序表挑，避免给十万条建元组再整表排序
    const pick = (f: (g: Game) => boolean, key: (g: Game) => number) => {
      const ids: number[] = [], ks: number[] = [];
      for (const g of data.games) {
        if (!has(g) || !f(g)) continue;
        ids.push(g.id); ks.push(key(g));
      }
      const order = topBy(ids.map((_, i) => i), (a, b) => ks[b] - ks[a], 500);
      return order.map((i) => data.byId.get(ids[i])).filter((g): g is Game => !!g);
    };
    const fromLive = (l: Ranked[]) => l.map((r) => r.g).filter(has);
    switch (board) {
      case "peak": return fromLive([...ranks].sort((a, b) => b.peak - a.peak));
      case "rising": return fromLive(ranks.filter((r) => r.base > 500 && r.series.length > 2).sort((a, b) => b.change - a.change));
      case "week": return data.meta.mostPlayed.map((r) => data.byId.get(r[0])).filter((g): g is Game => !!g && has(g));
      case "rated": return pick((g) => g.count >= 1000, (g) => g.wilson);
      case "db": return pick((g) => g.count >= 200, (g) => dbRating(g.pct, g.count));
      case "record": return pick((g) => !!records?.peaks[g.id], (g) => records!.peaks[g.id][0]);
      case "reviews": return pick((g) => g.count > 0, (g) => g.count);
      case "fresh": return pick((g) => released(g) && g.day > t - 90 && g.count >= 20, (g) => g.count * (0.4 + g.wilson));
      case "year": return pick((g) => released(g) && g.day > t - 365 && g.count >= 500, (g) => g.wilson * 10 + Math.log10(g.count));
      case "value": return pick((g) => g.price > 0 && g.count >= 2000 && g.pct >= 85, (g) => (g.wilson ** 4 * Math.log10(g.count)) / Math.sqrt(g.price / 100 + 4));
      case "cn": return pick((g) => g.cnCount >= 1000, (g) => g.cnPct + Math.log10(g.cnCount));
      default: return fromLive(ranks);
    }
  }, [board, data.games, ranks, tag, records]);

  const shown = rows.slice(0, n);
  const flip = useFlip(shown.map((g) => g.id).join());
  const lead = rows.slice(0, 8).map((g) => g.id);
  const chartIds = picked.length ? picked : lead;
  const chart = chartIds.map((id) => byId.get(id)).filter((r): r is Ranked => !!r && r.series.length > 1);
  const max = Math.max(1, ...rows.slice(0, 1).map((g) => byId.get(g.id)?.[board === "peak" ? "peak" : "now"] ?? 0));
  const togglePick = (id: number) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id].slice(-10)));
  const metricLabel = board === "db" ? "综合评分" : board === "record" ? "记录峰值" : board === "cn" ? "中文好评" : board === "rated" || board === "year" || board === "value" ? "好评率" : board === "reviews" || board === "fresh" ? "评测数" : board === "peak" ? "区间峰值" : board === "rising" ? "涨跌幅" : "当前在线";

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="page-title">排行榜</h1>
        <Seg value={board} options={BOARDS} onChange={(b) => { setQuery({ board: b }); setN(50); }} />
        <span className="hidden text-[12.5px] text-faint 2xl:inline">{HINT[board]}</span>
        <span className="ml-auto flex flex-wrap items-center gap-2">
          <span className="flex items-center gap-1.5 text-[12.5px] text-mute"><i className="live-dot" />{at ? `采样于 ${ago(at)}` : loading ? "读取中" : "热榜快照"} · 每分钟刷新</span>
          <select className="input !h-[30px] text-[13px]" aria-label="按类型筛选" value={tag} onChange={(e) => { setQuery({ tag: Number(e.target.value) || "" }); setN(50); }}>
            <option value={0}>全部类型</option>
            {GENRES.map((t) => data.meta.tags[t] && <option key={t} value={t}>{data.meta.tags[t]}</option>)}
          </select>
          <Seg value={view} onChange={setView} options={[["table", "列表"], ["cover", "封面"]]} />
        </span>
      </div>

      {live && (
        <div className="grid grid-cols-1 gap-2.5 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
          <Panel title={picked.length ? "自选游戏在线曲线" : "榜首 8 款在线曲线"} extra={<>
            {picked.length > 1 && <a className="btn btn-sm btn-on" href={`#/compare?ids=${picked.join(",")}`}>对比这 {picked.length} 款</a>}
            {picked.length > 0 && <button className="btn btn-sm" onClick={() => setPicked([])}>恢复默认</button>}
            <Seg value={hours} onChange={setHours} options={[[6, "6 时"], [24, "24 时"], [168, "7 天"], [720, "30 天"]]} />
          </>}>
            {loading ? <Skel h={290} /> : <TimeChart height={260} series={chart.map((r, i) => ({ name: r.g.name, color: PALETTE[i % PALETTE.length], data: r.series }))} />}
            {hours > 72 && source === "raw" && <div className="text-[12.5px] text-faint">执行 05 号 SQL 后可查看更长区间。</div>}
          </Panel>
          <Panel title="名次升降" extra="悬停高亮 · 点击进详情">
            {loading ? <Skel h={290} /> : <BumpChart height={290} onPick={(id) => go(`/game/${id}`)} series={chart.map((r) => ({ id: r.g.id, name: r.g.name, data: r.series }))} />}
          </Panel>
        </div>
      )}

      {view === "cover" ? (
        <div className="wides">
          {shown.map((g, i) => <Cover key={g.id} g={g} rank={i + 1} desc note={live ? `${num(byId.get(g.id)?.now ?? g.players)} 人在线` : undefined} />)}
        </div>
      ) : (
        <div className="panel overflow-clip">
          <div ref={sentinel} aria-hidden className="h-px" />
          <div className={cn("tbl-head max-md:hidden", stuck && "is-stuck", COLS)}>
            <span className="text-center">名次</span><span /><span>游戏</span><span className="max-md:hidden">评价</span>
            <span className="text-right max-xl:hidden">价格</span><span className="max-xl:hidden">{live ? "在线走势" : "近 12 个月评测"}</span>
            <span className="text-right">{metricLabel}</span><span className="max-xl:hidden" />
          </div>
          <div ref={flip} className="relative">
            {shown.map((g, i) => {
              const r = byId.get(g.id);
              const w = week.get(g.id);
              const players = r?.now ?? g.players;
              const delta = board === "week" ? (w && w[2] > 0 ? w[2] - w[1] : null) : board === "live" && before.has(g.id) && !tag ? before.get(g.id)! - nowRank.get(g.id)! : undefined;
              const trend = data.meta.trends[g.id];
              return (
                <a key={g.id} data-flip={g.id} href={`#/game/${g.id}`} className={cn("tbl-row relative bg-panel", COLS)}>
                  {live && board !== "rising" && <span className="pointer-events-none absolute bottom-0 left-0 h-[2px] bg-accent/60 transition-all duration-700" style={{ width: `${((board === "peak" ? r?.peak ?? 0 : players) / max) * 100}%` }} />}
                  <span className="text-center leading-tight">
                    <span className={cn("num block text-[18px]", i < 3 ? "font-extrabold" : "text-mute")} style={i < 3 ? { color: MEDAL[i] } : undefined}>{i + 1}</span>
                    {delta !== undefined && <span className="num block text-[12px]" style={{ color: delta == null ? "var(--accent)" : delta > 0 ? "var(--up)" : delta < 0 ? "var(--down)" : "var(--faint)" }}>{delta == null ? "新" : delta > 0 ? `▲${delta}` : delta < 0 ? `▼${-delta}` : "—"}</span>}
                  </span>
                  <Img g={g} className="aspect-[616/353] w-full rounded" />
                  <div className="min-w-0">
                    <div className="clamp3 text-[14.5px] font-semibold leading-snug [overflow-wrap:anywhere]" title={g.name}>{g.name}</div>
                    <div className="mt-0.5 flex h-[22px] gap-1 overflow-hidden">
                      {g.tags.slice(0, 4).map((t) => data.meta.tags[t] && <span key={t} className="tag max-md:hidden">{data.meta.tags[t]}</span>)}
                      <span className="md:hidden"><Price g={g} /></span>
                    </div>
                  </div>
                  <div className="overflow-hidden text-[13.5px] max-md:hidden"><Score g={g} /></div>
                  <div className="text-right max-xl:hidden"><Price g={g} /></div>
                  <div className="max-xl:hidden"><Spark data={live ? (r?.series.map((p) => p[1]) ?? []) : (trend ?? [])} width={158} height={32} /></div>
                  <div className="text-right">
                    {board === "db" ? <b className="num text-[17px] text-accent">{dbRating(g.pct, g.count).toFixed(1)}</b>
                      : board === "record" ? <b className="num text-[17px] text-[var(--gold)]">{num(records?.peaks[g.id]?.[0] ?? 0)}</b>
                      : board === "rated" || board === "year" || board === "value" ? <b className="num text-[17px]">{g.pct}%</b>
                      : board === "cn" ? <b className="num text-[17px]">{g.cnPct}%</b>
                      : board === "reviews" || board === "fresh" ? <b className="num text-[17px]">{num(g.count)}</b>
                      : board === "rising" ? <Delta v={r?.change ?? 0} />
                      : <b className="text-[17px]"><Live value={board === "peak" ? r?.peak ?? players : players} /></b>}
                    {(board === "live" || board === "week") && r && <div className="text-[12px] text-faint">峰值 {num(r.peak)}</div>}
                    {board === "rising" && <div className="text-[12px] text-faint">现 {num(players)}</div>}
                  </div>
                  <span className="flex justify-end gap-1 max-xl:hidden">
                    {live && <button className={cn("btn btn-sm", picked.includes(g.id) && "btn-on")} title="叠加到上方曲线" aria-label="叠加到曲线" aria-pressed={picked.includes(g.id)} onClick={(e) => { e.preventDefault(); togglePick(g.id); }}><LineChart size={14} /></button>}
                    <Actions g={g} />
                  </span>
                </a>
              );
            })}
          </div>
        </div>
      )}
      {!rows.length && <div className="panel p-6 text-center text-faint">{loading ? "读取中…" : "当前榜单暂无数据"}</div>}
      <More total={rows.length} shown={Math.min(n, rows.length)} onMore={() => setN((x) => x + 50)} />

      {live && (
        <Panel title="Steam 全站在线" extra={<b className="num text-[17px] text-up"><Live value={site.data?.now ?? data.meta.site.online} fmt={(v) => v.toLocaleString("zh-CN")} /></b>}>
          <TimeChart height={170} zero={false} legend series={[{ name: "在线用户", color: PALETTE[0], data: site.data?.online ?? [] }, { name: "游戏中", color: PALETTE[2], data: site.data?.ingame ?? [] }]} />
        </Panel>
      )}
    </>
  );
}
