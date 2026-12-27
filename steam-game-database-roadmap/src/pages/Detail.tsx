import { Check, ChevronLeft, ChevronRight, ExternalLink, Share2, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Columns, Donut, Heat, PALETTE, PeerScatter, TimeChart, type Pt } from "../components/charts";
import { Actions, Card, Countdown, Empty, Img, Kpi, Live, Panel, Price, Seg, Shot, Skel, toneName, toneOf, released, releaseText } from "../components/ui";
import { appHistory, live, steamApp, useAsync } from "../lib/cloud";
import RecordPanel from "../components/RecordPanel";
import { atRecordLow, dbRating, useRecords } from "../lib/extra";
import {
  DECK, F, LANG_NAMES, completeHist, deckOf, isAdult, loadAll, loadDevs, loadInfo, loadStaticDetail, tagFrequency, useData, yearOf, type Game, type Info,
} from "../lib/data";
import { usePoll } from "../lib/hooks";
import { STATUS, STATUS_ORDER, patchWatch, toggleWatch, visit, watchlist } from "../lib/user";
import { cn, dateOf, go, lowerBound, num, share, today, topBy, useRoute, yuan } from "../lib/util";

export default function Detail() {
  const id = Number(useRoute().parts[1]);
  const data = useData();
  const g = data.byId.get(id);
  useEffect(() => { if (!g && data.status === "ready") void loadAll(); }, [id, data.status]);
  if (g) return <Body key={g.id} g={g} />;
  // 分片加载失败时不要再无限骨架屏，直接进入兜底页（里面可以重新读取）
  if (data.status === "loading" || data.loadingAll || (!data.loadError && data.loadedShards < data.meta.shards.length)) return <><Skel h={360} /><Skel h={80} /><Skel h={400} /></>;
  return <NotIndexed id={id} />;
}

/** 目录里还没有的游戏（刚上架 / DLC / 被过滤）：实时向 Steam 要一份资料，至少能看、能收藏 */
function NotIndexed({ id }: { id: number }) {
  const [nonce, setNonce] = useState(0);
  const app = useAsync(`steam-${id}-${nonce}`, () => steamApp(id));
  const np = useAsync(`np-${id}`, () => live<{ players: number }>(id, "players"));
  const own = watchlist.use();
  const watched = own.some((w) => w.id === id);
  const a = app.data;
  const steam = `https://store.steampowered.com/app/${id}`;
  if (app.loading) return <><Skel h={300} /><Skel h={110} /></>;
  if (!a) {
    return (
      <Empty title="目录里没有这款游戏">
        AppID {id} 可能是刚上架、DLC、原声带或被过滤的内容；Steam 商店接口也没有返回资料。
        <div className="mt-3 flex flex-wrap justify-center gap-2">
          <a className="btn btn-main" href={steam} target="_blank" rel="noreferrer">在 Steam 查看<ExternalLink size={14} /></a>
          <button className="btn" onClick={() => setNonce((x) => x + 1)}>重新读取</button>
        </div>
        <p className="mb-0 mt-3 text-[12.5px] leading-relaxed text-faint">目录由采集脚本每天重建一次，新收录的游戏会自动补上完整详情。</p>
      </Empty>
    );
  }
  return (
    <>
      <div className="panel overflow-hidden">
        <div className="relative aspect-[460/215] max-h-[240px] w-full overflow-hidden bg-raise">
          {a.header ? <img src={a.header} alt="" className="h-full w-full object-cover" /> : null}
          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 p-3 text-white">
            <div className="text-[12.5px] text-white/75">未收录 · 资料实时来自 Steam 商店</div>
            <h1 className="m-0 text-[22px] font-extrabold leading-tight [text-shadow:0_1px_12px_rgb(0_0_0/.5)]">{a.name}</h1>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 p-3">
          {a.release ? <span className="tag">{a.release}</span> : null}
          {a.dev.length > 0 ? <span className="tag">开发 {a.dev.join(" / ")}</span> : null}
          {a.pub.length > 0 ? <span className="tag">发行 {a.pub.join(" / ")}</span> : null}
          {a.genres.slice(0, 3).map((t) => <span key={t} className="tag">{t}</span>)}
          {a.free ? <span className="tag">免费</span> : a.price ? <span className="tag">{a.price.discount ? <><s className="mr-1 text-faint">{a.price.original}</s>-{a.price.discount}% </> : null}{yuan(a.price.cents)}</span> : null}
          {np.data?.players != null ? <span className="tag">当前在线 {num(np.data.players)}</span> : null}
          <span className="ml-auto flex flex-wrap gap-1.5">
            <button className={cn("btn btn-sm", watched && "btn-on")} onClick={() => toggleWatch(id, a.price?.cents ?? 0)}>{watched ? "已在收藏夹" : "加入收藏"}</button>
            <a className="btn btn-sm" href={`#/compare?ids=${id}`}>加入对比</a>
            <a className="btn btn-sm" href={steam} target="_blank" rel="noreferrer">Steam<ExternalLink size={13} /></a>
          </span>
        </div>
      </div>
      {a.desc ? <Panel title="简介" extra={<span className="text-[12.5px] text-faint">Steam 商店原文</span>}><p className="m-0 whitespace-pre-line text-[14.5px] leading-relaxed text-mute">{a.desc}</p></Panel> : null}
      {a.shots.length > 0 ? (
        <Panel title="截图">
          <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
            {a.shots.map((src) => <a key={src} href={src} target="_blank" rel="noreferrer" className="overflow-hidden rounded-lg bg-raise"><img src={src} alt="" loading="lazy" className="aspect-video w-full object-cover transition-transform hover:scale-[1.03]" /></a>)}
          </div>
        </Panel>
      ) : null}
      <p className="m-0 text-[12.5px] leading-relaxed text-faint">
        采集脚本每天北京时间 03:17 重建一次目录（在线人数、评价分布、价格历史都在其中）。这款游戏还没进目录，所以先给出 Steam 上的资料；收录后这里会自动变成完整详情页。
      </p>
    </>
  );
}

/** 详情文本优先用全库分桶；缺失时走云端 pp_live 实时查询 */
async function getInfo(id: number): Promise<Info | null> {
  const local = await loadInfo(id);
  if (local) return local;
  // 分桶未覆盖时（部署时按时长只补齐一部分）退回仓库静态详情，再退到实时接口
  const stat = await loadStaticDetail(id);
  if (stat) return { desc: stat.desc, dev: stat.dev, pub: stat.pub, shots: stat.shots, langs: stat.langs, tags: [], hero: stat.hero };
  const s = await steamApp(id);
  return s ? { desc: s.long || s.desc, dev: s.dev, pub: s.pub, shots: s.shots, langs: [], tags: [], hero: s.header } : null;
}
type Extra = { hist: [number, number, number][]; news: [number, string, string][]; ach: number[] };
async function getExtra(id: number): Promise<Extra> {
  const [h, n, a, stat] = await Promise.all([
    live<{ hist: Extra["hist"] }>(id, "histogram"), live<{ news: Extra["news"] }>(id, "news"), live<{ ach: number[] }>(id, "achievements"), loadStaticDetail(id),
  ]);
  return { hist: h?.hist?.length ? h.hist : (stat?.hist ?? []), news: n?.news?.length ? n.news : (stat?.news ?? []), ach: a?.ach?.length ? a.ach : (stat?.ach ?? []) };
}

function Theatre({ shots, name }: { shots: string[]; name: string }) {
  const [i, setI] = useState(0);
  const [auto, setAuto] = useState(true);
  const [zoom, setZoom] = useState(false);
  const move = (d: number) => { setAuto(false); setI((x) => (x + d + shots.length) % shots.length); };
  useEffect(() => {
    if (!auto || zoom || shots.length < 2) return;
    const t = setInterval(() => setI((x) => (x + 1) % shots.length), 4500);
    return () => clearInterval(t);
  }, [auto, zoom, shots.length]);
  useEffect(() => {
    if (!zoom) return;
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") setZoom(false); if (e.key === "ArrowLeft") move(-1); if (e.key === "ArrowRight") move(1); };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [zoom]);
  const arrow = "absolute top-1/2 grid h-14 w-10 -translate-y-1/2 place-items-center rounded-lg border-0 bg-black/60 text-white opacity-0 transition group-hover:opacity-100 max-sm:opacity-100";
  return (
    <div className="min-w-0">
      <div className="group relative aspect-video overflow-hidden rounded-lg bg-black">
        <Shot key={shots[i]} src={shots[i]} small={false} alt={`${name} 截图 ${i + 1}`} className="fade h-full w-full cursor-zoom-in object-contain" onClick={() => setZoom(true)} />
        <button className={cn(arrow, "left-2")} aria-label="上一张" onClick={() => move(-1)}><ChevronLeft /></button>
        <button className={cn(arrow, "right-2")} aria-label="下一张" onClick={() => move(1)}><ChevronRight /></button>
        <span className="num absolute bottom-2 right-2 rounded bg-black/70 px-2 text-[13px] text-white">{i + 1} / {shots.length}</span>
      </div>
      <div className="no-bar mt-1.5 grid grid-flow-col gap-1.5 overflow-x-auto" style={{ gridAutoColumns: "minmax(104px, 1fr)" }}>
        {shots.map((s, n) => (
          <button key={s} onClick={() => { setI(n); setAuto(false); }} className="aspect-video overflow-hidden rounded-md border-2 bg-raise p-0" style={{ borderColor: n === i ? "var(--accent)" : "transparent", opacity: n === i ? 1 : 0.6 }}>
            <Shot src={s} alt="" className="h-full w-full object-cover" />
          </button>
        ))}
      </div>
      {zoom && (
        <div className="fixed inset-0 z-[90] grid place-items-center bg-black/95 p-3" onClick={() => setZoom(false)}>
          <Shot src={shots[i]} small={false} alt={`${name} 截图`} className="max-h-full max-w-full" onClick={(e) => { e.stopPropagation(); move(1); }} />
          <button className="btn absolute right-3 top-3" aria-label="关闭"><X size={16} /></button>
        </div>
      )}
    </div>
  );
}

function useRanks(g: Game) {
  const data = useData();
  return useMemo(() => {
    let moreReviews = 0, peers = 0, below = 0, morePlayers = 0;
    const lo = g.count * 0.5, hi = g.count * 2;
    for (const x of data.games) {
      if (x.count > g.count) moreReviews++;
      if (x.players > g.players) morePlayers++;
      if (x.count >= lo && x.count <= hi && x.id !== g.id) { peers++; if (x.pct < g.pct) below++; }
    }
    return { reviews: moreReviews + 1, players: g.players > 0 ? morePlayers + 1 : 0, beat: peers > 20 ? Math.round((below / peers) * 100) : null, peers };
  }, [g.id, data.games]);
}

function useSimilar(g: Game, tags: number[]) {
  const data = useData();
  return useMemo(() => {
    const mine = tags.length ? tags : g.tags;
    const df = tagFrequency();
    const w = new Map(mine.map((t, i) => [t, Math.log((data.games.length || 1) / (df.get(t) ?? 1)) * (1 - i / 28)]));
    const key = g.name.slice(0, 4);
    const out: { x: Game; s: number; common: number[] }[] = [];
    for (const x of data.games) {
      if (x.id === g.id || x.count < 50 || x.pct < 60) continue;
      let s = 0, n = 0;
      for (const t of x.tags) { const v = w.get(t); if (v !== undefined) { s += v; n++; } }
      if (n < 2) continue;
      out.push({ x, s: s * (0.5 + x.wilson) * (1 + Math.log10(x.count) / 8) * (x.name.startsWith(key) ? 1.15 : 1), common: x.tags.filter((t) => w.has(t)) });
    }
    // 只要前 60 条：定长有序表挑分，省掉对全部命中项排序
    return topBy(out, (a, b) => b.s - a.s, 60);
  }, [g.id, tags.join(), data.games]);
}

function Verdicts({ g, extra, ranks, history }: { g: Game; extra?: Extra; ranks: ReturnType<typeof useRanks>; history?: { price: [number, number, number][] } }) {
  const list: { good: boolean | null; text: string }[] = [];
  if (ranks.beat != null && g.pct >= 0) list.push({ good: ranks.beat >= 60 ? true : ranks.beat <= 30 ? false : null, text: `好评率超过 ${ranks.beat}% 的同量级游戏（对比 ${num(ranks.peers)} 款评测数相近的作品）` });
  const h = completeHist(extra?.hist);
  const recent = h.slice(-3).reduce((a, r) => [a[0] + r[1], a[1] + r[2]], [0, 0]);
  if (recent[0] + recent[1] >= 30 && g.pct >= 0) {
    const p = Math.round((recent[0] / (recent[0] + recent[1])) * 100);
    list.push({ good: p >= g.pct + 3 ? true : p <= g.pct - 5 ? false : null, text: `近三个统计周期好评 ${p}%，总体 ${g.pct}%${p >= g.pct + 3 ? "，口碑在回升" : p <= g.pct - 5 ? "，近期口碑下滑" : "，口碑稳定"}` });
  }
  if (g.discount > 0) {
    const low = history?.price.length ? Math.min(...history.price.map((p) => p[1])) : null;
    list.push({ good: g.discount >= 50 ? true : null, text: `正在 ${g.discount}% 折扣，省 ${yuan(g.original - g.price)}${low != null && g.price <= low ? "，为本站记录到的最低价" : ""}` });
  } else if (g.price > 0) list.push({ good: null, text: "当前原价；不急的话可以收藏并设置目标价等打折" });
  if (g.cnCount >= 50 && g.cnPct >= 0 && Math.abs(g.cnPct - g.pct) >= 8) list.push({ good: g.cnPct > g.pct, text: `中文玩家好评 ${g.cnPct}%，${g.cnPct > g.pct ? "高于" : "低于"}全球的 ${g.pct}%` });
  list.push(g.flags & F.cnAudio ? { good: true, text: "支持中文配音与界面" } : g.flags & F.cnUI ? { good: true, text: "支持简体中文界面 / 字幕" } : { good: false, text: "不支持简体中文" });
  if (deckOf(g) === 3) list.push({ good: true, text: "Steam Deck 已验证" });
  if (deckOf(g) === 1) list.push({ good: false, text: "Steam Deck 不支持" });
  return (
    <ul className="m-0 list-none space-y-2 p-0">
      {list.map((v) => (
        <li key={v.text} className="flex gap-2 text-[13.5px] leading-snug">
          <i className="mt-[5px] h-2 w-2 shrink-0 rounded-full" style={{ background: v.good == null ? "var(--faint)" : v.good ? "var(--up)" : "var(--down)" }} />{v.text}
        </li>
      ))}
    </ul>
  );
}

const REGIONS: [string, string, string][] = [["cn", "国区", "CNY"], ["us", "美区", "USD"], ["jp", "日区", "JPY"], ["kr", "韩区", "KRW"], ["hk", "港区", "HKD"], ["ru", "俄区", "RUB"], ["in", "印度", "INR"], ["br", "巴西", "BRL"], ["gb", "英国", "GBP"], ["de", "德国", "EUR"]];
function Regions({ id }: { id: number }) {
  const r = useAsync(`regions-${id}`, async () => {
    const [prices, fx] = await Promise.all([
      Promise.all(REGIONS.map(([k]) => live<{ cents?: number; text: string; discount: number }>(id, `price_${k}`))),
      fetch("https://open.er-api.com/v6/latest/CNY", { signal: AbortSignal.timeout(6000) }).then((x) => x.json()).catch(() => null),
    ]);
    return prices.map((p, i) => (p ? { ...p, cny: p.cents != null && fx?.rates?.[REGIONS[i][2]] ? p.cents / 100 / fx.rates[REGIONS[i][2]] : undefined } : p));
  });
  if (r.loading) return <Skel h={70} />;
  const empty = !r.data || r.data.every((x) => !x);
  return (
    <>
      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-5">
        {REGIONS.map(([k, name], i) => {
          const p = r.data?.[i];
          return <div key={k} className="rounded-lg bg-raise px-2.5 py-1.5"><div className="text-[12.5px] text-faint">{name}{p?.discount ? <span className="num ml-1 text-up">-{p.discount}%</span> : null}</div><div className="num truncate text-[16px] font-bold">{p?.text ?? "—"}{p?.cny != null ? <span className="ml-1 text-[11px] font-normal text-faint">≈¥{p.cny >= 100 ? Math.round(p.cny) : p.cny.toFixed(2)}</span> : null}</div></div>;
        })}
      </div>
      {empty && <p className="m-0 mt-1.5 text-[12px] leading-relaxed text-faint">各区实时价来自云端查询（Supabase + Steam 接口），当前连不上时显示「—」；国区价格仍取自本地目录。</p>}
    </>
  );
}

const SECTIONS = [["overview", "总览"], ["similar", "相似游戏"], ["players", "在线人数"], ["records", "历史记录"], ["reviews", "评测分析"], ["price", "价格"], ["ach", "成就"], ["support", "语言支持"], ["news", "更新动态"]] as const;

function useDailyDetail(id: number) {
  const hist = useAsync(`hist-${id}`, () => appHistory(id));
  // 打开详情时每 2 分钟刷新一次在线人数
  const now = usePoll(() => live<{ players: number; ts: number }>(id, "players"), 120_000, [id]);
  return { hist, now: now.data };
}

/** 在同主类型游戏里的百分位：单次遍历收集指标 + 二分求百分位，比原来十几次 filter/sort 快一个量级 */
function usePeers(g: Game, tagIds: number[]) {
  const data = useData();
  return useMemo(() => {
    const df = tagFrequency();
    // 取该游戏标签里既靠前又不过于宽泛的一个作为“同类”
    const main = tagIds.slice(0, 5).find((t) => (df.get(t) ?? 0) > 200 && ![492, 113, 597, 493].includes(t)) ?? tagIds[0];
    // 实测 20 万条过滤一遍（~2ms）比建倒排索引（~50ms）更划算，这里保持直接扫描
    const bucket = main != null ? data.games.filter((x) => x.tags.includes(main)) : [];
    const pcts: number[] = [], counts: number[] = [], players: number[] = [], prices: number[] = [], days: number[] = [], paid: number[] = [], cand: Game[] = [];
    for (const x of bucket) {
      if (x.count < 50) continue;
      pcts.push(x.pct); counts.push(x.count); players.push(Math.max(0, x.players)); days.push(x.day);
      prices.push(x.original || x.price);
      if (x.price > 0) paid.push(x.original || x.price);
      if (x.price >= 0 && x.pct >= 0) cand.push(x);
    }
    // 每个指标只排序一次，百分位用二分、中位数直接取下标
    for (const a of [pcts, counts, players, prices, days, paid]) a.sort((p, q) => p - q);
    const mid = (a: number[]) => a[a.length >> 1] ?? 0;
    const beat = (a: number[], v: number) => (a.length ? Math.round((lowerBound(a, v) / a.length) * 100) : 0);
    const medPlayers = mid(players);
    const bars: { label: string; value: number; mine: string; mid: string }[] = [
      { label: "好评率", value: beat(pcts, g.pct), mine: g.pct >= 0 ? `${g.pct}%` : "—", mid: `${mid(pcts)}%` },
      { label: "评测数量", value: beat(counts, g.count), mine: num(g.count), mid: num(mid(counts)) },
      { label: "当前在线", value: beat(players, g.players), mine: g.players > 0 ? num(g.players) : "—", mid: medPlayers > 0 ? num(medPlayers) : "—" },
      { label: "原价", value: beat(prices, g.original || g.price), mine: yuan(g.original || g.price), mid: yuan(mid(paid)) },
      { label: "发售更新", value: beat(days, g.day), mine: g.day ? `${yearOf(g)} 年` : "—", mid: `${1970 + Math.floor(mid(days) / 365.25)} 年` },
    ];
    const top = topBy(cand, (a, b) => b.count - a.count, 140);
    if (!top.some((x) => x.id === g.id) && g.price >= 0 && g.pct >= 0) top.push(g);
    return { main, n: pcts.length, bars, scatter: top.map((x) => ({ id: x.id, name: x.name, price: x.price, pct: x.pct, count: x.count })) };
  }, [g.id, tagIds.join(), data.games]);
}

const Fact = ({ k, children }: { k: string; children: React.ReactNode }) => (
  <div className="grid grid-cols-[64px_minmax(0,1fr)] gap-2 py-[3px] text-[13px]"><span className="text-faint">{k}</span><span className="min-w-0 [overflow-wrap:anywhere]">{children}</span></div>
);

function Body({ g }: { g: Game }) {
  const records = useRecords();
  const data = useData();
  const info = useAsync(`info-${g.id}`, () => getInfo(g.id));
  const extra = useAsync(`extra-${g.id}`, () => getExtra(g.id));
  const { hist, now } = useDailyDetail(g.id);
  const devs = useAsync<Record<string, number[]>>("devs", loadDevs);
  const watch = watchlist.use().find((w) => w.id === g.id);
  const ranks = useRanks(g);
  const d = info.data;
  const tagIds = d?.tags.length ? d.tags : g.tags;
  const similar = useSimilar(g, tagIds);
  const peers = usePeers(g, tagIds);
  const [hours, setHours] = useState(24);
  const [span, setSpan] = useState<12 | 36 | 999>(36);
  const [sim, setSim] = useState<"all" | "sale" | "free" | "new" | "cn">("all");
  const [simN, setSimN] = useState(10);
  const [copied, setCopied] = useState(false);
  const [active, setActive] = useState("overview");
  useEffect(() => { visit(g.id); }, []);
  useEffect(() => {
    const io = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && e.target?.id && setActive(e.target.id)), { rootMargin: "-20% 0px -70% 0px" });
    SECTIONS.forEach(([s]) => { const el = document.getElementById(s); if (el) io.observe(el); });
    return () => io.disconnect();
  }, []);

  const h = hist.data;
  const players = now?.players ?? (g.players >= 0 ? g.players : null);
  const since = Date.now() / 1000 - hours * 3600;
  const curve: Pt[] = hours > 240
    ? (h?.daily ?? []).filter((r) => r[0] >= since).map((r) => [r[0], r[2]] as Pt)
    : (h?.players ?? []).filter((p) => p[0] >= since);
  if (players != null && curve.length) curve.push([Math.floor(Date.now() / 1000), players]);
  const enough = curve.length > 3 && curve[curve.length - 1][0] - curve[0][0] > 3600;
  const concurrent = data.meta.concurrent.find((r) => r[0] === g.id);
  const day = (h?.players ?? []).filter((p) => p[0] > Date.now() / 1000 - 86400).map((p) => p[1]);
  const peak24 = concurrent || day.length ? Math.max(players ?? 0, concurrent?.[2] ?? 0, ...day) : 0;
  const stats = curve.length ? { max: Math.max(...curve.map((p) => p[1])), min: Math.min(...curve.map((p) => p[1])), avg: Math.round(curve.reduce((a, p) => a + p[1], 0) / curve.length) } : null;

  const rollAll = completeHist(extra.data?.hist);
  const monthly = rollAll.length > 1 && rollAll[1][0] - rollAll[0][0] > 20 * 86400;
  const roll = rollAll.slice(-(monthly ? span : Math.round(span * 4.3)));
  const label = (t: number) => { const x = new Date(t * 1000); return monthly ? `${x.getFullYear() % 100}/${x.getMonth() + 1}` : `${x.getMonth() + 1}/${x.getDate()}`; };
  const rate = (rows: [number, number, number][]) => { const [u, dn] = rows.reduce((a, r) => [a[0] + r[1], a[1] + r[2]], [0, 0]); return { n: u + dn, pct: u + dn ? Math.round((u / (u + dn)) * 1000) / 10 : null }; };
  const all = rate(extra.data?.hist ?? []);
  const recent = rate(rollAll.slice(monthly ? -1 : -4));
  const best = rollAll.length ? rollAll.reduce((a, r) => (r[1] + r[2] > a[1] + a[2] ? r : a)) : null;
  const totals = (extra.data?.hist ?? []).reduce((a, r) => [a[0] + r[1], a[1] + r[2]], [0, 0]);
  const rateLine = useMemo(() => {
    let u = 0, dn = 0;
    const cum: Pt[] = [], each: Pt[] = [];
    for (const r of extra.data?.hist ?? []) {
      u += r[1]; dn += r[2];
      cum.push([r[0], Math.round((u / (u + dn || 1)) * 1000) / 10]);
      if (r[1] + r[2] >= 10) each.push([r[0], Math.round((r[1] / (r[1] + r[2])) * 1000) / 10]);
    }
    return { cum, each };
  }, [extra.data]);

  const ach = extra.data?.ach ?? [];
  const sorted = [...ach].sort((a, b) => b - a);
  const funnel = [0.01, 0.1, 0.25, 0.5, 0.75, 1].map((q) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] ?? 0);
  const achBins = Array.from({ length: 10 }, (_, i) => ({ label: `${i * 10}%`, value: ach.filter((a) => Math.min(9, Math.floor(a / 10)) === i).length, hint: `解锁率 ${i * 10}-${i * 10 + 10}%` }));
  const developer = d?.dev[0];
  const sameDev = developer ? [...new Set(devs.data?.[developer] ?? [])].filter((x) => x !== g.id).map((x) => data.byId.get(x)).filter((x): x is Game => !!x).sort((a, b) => b.count - a.count).slice(0, 10) : [];
  const simList = similar.filter((s) => (sim === "sale" ? s.x.discount > 0 : sim === "free" ? s.x.price === 0 : sim === "cn" ? !!(s.x.flags & F.cnUI) : sim === "new" ? released(s.x) && s.x.day > today() - 730 : true)).slice(0, simN);
  const age = released(g) ? today() - g.day : 0;
  const tagName = (t: number) => data.meta.tags[t];
  const platforms = [g.flags & F.win && "Windows", g.flags & F.mac && "macOS", g.flags & F.linux && "Linux", g.flags & F.pad && "手柄", g.flags & F.vr && "VR"].filter(Boolean).join(" · ");

  return (
    <>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h1 className="m-0 text-[24px] font-extrabold leading-tight sm:text-[28px]">{g.name}</h1>
        <span className="text-[13px] text-mute">{releaseText(g)}{age > 0 ? ` · ${age > 365 ? `${(age / 365).toFixed(1)} 年前` : `${age} 天前`}` : ""} · AppID {g.id}</span>
        {isAdult(g) && <span className="rounded bg-[#c0392b] px-1.5 py-0.5 text-[11.5px] font-bold text-white" title="Steam 内容分级包含成人内容">18+</span>}
        <span className="ml-auto flex flex-wrap gap-1">
          <Actions g={g} text />
          <button className="btn btn-sm" onClick={async () => { await share({ title: g.name }); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>{copied ? <Check size={14} /> : <Share2 size={14} />}{copied ? "已复制" : "分享"}</button>
        </span>
      </div>

      <div id="overview" className="grid scroll-mt-28 grid-cols-1 items-start gap-2.5 lg:grid-cols-[minmax(0,1.6fr)_minmax(320px,1fr)]">
        <div className="panel min-w-0 p-1.5">
          {info.loading ? <Skel h={460} /> : d?.shots.length ? <Theatre shots={d.shots} name={g.name} /> : <Img g={g} kind="hero" className="aspect-video w-full rounded-md" />}
          <div className="flex flex-wrap gap-1 px-1 pb-0.5 pt-2">{tagIds.slice(0, 16).map((t) => tagName(t) && <a key={t} href={`#/library?tags=${t}`} className="tag">{tagName(t)}</a>)}</div>
        </div>
        <aside className="panel flex flex-col overflow-hidden">
          <Img g={g} eager className="aspect-[616/353] w-full" />
          <div className="flex flex-1 flex-col gap-2 p-2.5">
            <p className="m-0 text-[13.5px] leading-relaxed text-mute">{info.loading ? "正在读取简介…" : d?.desc || "这款游戏没有提供简介。"}</p>
            <div>
              <Fact k="开发">{d?.dev.length ? d.dev.join("、") : "—"}</Fact>
              <Fact k="发行">{d?.pub.length ? d.pub.join("、") : "—"}</Fact>
              <Fact k="平台">{platforms || "—"}</Fact>
              <Fact k="中文">{g.flags & F.cnAudio ? "界面 / 字幕 + 配音" : g.flags & F.cnUI ? "界面 / 字幕" : "不支持"}</Fact>
              <Fact k="Deck">{DECK[deckOf(g)]}</Fact>
            </div>
            <div className="mt-auto space-y-1.5 rounded-md bg-raise p-2">
              <div className="flex items-center justify-between gap-2"><span className="flex items-center gap-2"><Price g={g} big />{atRecordLow(g, records) && <span className="badge-low">史低</span>}</span>{g.discountEnd > 0 && <Countdown end={g.discountEnd} />}</div>
              <a className="btn btn-main w-full" href={`https://store.steampowered.com/app/${g.id}`} target="_blank" rel="noreferrer">在 Steam 商店打开<ExternalLink size={14} /></a>
            </div>
            {watch && (
              <div className="space-y-1.5">
                <div className="flex flex-wrap gap-1">{STATUS_ORDER.map((s) => <button key={s} className={cn("tag border-0", (watch.status ?? "wish") === s && "tag-on")} onClick={() => patchWatch(g.id, { status: s })}>{STATUS[s]}</button>)}</div>
                <label className="flex items-center gap-2 text-[13px] text-mute">目标价 ¥<input className="input !h-7 w-24" inputMode="decimal" defaultValue={watch.target != null ? watch.target / 100 : ""} onBlur={(e) => { const v = Number(e.target.value); patchWatch(g.id, { target: e.target.value && v >= 0 ? Math.round(v * 100) : undefined }); }} /></label>
                <textarea className="input !h-14 w-full py-1 text-[13px]" placeholder="笔记…" maxLength={500} defaultValue={watch.note} onBlur={(e) => patchWatch(g.id, { note: e.target.value.trim() || undefined })} />
              </div>
            )}
          </div>
        </aside>
      </div>

      <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
        <Kpi label="此刻在线" value={players == null ? "—" : <Live value={players} fmt={(v) => v.toLocaleString("zh-CN")} />} color="var(--up)" sub={ranks.players ? `全站第 ${num(ranks.players)} 名` : "—"} />
        <Kpi label="24 小时峰值" value={peak24 ? num(peak24) : "—"} sub={peak24 && players != null ? `当前为峰值 ${Math.round((players / peak24) * 100)}%` : "采样积累中"} />
        <Kpi label={toneName(g.pct, g.count)} value={g.pct >= 0 && g.count ? `${g.pct}%` : "—"} color={toneOf(g.pct)} sub={ranks.beat != null ? `超过 ${ranks.beat}% 同量级` : "好评率"} />
        <Kpi label="中文区好评" value={g.cnPct >= 0 && g.cnCount ? `${g.cnPct}%` : "—"} color={toneOf(g.cnCount ? g.cnPct : -1)} sub={g.cnCount ? `${num(g.cnCount)} 条中文评测` : "暂无"} />
        <Kpi label="评测总数" value={num(g.count)} sub={g.count ? `全库第 ${num(ranks.reviews)} 名` : "—"} />
        <Kpi label="近期好评" value={recent.pct != null ? `${recent.pct}%` : "—"} color={toneOf(recent.pct ?? -1)} sub={recent.n ? `近 1 个月 ${num(recent.n)} 条` : "暂无"} />
        <Kpi label="估算销量" value={g.count > 50 && g.price > 0 ? `${num(g.count * 30)}+` : "—"} sub={g.count > 50 && g.price > 0 ? `区间 ${num(g.count * 20)}–${num(g.count * 50)}` : "免费或样本太少"} />
        <Kpi label="综合评分" value={g.count ? dbRating(g.pct, g.count).toFixed(1) : "—"} color="var(--accent)" sub="SteamDB 公开算法" />
        <Kpi label="记录峰值在线" value={records?.peaks[g.id] ? num(records.peaks[g.id][0]) : "—"} color="var(--gold)" sub={records?.peaks[g.id] ? `观测于 ${dateOf(records.peaks[g.id][1])}` : "暂无记录"} />
        <Kpi label="日均新增评测" value={age > 0 && g.count ? (g.count / age >= 10 ? num(Math.round(g.count / age)) : (g.count / age).toFixed(1)) : "—"} sub="发售至今平均" />
      </div>

      <nav className="no-bar sticky top-[calc(var(--hdr)+3px)] z-30 -mx-3 flex gap-1 overflow-x-auto border-b border-line bg-bg/95 px-3 py-1 backdrop-blur">
        {SECTIONS.map(([s, t]) => <button key={s} className={cn("btn btn-sm shrink-0", active === s ? "btn-main" : "!border-transparent !bg-transparent")} onClick={() => document.getElementById(s)?.scrollIntoView({ behavior: "smooth" })}>{t}</button>)}
      </nav>

      <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2 xl:grid-cols-[minmax(0,1.05fr)_minmax(0,1.25fr)_minmax(0,0.8fr)]">
        <Panel title={`在「${tagName(peers.main) ?? "同类"}」里的位置`} extra={`对比 ${num(peers.n)} 款`}>
          <div className="flex flex-1 flex-col justify-around gap-1.5">
            {peers.bars.map((b) => (
              <div key={b.label} className="text-[13px]">
                <div className="flex justify-between gap-2"><span><b>{b.label}</b> <span className="num">{b.mine}</span></span><span className="text-faint">同类中位 {b.mid} · 超过 <b className="num text-fg">{b.value}%</b></span></div>
                <div className="relative mt-0.5 h-2 overflow-hidden rounded-full bg-raise"><span className="block h-full rounded-full transition-all duration-700" style={{ width: `${b.value}%`, background: b.value >= 75 ? "var(--up)" : b.value >= 40 ? "var(--accent)" : "var(--warn)" }} /><i className="absolute inset-y-0 left-1/2 w-px bg-fg/40" /></div>
              </div>
            ))}
          </div>
        </Panel>
        <Panel title="价格 × 口碑定位" extra="黄点为本作 · 圆面积 = 评测数">
          <PeerScatter data={peers.scatter} current={g.id} height={270} onPick={(id) => go(`/game/${id}`)} />
          <p className="m-0 mt-1 text-[11.5px] leading-relaxed text-faint">横向越靠左越便宜（平方根刻度，最左为免费），纵向越高口碑越好。悬停任意圆点可看到它与本作的口碑、价格差距，点击直接切到那款游戏。</p>
        </Panel>
        <Panel title="数据结论" extra="按数据自动生成" className="lg:col-span-2 xl:col-span-1">
          <Verdicts g={g} extra={extra.data} ranks={ranks} history={h} />
          {totals[0] + totals[1] > 0 && <div className="mt-auto pt-2"><Donut size={104} data={[{ label: "好评", value: totals[0], color: "var(--up)" }, { label: "差评", value: totals[1], color: "var(--down)" }]} center={<b className="num text-lg">{Math.round((totals[0] / (totals[0] + totals[1])) * 100)}%</b>} /></div>}
        </Panel>
      </div>

      <div id="similar" className="scroll-mt-28 space-y-2">
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <h2 className="m-0 text-[17px] font-bold">相似游戏</h2>
          <Seg value={sim} onChange={setSim} options={[["all", "综合"], ["sale", "打折中"], ["new", "近两年"], ["cn", "有中文"], ["free", "免费"]]} />
          <span className="text-[12.5px] text-faint">按稀有标签重合度与口碑排序 · 悬停看实机画面</span>
          {similar.length > 10 && <button className="btn btn-sm ml-auto" onClick={() => setSimN((v) => (v === 10 ? 30 : 10))}>{simN === 10 ? "看更多" : "收起"}</button>}
        </div>
        <div className="wides">
          {simList.map(({ x, common }) => <Card key={x.id} g={x} desc note={<>同：{common.slice(0, 3).map(tagName).filter(Boolean).join(" · ")}</>} />)}
        </div>
        {!simList.length && <Empty title="这个筛选下没有相近的游戏" />}
      </div>

      <Panel id="players" title={<span className="flex items-center gap-2"><i className="live-dot" />在线人数</span>} extra={<Seg value={hours} onChange={setHours} options={[[24, "24 时"], [168, "7 天"], [720, "30 天"], [8760, "1 年"]]} />}>
        {stats && enough && <div className="mb-1 flex flex-wrap gap-x-5 text-[13px] text-mute"><span>最高 <b className="num text-fg">{num(stats.max)}</b></span><span>平均 <b className="num text-fg">{num(stats.avg)}</b></span><span>最低 <b className="num text-fg">{num(stats.min)}</b></span></div>}
        {hist.loading ? <Skel h={240} /> : enough ? <TimeChart area height={240} series={[{ name: "在线", color: PALETTE[0], data: curve }]} /> : (
          <div className="rounded-md bg-raise p-3 text-[13px] text-mute">这款游戏在所选区间的采样还不够画曲线。{players != null && <>此刻 <b className="num text-fg">{num(players)}</b> 人在线。</>}打开过的游戏会被加入云端追踪，之后定时记录。</div>
        )}
        {((h?.weekhour.length ?? 0) >= 24 || (h?.daily.length ?? 0) > 1) && (
          <div className="mt-2 grid grid-cols-1 gap-3 lg:grid-cols-2">
            {(h?.weekhour.length ?? 0) >= 24 && (
              <div><h3 className="m-0 mb-1 text-[13.5px]">一周活跃时段（北京时间）</h3>
                <Heat cols={24} rowLabels={["一", "二", "三", "四", "五", "六", "日"]} colLabel={(c) => (c % 3 === 0 ? `${c}` : "")} cells={h!.weekhour.map((x) => ({ r: x.dow - 1, c: x.hour, v: x.players, title: `周${"一二三四五六日"[x.dow - 1]} ${x.hour}:00 平均 ${num(x.players)}` }))} />
              </div>
            )}
            {(h?.daily.length ?? 0) > 1 && <div><h3 className="m-0 mb-1 text-[13.5px]">每日峰值与均值</h3><TimeChart height={170} series={[{ name: "峰值", color: PALETTE[1], data: h!.daily.map((r) => [r[0], r[2]] as Pt) }, { name: "均值", color: PALETTE[0], data: h!.daily.map((r) => [r[0], r[1]] as Pt) }]} /></div>}
          </div>
        )}
      </Panel>

      <RecordPanel g={g} />

      <Panel id="reviews" title="评测分析" extra={<>{best && <span>评测最多：{label(best[0])}（{num(best[1] + best[2])} 条）</span>}<Seg value={span} onChange={setSpan} options={[[12, "1 年"], [36, "3 年"], [999, "全部"]]} /></>}>
        {extra.loading ? <Skel h={220} /> : !extra.data?.hist.length ? <div className="text-mute">暂时没有评测时间分布。</div> : (
          <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
            <div><h3 className="m-0 mb-1 text-[13.5px]">{monthly ? "每月" : "每周"}新增评测（绿好评 / 红差评）</h3>
              <Columns height={200} color="var(--up)" data={roll.map((r) => ({ key: String(r[0]), label: label(r[0]), value: r[1], value2: r[2], hint: `好评 ${Math.round((r[1] / (r[1] + r[2] || 1)) * 100)}%` }))} />
            </div>
            <div><h3 className="m-0 mb-1 text-[13.5px]">好评率走势（累计 {all.pct}%）</h3>
              <TimeChart height={205} zero={false} fmt={(v) => `${v.toFixed(0)}%`} series={[{ name: "累计", color: PALETTE[0], data: rateLine.cum }, { name: "当期", color: PALETTE[1], data: rateLine.each }]} />
            </div>
          </div>
        )}
      </Panel>

      <Panel id="price" title="价格" extra={g.discount > 0 ? <span className="text-up">打折中</span> : ""}>
        {(h?.price.length ?? 0) > 1 && <div className="mb-2"><TimeChart height={180} step area fmt={(v) => `¥${v.toFixed(0)}`} series={[{ name: "国区价格", color: PALETTE[2], data: [...h!.price.map((p) => [p[0], p[1] / 100] as Pt), [Math.floor(Date.now() / 1000), g.price / 100]] }]} /></div>}
        {g.price === 0 ? <div className="text-mute">这是一款免费游戏。</div> : <><h3 className="m-0 mb-1.5 text-[13.5px]">各区现价（当地货币）</h3><Regions id={g.id} /></>}
        {(h?.price.length ?? 0) <= 1 && g.price > 0 && <div className="mt-1.5 text-[12.5px] text-faint">价格曲线从开始追踪起记录，出现调价后显示。</div>}
      </Panel>

      <div id="ach" className={cn("grid scroll-mt-28 grid-cols-1 gap-2.5", ach.length >= 6 && "xl:grid-cols-2")}>
        <Panel title="成就解锁" extra={ach.length ? `共 ${ach.length} 项` : ""}>
          {extra.loading ? <Skel h={180} /> : !ach.length ? <div className="text-mute">这款游戏没有公开的成就数据。</div> : (
            <>
              <Columns height={130} data={achBins} fmt={(v) => `${v} 项`} />
              <div className="mt-2 grid grid-cols-4 gap-1.5 text-center">
                {([["最易", sorted[0]], ["中位", sorted[sorted.length >> 1]], ["最难", sorted.at(-1)!], ["稀有 <10%", sorted.filter((a) => a < 10).length]] as const).map(([k, v], i) => <div key={k} className="rounded-md bg-raise py-1"><div className="text-[12.5px] text-faint">{k}</div><b className="num">{i === 3 ? `${v} 项` : `${v.toFixed(1)}%`}</b></div>)}
              </div>
            </>
          )}
        </Panel>
        {ach.length >= 6 && <Panel title="玩家进度曲线" extra="按成就解锁率推算">
          {(
            <div className="flex flex-1 flex-col justify-around gap-1">
              {["最常见的成就", "前 10% 难度线", "前 25% 难度线", "一半成就的门槛", "后 25% 硬核成就", "最稀有成就"].map((k, i) => (
                <div key={k} className="grid grid-cols-[110px_minmax(0,1fr)_48px] items-center gap-2 text-[13px]"><span className="text-mute">{k}</span><span className="h-3 overflow-hidden rounded bg-raise"><span className="block h-full rounded bg-accent" style={{ width: `${funnel[i]}%` }} /></span><b className="num text-right">{funnel[i].toFixed(1)}%</b></div>
              ))}
            </div>
          )}
        </Panel>}
      </div>

      <div className="grid grid-cols-1 gap-2.5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Panel id="support" title="语言支持" extra={d ? `${d.langs.length} 种语言` : ""}>
          {d?.langs.length ? (
            <div className="max-h-[300px] overflow-auto">
              <table className="w-full border-collapse text-[13px]">
                <thead><tr className="text-faint"><th className="text-left font-normal">语言</th><th className="w-14 font-normal">界面</th><th className="w-14 font-normal">配音</th><th className="w-14 font-normal">字幕</th></tr></thead>
                <tbody>
                  {[...d.langs].sort((a, b) => Number(b[0] === 6 || b[0] === 7) - Number(a[0] === 6 || a[0] === 7) || b[2] - a[2]).map(([l, ui, audio, sub]) => (
                    <tr key={l} className="border-t border-line" style={l === 6 ? { background: "var(--raise)" } : undefined}>
                      <td className="py-0.5 pl-1">{LANG_NAMES[l] ?? `语言 ${l}`}</td>
                      {[ui, audio, sub].map((on, i) => <td key={i} className={cn("text-center", on ? "text-up" : "text-faint")}>{on ? "✓" : "–"}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <div className="text-mute">暂无语言信息。</div>}
        </Panel>
        <Panel id="news" title="更新动态" extra="官方公告">
          {extra.loading ? <Skel h={120} /> : !extra.data?.news.length ? <div className="text-mute">近期没有官方公告。</div> : (
            <div className="max-h-[300px] overflow-auto">
              {extra.data.news.map(([at, title, url]) => (
                <a key={url} href={url} target="_blank" rel="noreferrer" className="row flex items-baseline gap-2.5 px-1.5 py-1">
                  <span className="num w-[76px] shrink-0 text-[12.5px] text-faint">{dateOf(at)}</span><span className="clamp2">{title}</span>
                </a>
              ))}
            </div>
          )}
        </Panel>
      </div>

      {sameDev.length > 0 && (
        <>
          <h2 className="m-0 pt-1 text-[17px] font-bold">{developer} 的其他作品</h2>
          <div className="wides">{sameDev.map((x) => <Card key={x.id} g={x} note={releaseText(x)} />)}</div>
        </>
      )}
    </>
  );
}
