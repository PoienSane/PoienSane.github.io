import {
  ArrowLeft, ArrowUpRight, Bell, Camera, Check, ChevronRight, ExternalLink, Pencil, Scale, Share2, Timer, Trash2, X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { appHistory, live, useAsync } from "../lib/cloud";
import {
  DECK, F, LANG_NAMES, completeHist, deckOf, isNew, loadAll, loadDetail, loadLivePlayers, pricePosition, priceVerdict, reviewTone, shotChain, similar,
  useData, type Game,
} from "../lib/data";
import { STATUS, STATUS_ORDER, compare, patchWatch, removeWatch, toggleCompare, toggleWatch, visit, watchlist, type Status } from "../lib/user";
import { ago, cn, countdown, dateOf, dateOfDay, go, num, setQuery, share, toast, today, useLive, useRoute, yuan } from "../lib/util";
import { Bars, Gauge, HBars, LineChart, Spark, WeekHour } from "../components/charts";
import { SimilarCards, GameImage, Price, Rating, Actions } from "../components/games";
import { Badge, Empty, Section, Skeleton, Stat, Tabs } from "../components/ui";

type Tab = "overview" | "players" | "price" | "reviews" | "langs" | "news" | "ach";
const TABS: [Tab, string][] = [["overview", "概览"], ["players", "在线"], ["price", "价格"], ["reviews", "评测"], ["langs", "语言"], ["news", "动态"], ["ach", "成就"]];

function Shot({ path, alt, onClick }: { path: string; alt: string; onClick: () => void }) {
  const urls = useMemo(() => shotChain(path).flatMap((u) => (u.includes(".jpg") ? [u.replace(/\.jpg(?=[?#]|$)/, ".600x338.jpg"), u] : [u])), [path]);
  const [i, setI] = useState(0);
  useEffect(() => setI(0), [urls]);
  return i < urls.length ? (
    <button className="group relative overflow-hidden rounded-md bg-raise" onClick={onClick} aria-label={`查看截图：${alt}`}>
      <img src={urls[i]} alt={alt} loading="lazy" decoding="async" onError={() => setI((x) => x + 1)} className="aspect-video w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" />
      <span className="absolute inset-0 grid place-items-center bg-black/0 text-white/0 transition-colors group-hover:bg-black/25 group-hover:text-white/90"><Camera size={20} /></span>
    </button>
  ) : (
    <div className="grid aspect-video place-items-center rounded-md bg-raise text-[11.5px] text-faint">截图暂不可用</div>
  );
}

function Lightbox({ shots, start, close }: { shots: string[]; start: number; close: () => void }) {
  const [i, setI] = useState(start);
  const [tryIdx, setTryIdx] = useState(0);
  const urls = useMemo(() => shotChain(shots[i] ?? ""), [shots, i]);
  useEffect(() => setTryIdx(0), [i]);
  const move = (d: number) => setI((x) => (x + d + shots.length) % shots.length);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      if (e.key === "ArrowLeft") move(-1);
      if (e.key === "ArrowRight") move(1);
    };
    addEventListener("keydown", k);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      removeEventListener("keydown", k);
      document.body.style.overflow = prev;
    };
  }, [shots.length]);
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center gap-2 bg-black/92 p-3" onClick={close}>
      <button className="icon-btn !text-white" aria-label="上一张" onClick={(e) => { e.stopPropagation(); move(-1); }}><ArrowLeft size={18} /></button>
      {tryIdx < urls.length ? (
        <img src={urls[tryIdx]} alt="" className="max-h-full min-w-0 max-w-full rounded-lg" onError={() => setTryIdx((n) => n + 1)} onClick={(e) => e.stopPropagation()} />
      ) : (
        <div className="rounded-lg bg-neutral-900 px-8 py-12 text-[13.5px] text-white/70">截图暂不可用</div>
      )}
      <button className="icon-btn !text-white" aria-label="下一张" onClick={(e) => { e.stopPropagation(); move(1); }}><ArrowUpRight size={18} className="rotate-45" /></button>
      <span className="absolute bottom-3 left-1/2 -translate-x-1/2 text-[11.5px] text-white/70">{i + 1} / {shots.length}</span>
      <button className="icon-btn absolute right-3 top-3 !text-white" aria-label="关闭" onClick={close}><X size={18} /></button>
    </div>
  );
}

function NotePanel({ g }: { g: Game }) {
  const list = watchlist.use();
  const w = list.find((x) => x.id === g.id);
  const [note, setNote] = useState(w?.note ?? "");
  const [target, setTarget] = useState(w?.target != null ? String(w.target / 100) : "");
  const [edit, setEdit] = useState(false);
  useEffect(() => {
    setNote(w?.note ?? "");
    setTarget(w?.target != null ? String(w.target / 100) : "");
  }, [w?.id, w?.note, w?.target]);
  if (!w) {
    return (
      <Section title="我的记录" dense>
        <p className="text-[12.5px] leading-[1.55] text-mute">收藏后可以设置目标价与笔记，到达目标价或打折时会在通知里提醒。</p>
        <button className="btn btn-primary mt-2 !h-8" onClick={() => toggleWatch(g.id, g.price)}>加入收藏夹</button>
      </Section>
    );
  }
  const dirty = note !== (w.note ?? "") || target !== (w.target != null ? String(w.target / 100) : "");
  return (
    <Section
      title="我的记录"
      dense
      extra={
        <>
          <button className="btn-ghost !h-7" onClick={() => setEdit(!edit)}><Pencil size={11} />{edit ? "收起" : "编辑"}</button>
          <button className="btn-ghost !h-7 hover:!text-bad" onClick={() => removeWatch(g.id)}><Trash2 size={11} />移除</button>
        </>
      }
    >
      <div className="flex flex-wrap items-center gap-1">
        {STATUS_ORDER.map((s) => (
          <button
            key={s}
            className={cn("chip !h-6", (w.status ?? "wish") === s && "!border-accent/50 !text-accent")}
            data-on={(w.status ?? "wish") === s}
            onClick={() => patchWatch(g.id, { status: s as Status })}
          >
            {STATUS[s]}
          </button>
        ))}
      </div>
      <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-[12.5px]">
        <div><dt className="text-[11.5px] text-faint">收藏时价格</dt><dd>{yuan(w.price)}</dd></div>
        <div><dt className="text-[11.5px] text-faint">加入时间</dt><dd>{dateOf(w.at / 1000)}</dd></div>
        <div><dt className="text-[11.5px] text-faint">目标价</dt><dd>{w.target != null ? yuan(w.target) : "未设置"}</dd></div>
        <div><dt className="text-[11.5px] text-faint">当前</dt><dd>{yuan(g.price)}{w.target != null && g.price >= 0 && g.price <= w.target ? <span className="ml-1 text-good">已到价</span> : null}</dd></div>
      </dl>
      {edit ? (
        <div className="mt-2 space-y-1.5">
          <label className="flex items-center gap-2 text-[12.5px] text-mute">
            目标价（元）
            <input className="input !h-7 !w-24 !text-xs" inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value.replace(/[^\d.]/g, ""))} placeholder="例如 49" />
            {g.price > 0 && <button className="btn-ghost !h-7" onClick={() => setTarget(String(Math.floor((g.price * 0.8) / 100)))}>设为止前 8 折</button>}
          </label>
          <textarea className="input !h-20 !py-1.5 !text-xs" placeholder="为什么想玩？进度？备忘…" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
          <div className="flex items-center gap-1.5">
            <button
              className="btn btn-primary !h-7 !px-2 !text-[11.5px]"
              disabled={!dirty}
              onClick={() => {
                const t = target.trim() ? Math.round(Number(target) * 100) : undefined;
                patchWatch(g.id, { target: Number.isFinite(t) && (t ?? 0) >= 0 ? t : undefined, note: note.trim() || undefined });
                toast("已保存");
                setEdit(false);
              }}
            >
              <Check size={11} />保存
            </button>
            <span className="text-[11.5px] text-faint">只保存在本机（登录后同步云端）</span>
          </div>
        </div>
      ) : (
        w.note && <p className="mt-2 whitespace-pre-wrap rounded-md bg-raise/60 p-2 text-[12.5px] leading-[1.55] text-mute">{w.note}</p>
      )}
      {w.snap && (
        <p className="mt-1.5 text-[11.5px] text-faint">
          上次查看（{ago(w.snap.at / 1000)}）：价格 {yuan(w.snap.price)} · 在线 {num(w.snap.players)} · 评测 {num(w.snap.count)}
        </p>
      )}
    </Section>
  );
}

const REGIONS: [string, string, string][] = [["cn", "中国", "CNY"], ["us", "美国", "USD"], ["jp", "日本", "JPY"], ["kr", "韩国", "KRW"], ["hk", "中国香港", "HKD"], ["gb", "英国", "GBP"], ["de", "欧元区", "EUR"], ["ru", "俄罗斯", "RUB"], ["in", "印度", "INR"], ["br", "巴西", "BRL"]];

function Regions({ g }: { g: Game }) {
  const r = useAsync(`regions-${g.id}`, async () => {
    const [prices, fx] = await Promise.all([
      Promise.all(REGIONS.map(async ([cc, label, cur]) => ({ cc, label, cur, p: await live<{ cents: number; text: string }>(g.id, `price_${cc}`) }))),
      fetch("https://open.er-api.com/v6/latest/CNY", { signal: AbortSignal.timeout(6000) }).then((x) => x.json()).catch(() => null),
    ]);
    const rows = prices.filter((x) => x.p && fx?.rates?.[x.cur]).map((x) => ({ ...x, cny: x.p!.cents / 100 / fx.rates[x.cur] }));
    return rows.length ? rows : null;
  });
  if (r.loading) return <Skeleton h={180} />;
  if (!r.data) return <Empty compact title="暂时拿不到地区价格" hint="免费或未发售游戏没有价格；其余情况请稍后重试（数据库限流每分钟 90 次）。" />;
  const rows = [...r.data].sort((a, b) => a.cny - b.cny);
  return (
    <>
      <HBars format={(v) => `¥${v.toFixed(1)}`} data={rows.map((x, i) => ({ key: x.cc, label: x.label, note: x.p!.text, value: x.cny, color: x.cc === "cn" ? "var(--c1)" : i === 0 ? "var(--c3)" : "var(--line-strong)" }))} />
      <p className="mt-2 text-[11.5px] text-faint">按 open.er-api.com 汇率折合人民币，仅供参考，以 Steam 为准。</p>
    </>
  );
}

export default function Detail() {
  const route = useRoute();
  const id = Number(route.parts[1]);
  const data = useData();
  const g = data.byId.get(id);
  useEffect(() => {
    if (!g && data.status === "ready") void loadAll();
    window.scrollTo(0, 0);
  }, [id, data.status]);
  if (!id || Number.isNaN(id)) {
    return <div className="card"><Empty title="链接里的 AppID 无效" action={<button className="btn btn-primary" onClick={() => go("/library")}>去游戏库</button>} /></div>;
  }
  if (!g) {
    if (data.status === "loading" || data.loadingAll || data.loadedShards < data.meta.shards.length) {
      return (
        <>
          <Skeleton h={240} />
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-6">{[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} h={64} />)}</div>
          <Skeleton h={300} />
        </>
      );
    }
    return (
      <div className="card">
        <Empty
          title="没有找到这款游戏"
          hint={`AppID ${id} 不在目录中（可能是新上架、DLC、被过滤的内容，或目录还没更新）。`}
          action={
            <>
              <a className="btn btn-primary" href={`https://store.steampowered.com/app/${id}`} target="_blank" rel="noreferrer">在 Steam 查看<ExternalLink size={12} /></a>
              <button className="btn" onClick={() => go("/library")}>返回游戏库</button>
            </>
          }
        />
      </div>
    );
  }
  return <Body g={g} />;
}

function Body({ g }: { g: Game }) {
  const route = useRoute();
  const data = useData();
  const tab = (route.q.get("tab") as Tab) || "overview";
  const watch = watchlist.use().find((w) => w.id === g.id);
  const inCmp = compare.use().includes(g.id);
  useEffect(() => { visit(g.id); }, [g.id]);

  const det = useAsync(`detail-${g.id}`, () => loadDetail(g.id));
  const hist = useAsync(`hist-${g.id}`, () => appHistory(g.id));
  const tick = useLive(60000);
  const now = useAsync(`now-${g.id}-${tick}`, async () => (await live<{ players: number; ts: number }>(g.id, "players")) ?? (await loadLivePlayers(g.id)));
  const [shot, setShot] = useState<number | null>(null);
  const [range, setRange] = useState<"7" | "30" | "all">("30");

  const d = det.data?.detail;
  const h = hist.data;
  const players = now.data?.players ?? g.players;
  const pts = h?.players ?? [];
  const merged = useMemo(() => {
    const base = [...pts];
    if (now.data && (!base.length || now.data.ts > base[base.length - 1][0])) base.push([now.data.ts, now.data.players]);
    return base;
  }, [pts, now.data]);
  const rank = data.meta.concurrent.find((r) => r[0] === g.id);
  const peak24 = Math.max(rank?.[2] ?? -1, ...merged.filter((p) => p[0] > Date.now() / 1000 - 86400).map((p) => p[1]), players);
  const peakAll = Math.max(peak24, ...(h?.daily.map((x) => x[2]) ?? []), ...merged.map((p) => p[1]));
  const prices = useMemo(() => h?.price ?? [], [h]);
  const minPrice = prices.length ? Math.min(...prices.map((p) => p[1])) : null;
  const maxPrice = prices.length ? Math.max(...prices.map((p) => p[1]), g.original) : null;
  const pos = pricePosition(g.price, prices, g.original);
  const verdict = priceVerdict(g, pos);
  const trend = completeHist(d?.hist).slice(-36);
  const rate = trend.map((r) => [r[0], r[1] + r[2] ? (r[1] / (r[1] + r[2])) * 100 : 0] as [number, number]).filter((p) => p[1] > 0);
  const monthly = trend.map((r) => [r[0], r[1] + r[2]] as [number, number]);
  const recent3 = (d?.hist ?? []).slice(-3).reduce((a, r) => [a[0] + r[1], a[1] + r[2]], [0, 0]);
  const recentPct = recent3[0] + recent3[1] >= 10 ? Math.round((recent3[0] / (recent3[0] + recent3[1])) * 100) : null;
  const sim = useMemo(() => similar(g, 6), [g.id, data.games.length]);
  const tags = g.tags.map((t) => [t, data.meta.tags[t]] as const).filter((x) => x[1]);
  const devLine = [d?.dev?.join("、"), d?.pub?.length ? `发行 ${d.pub.join("、")}` : ""].filter(Boolean).join(" · ");
  const langs = d?.langs ?? [];
  const cnLang = langs.find((l) => l[0] === 6);
  const shots = d?.shots ?? [];
  const news = d?.news ?? [];
  const ach = d?.ach ?? [];

  // 同类对比：同标签里当前在线最高的几款
  const peers = useMemo(() => {
    const mine = new Set(g.tags);
    return data.games
      .filter((x) => x.id !== g.id && x.players > 0 && x.tags.some((t) => mine.has(t)))
      .sort((a, b) => b.players - a.players)
      .slice(0, 6);
  }, [g.id, data.games.length]);

  // 同类对位：在同标签游戏里口碑/热度/价格各处于什么位置
  const peerPos = useMemo(() => {
    const main = g.tags[0];
    const list = data.games.filter((x) => x.tags.includes(main) && x.count >= 50);
    if (!list.length) return null;
    const below = (f: (x: Game) => number) => Math.round((list.filter((x) => f(x) < f(g)).length / list.length) * 100);
    return {
      tag: data.meta.tags[main], n: list.length,
      rating: below((x) => x.wilson), heat: below((x) => x.count),
      cheap: Math.round((list.filter((x) => x.price > g.price).length / list.length) * 100),
    };
  }, [g.id, data.games.length]);

  const playersView = useMemo(() => {
    if (range === "all") return merged;
    const cut = Date.now() / 1000 - (range === "7" ? 7 : 30) * 86400;
    return merged.filter((p) => p[0] >= cut);
  }, [merged, range]);

  const windowPct = prices.length < 5 || pos == null ? null : Math.round((1 - pos) * 100);
  // 评测走势：把 Steam 的评测直方图按月汇总成「当月好评率」，让详情页有一条真正的曲线
  const reviewTrend = useMemo(() => {
    const months = new Map<number, [number, number]>();
    for (const [date, up, down] of d?.hist ?? []) {
      const t = new Date(date * 1000);
      const k = Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), 1) / 1000;
      const cur = months.get(k) ?? [0, 0];
      months.set(k, [cur[0] + up, cur[1] + down]);
    }
    return [...months]
      .sort((a, b) => a[0] - b[0])
      .slice(-24)
      .map(([k, [up, down]]) => [k, Math.round((up / Math.max(1, up + down)) * 100)] as [number, number]);
  }, [d]);
  const plat = [g.flags & F.win && "Windows", g.flags & F.mac && "macOS", g.flags & F.linux && "Linux"].filter(Boolean) as string[];

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn-ghost !h-7" onClick={() => (history.length > 1 ? history.back() : go("/library"))}><ArrowLeft size={13} />返回</button>
        <span className="text-[12px] text-faint">AppID {g.id}</span>
        <div className="ml-auto flex items-center gap-1">
          <button className="btn !h-7 !px-2 !text-[12px]" onClick={() => void share({ title: g.name })}><Share2 size={12} />分享</button>
          <a className="btn !h-7 !px-2 !text-[12px]" href={`https://store.steampowered.com/app/${g.id}`} target="_blank" rel="noreferrer">Steam<ExternalLink size={11} /></a>
        </div>
      </div>

      {/* ---------- 头部：大图 + 概要 + 实时面板 ---------- */}
      <div className="card relative overflow-hidden">
        {d?.hero && <div className="pointer-events-none absolute inset-0 scale-110 bg-cover bg-center opacity-[0.14] blur-2xl" style={{ backgroundImage: `url("${d.hero.startsWith("http") ? d.hero : `https://shared.akamai.steamstatic.com/store_item_assets/${d.hero}`}")` }} aria-hidden />}
        <div className="relative grid gap-2.5 p-3 md:grid-cols-[minmax(0,380px)_minmax(0,1fr)] xl:grid-cols-[minmax(0,420px)_minmax(0,1fr)_280px]">
          <button className="group relative block overflow-hidden rounded-lg text-left" onClick={() => (shots.length ? setShot(0) : go(`/game/${g.id}`))} aria-label={shots.length ? "查看截图" : g.name}>
            <GameImage g={g} kind="hero" rounded="rounded-lg" scrim className="aspect-[460/215] w-full" sizes="(max-width: 768px) 100vw, 420px" />
            <span className="on-media left-2 top-2 flex flex-wrap gap-1">
              {isNew(g) && <Badge tone="accent">新品</Badge>}
              {g.flags & F.free ? <Badge tone="good">免费</Badge> : null}
              {deckOf(g) >= 2 && <Badge>Deck {DECK[deckOf(g)]}</Badge>}
            </span>
            {shots.length > 0 && (
              <span className="on-media bottom-2 right-2 inline-flex items-center gap-1 rounded bg-black/50 px-1.5 py-0.5 text-[11.5px] backdrop-blur-sm">
                <Camera size={11} />{shots.length} 张截图
              </span>
            )}
          </button>

          <div className="min-w-0">
            <h1 className="text-[22px] font-semibold leading-tight tracking-tight sm:text-[25px]">{g.name}</h1>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
              <span className="inline-flex items-center gap-1"><Rating pct={g.pct} count={g.count} /></span>
              <span className="font-medium text-mute">{reviewTone(g.pct)}</span>
              {recentPct != null && <span className={cn("text-[12.5px]", recentPct >= g.pct ? "text-good" : "text-bad")}>近三月 {recentPct}%</span>}
              <i className="h-2.5 w-px bg-line-strong" />
              <span className="text-mute">发售 {g.day > today() ? "即将" : dateOfDay(g.day)}</span>
              {devLine && <span className="truncate text-mute">· {devLine}</span>}
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-1">
              {tags.slice(0, 8).map(([t, n]) => (
                <a key={t} href={`#/tag/${t}`} className="chip !h-6">{n}</a>
              ))}
              {langs.length ? <Badge tone={cnLang ? "good" : "mute"}>{cnLang ? (cnLang[2] ? "简中 · 配音" : "简中 · 界面") : "无简中"}</Badge> : null}
              {g.flags & F.pad ? <Badge>手柄</Badge> : null}
              {g.flags & F.vr ? <Badge>VR</Badge> : null}
            </div>
            <p className="mt-1.5 line-clamp-2 text-[13px] leading-[1.55] text-mute">{d?.desc || (det.loading ? "正在读取简介…" : "暂无简介，可以在 Steam 页面查看详细说明。")}</p>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <span className="btn !h-8 !cursor-default !bg-raise/70 !text-[13.5px]"><Price g={g} /></span>
              <button className={cn("btn !h-8", watch && "!border-accent/50 !text-accent")} onClick={() => toggleWatch(g.id, g.price)}>
                <Bell size={12} />{watch ? "已在收藏夹" : "收藏并提醒"}
              </button>
              <button className={cn("btn !h-8", inCmp && "!border-accent/50 !text-accent")} onClick={() => toggleCompare(g.id)}>
                {inCmp ? "移出对比" : "加入对比"}
              </button>
              <Actions g={g} />
            </div>
          </div>

          {/* 实时面板 */}
          <div className="min-w-0 space-y-1.5 rounded-lg border border-line bg-surface/70 p-2.5 backdrop-blur">
            <div className="flex items-center justify-between text-[11.5px] text-faint">
              <span className="flex items-center gap-1"><i className="live-dot" />当前在线</span>
              <span>{now.loading ? "刷新中" : `每分钟刷新 · ${ago(now.data?.ts ?? 0)}`}</span>
            </div>
            <div className="flex items-baseline gap-2">
              <span className="num-lg tabular-nums">{num(players)}</span>
              {peak24 > 0 && <span className="text-[12px] text-faint">24h 峰值 {num(peak24)}</span>}
            </div>
            {merged.length > 1 && <Spark data={merged.slice(-48).map((p) => p[1])} w={240} h={30} area color="var(--accent)" />}
            <div className="mt-1 grid grid-cols-2 gap-2 border-t border-line pt-1.5">
              <Gauge value={g.pct} label="好评率" sub={g.pct >= 0 ? `${num(g.count)} 评` : "无评测"} size={112} />
              <Gauge value={g.value} label="入手分" sub={g.discount > 0 ? `-${g.discount}%` : "原价"} size={112} color={g.value >= 70 ? "var(--good)" : "var(--accent)"} />
            </div>
            <div className={cn("rounded-md px-2 py-1 text-[12px]", verdict.tone === "ok" ? "bg-good/10 text-good" : verdict.tone === "warn" ? "bg-gold/12 text-gold" : "bg-raise text-mute")}>
              {verdict.text}
            </div>
          </div>
        </div>
      </div>

      {/* ---------- 指标条 ---------- */}
      <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="当前在线" value={num(players)} sub={`历史峰值 ${num(peakAll)}`} />
        <Stat label="评测总数" value={num(g.count)} sub={`中文 ${num(g.cnCount)} 条`} onClick={() => setQuery({ tab: "reviews" })} />
        <Stat label="好评率" value={g.pct >= 0 ? `${g.pct}%` : "—"} sub={`Wilson 修正 ${(g.wilson * 100).toFixed(1)}%`} />
        <Stat label="中文区口碑" value={g.cnCount > 0 ? `${g.cnPct}%` : "—"} sub={g.cnCount > 0 ? `${g.cnPct - g.pct >= 0 ? "+" : ""}${g.cnPct - g.pct} 对比总体` : "暂无中文评测"} />
        <Stat label="发售" value={g.day ? dateOfDay(g.day).slice(0, 7) : "未定"} sub={g.day ? `${Math.max(0, Math.round((today() - g.day) / 365))} 年前` : "待定"} />
        <Stat label="记录价格" value={minPrice != null ? yuan(minPrice) : yuan(g.price)} sub={windowPct != null ? `当前处于记录区间 ${windowPct}% 分位` : "记录不足，先按原价看"} />
      </div>

      <Tabs items={TABS} value={tab} onChange={(v) => setQuery({ tab: v === "overview" ? null : v })} />

      {tab === "overview" && (
        <div className="grid gap-2.5 xl:grid-cols-[minmax(0,1fr)_308px]">
          <div className="space-y-2.5">
            <Section title="游戏简介" dense info="静态详情优先；缺失时会在打开页面时向 Steam 商店接口实时读取。">
              {det.loading ? <Skeleton h={64} /> : d?.desc ? <p className="whitespace-pre-wrap text-[13.5px] leading-[1.65] text-mute">{d.desc}</p> : (
                <Empty compact title="暂无简介" hint="可以到 Steam 页面查看官方介绍。" action={<a className="btn" href={`https://store.steampowered.com/app/${g.id}`} target="_blank" rel="noreferrer">打开 Steam</a>} />
              )}
              {det.data?.live && <p className="mt-2 text-[11.5px] text-faint">本页部分内容来自 Steam 实时接口，未写入本地数据文件。</p>}
            </Section>

            <Section title="截图" sub={shots.length ? `${shots.length} 张 · 点击放大，支持 ← → 切换` : undefined} dense extra={shots.length > 6 ? <button className="btn-ghost !h-6" onClick={() => setShot(0)}>全部 {shots.length}</button> : null}>
              {det.loading ? <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} h={100} />)}</div> : shots.length ? (
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                  {shots.slice(0, 6).map((s, i) => <Shot key={s} path={s} alt={`${g.name} 截图 ${i + 1}`} onClick={() => setShot(i)} />)}
                </div>
              ) : (
                <Empty compact title="暂无截图" hint="长尾游戏的截图需要实时接口，可能被网络拦截。" />
              )}
            </Section>

            <Section title="相似游戏" sub="大图 + 描述：同标签、同价位、口碑接近的作品" dense extra={<span className="flex items-center gap-2">{sim.length > 1 && <button className="btn !h-7 !px-2 !text-[11.5px]" onClick={() => { compare.set([g.id, ...sim.slice(0, 3).map((s) => s.g.id)]); go("/compare"); }}><Scale size={12} />与前三款对比</button>}<a className="text-[12px] text-mute hover:text-accent" href={`#/library?tag=${g.tags[0] ?? ""}`}>同标签更多<ChevronRight size={11} className="inline" /></a></span>}>
              {sim.length ? (
                <SimilarCards items={sim} tags={data.meta.tags} />
              ) : (
                <Empty compact title="没有找到相似的收录游戏" hint="载入全库后相似推荐会更完整。" action={<button className="btn" onClick={() => void loadAll()}>载入全库</button>} />
              )}
            </Section>
          </div>

          <div className="space-y-2.5">
            <NotePanel g={g} />
            <Section title="关键信息" dense>
              <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[12.5px]">
                {([
                  ["发售日期", g.day ? dateOfDay(g.day) : "未定"],
                  ["开发商", d?.dev?.join("、") || "—"],
                  ["发行商", d?.pub?.join("、") || "—"],
                  ["Steam Deck", DECK[deckOf(g)]],
                  ["平台", plat.join(" / ") || "—"],
                  ["手柄", g.flags & F.pad ? "完整支持" : "未标注"],
                  ["VR", g.flags & F.vr ? "支持" : "未标注"],
                  ["简体中文", cnLang ? (cnLang[2] ? "界面 + 配音" : "支持界面") : "不支持"],
                  ["语言数", langs.length ? `${langs.length} 种` : "—"],
                  ["成就", ach.length ? `${ach.length} 个` : "—"],
                ] as [string, string][]).map(([k, v]) => (
                  <div key={k} className="min-w-0"><dt className="text-[11.5px] text-faint">{k}</dt><dd className="truncate" title={v}>{v}</dd></div>
                ))}
              </dl>
            </Section>
            {peerPos && (
              <Section title="同类对位" sub={peerPos.tag ? `${peerPos.tag} · ${num(peerPos.n)} 款热门游戏中` : undefined} dense>
                <HBars format={(v) => `超过 ${v}%`} data={[{ label: "口碑", value: peerPos.rating }, { label: "热度", value: peerPos.heat, color: "var(--c2)" }, { label: "价格更低", value: peerPos.cheap, color: "var(--c3)" }]} />
              </Section>
            )}
            {reviewTrend.length > 1 && (
              <Section title="评测走势" dense sub="Steam 评测直方图按月汇总的当月好评率，最近 24 个月" extra={<button className="btn-ghost !h-6" onClick={() => setQuery({ tab: "reviews" })}>评测页</button>}>
                <LineChart
                  height={132}
                  name={`detail-review-${g.id}`}
                  series={[{ name: "当月好评率", data: reviewTrend, color: "var(--c1)" }]}
                  format={(v) => `${Math.round(v)}%`}
                  xFormat={(t) => `${new Date(t * 1000).getFullYear()}/${new Date(t * 1000).getMonth() + 1}`}
                  markers={[[Math.floor(Date.now() / 1000), "今天"]]}
                />
              </Section>
            )}
            <Section title="真实价格判断" dense info="依据站内记录的历史价格区间计算，区间越短越不准。">
              <div className="flex items-baseline gap-2">
                <span className="text-[20px] font-semibold">{yuan(g.price)}</span>
                {g.discount > 0 && <span className="text-[12px] text-good">-{g.discount}% 原价 {yuan(g.original)}</span>}
              </div>
              {g.discount > 0 && g.discountEnd * 1000 > Date.now() && (
                <div className="mt-1 inline-flex items-center gap-1 text-[12px] text-gold"><Timer size={11} />折扣 {countdown(g.discountEnd - Date.now() / 1000)} 结束</div>
              )}
              {minPrice != null && maxPrice != null && maxPrice > minPrice && (
                <div className="mt-2">
                  <div className="flex justify-between text-[11.5px] text-faint"><span>最低 {yuan(minPrice)}</span><span>最高 {yuan(maxPrice)}</span></div>
                  <span className="relative mt-1 block h-1.5 rounded-full bg-line-strong/40">
                    {pos != null && <i className="absolute top-1/2 h-3 w-1 -translate-y-1/2 rounded-full bg-accent" style={{ left: `calc(${Math.min(100, Math.max(0, pos * 100))}% - 2px)` }} />}
                  </span>
                  <div className="mt-1 text-[11.5px] text-faint">{prices.length} 条价格记录 · 从 {ago(prices[0][0])} 开始</div>
                </div>
              )}
            </Section>
            {news.length > 0 && (
              <Section title="最新公告" dense extra={<button className="text-[11.5px] text-mute hover:text-accent" onClick={() => setQuery({ tab: "news" })}>全部 {news.length}</button>}>
                <ul className="space-y-1">
                  {news.slice(0, 4).map(([at, title, url]) => (
                    <li key={url} className="min-w-0">
                      <a href={url} target="_blank" rel="noreferrer" className="block truncate text-[12.5px] hover:text-accent" title={title}>{title}</a>
                      <span className="text-[11.5px] text-faint">{dateOf(at)}</span>
                    </li>
                  ))}
                </ul>
              </Section>
            )}
          </div>
        </div>
      )}

      {tab === "players" && (
        <div className="grid gap-2.5 xl:grid-cols-[minmax(0,1fr)_320px]">
          <Section
            title="在线人数"
            info="当前值每分钟刷新；历史需要 Supabase 采集（数据库每 30 分钟记录一次追踪游戏的在线人数）。"
            extra={
              <div className="flex items-center gap-1.5">
                {(["7", "30", "all"] as const).map((r) => (
                  <button key={r} className={cn("chip !h-6", range === r && "!border-accent/50 !text-accent")} onClick={() => setRange(r)}>{r === "all" ? "全部" : `${r} 天`}</button>
                ))}
              </div>
            }
            dense
          >
            {hist.loading ? <Skeleton h={240} /> : playersView.length > 2 ? (
              <LineChart height={280} name={`players-${g.id}`} series={[{ name: "在线", data: playersView }]} live ranges />
            ) : (
              <div className="space-y-2">
                <div className="flex flex-wrap items-baseline gap-2">
                  <span className="num-lg">{num(players)}</span>
                  <span className="text-[12px] text-faint">当前在线 · 每分钟刷新</span>
                </div>
                {merged.length > 1 && <LineChart height={200} name={`players-now-${g.id}`} series={[{ name: "在线", data: merged }]} live />}
                <Empty
                  title="还没有云端历史"
                  hint="连接 Supabase 并等待几次采集后，这里会显示 30 天的在线曲线、每日峰值与工作日分布。"
                  action={<a className="btn" href="#/status">查看数据状态</a>}
                />
              </div>
            )}
          </Section>
          <div className="space-y-2.5">
            <Section title="工作日 × 小时" dense info="由数据库按星期与小时聚合，用于判断活跃时段。">
              {h?.weekhour?.length ? <WeekHour data={h.weekhour} /> : <Empty compact title="暂无分布数据" hint="需要至少一周的采集。" />}
            </Section>
            <Section title="每日峰值" dense>
              {h?.daily?.length ? (
                <HBars format={num} data={[...h.daily].slice(-10).reverse().map((x) => ({ label: dateOfDay(Math.floor(x[0] / 86400)), value: x[2] }))} />
              ) : <Empty compact title="暂无日汇总" />}
            </Section>
            <Section title="同类游戏在线" dense sub="同标签里当前最热的几款">
              <HBars
                data={peers.map((x) => ({ label: x.name, value: x.players, note: <span className="text-faint">{x.pct}%</span>, onClick: () => go(`/game/${x.id}`) }))}
                format={(v) => num(v)}
              />
            </Section>
          </div>
        </div>
      )}

      {tab === "price" && (
        <>
        <div className="grid gap-2.5 xl:grid-cols-[minmax(0,1fr)_320px]">
          <Section title="价格历史" info="只在价格变化时写入记录；数据从开始采集起累积，不做插值。" dense>
            {hist.loading ? <Skeleton h={240} /> : prices.length > 1 ? (
              <LineChart
                height={280}
                name={`price-${g.id}`}
                step
                series={[{ name: "价格（元）", data: prices.map((p) => [p[0], p[1] / 100]) }]}
                format={(v) => `¥${v.toFixed(0)}`}
                markers={minPrice != null ? [[prices.find((p) => p[1] === minPrice)?.[0] ?? 0, "历史最低"]] : []}
              />
            ) : (
              <Empty title="还没有足够的价格记录" hint="价格只在变化时写入，所以需要一段时间积累。当前价格与折扣来自本次爬取。" action={<a className="btn" href="#/status">数据状态</a>} />
            )}
          </Section>
          <div className="space-y-2.5">
            <Section title="当前价格" dense>
              <div className="flex flex-wrap items-baseline gap-2">
                <span className="text-[22px] font-semibold">{yuan(g.price)}</span>
                {g.discount > 0 && <span className="text-[12px] text-good">-{g.discount}% 原价 {yuan(g.original)}</span>}
              </div>
              <p className="mt-1 text-[12.5px] text-mute">{verdict.text}</p>
              <div className="mt-2 flex items-center gap-1.5">
                <button className={cn("btn !h-7 !px-2 !text-[11.5px]", watch && "!border-accent/50 !text-accent")} onClick={() => toggleWatch(g.id, g.price)}>{watch ? "已收藏" : "收藏并设目标价"}</button>
              </div>
              {watch && <p className="mt-1 text-[11.5px] text-faint">目标价在「我的记录」里设置；到价后会在通知中心提醒。</p>}
              {watch && g.price > 0 && (
                <div className="mt-2.5 border-t border-line/70 pt-2">
                  <div className="mb-1.5 text-[11.5px] text-mute">快捷目标价（按原价折扣）</div>
                  <div className="flex flex-wrap gap-1.5">
                    {[20, 50, 75].map((off) => {
                      const v = Math.round(((g.original || g.price) * (1 - off / 100)) / 100) * 100;
                      return (
                        <button key={off} className={cn("btn !h-7 !px-2 !text-[11.5px]", watch.target === v && "!border-accent !text-accent")} onClick={() => { patchWatch(g.id, { target: v }); toast(`目标价设为 ${yuan(v)}`); }}>
                          -{off}% · {yuan(v)}
                        </button>
                      );
                    })}
                  </div>
                  {watch.target != null && (
                    <p className="mt-1.5 text-[11.5px] text-faint">
                      当前目标 {yuan(watch.target)} · {g.price <= watch.target ? "已经到价，可以入手" : `还差 ${yuan(g.price - watch.target)}`}
                      <button className="ml-2 text-bad hover:underline" onClick={() => patchWatch(g.id, { target: undefined })}>清除</button>
                    </p>
                  )}
                </div>
              )}
            </Section>
            <Section title="记录区间" dense>
              <dl className="grid grid-cols-2 gap-2 text-[12.5px]">
                <div><dt className="text-[11.5px] text-faint">最低</dt><dd>{minPrice != null ? yuan(minPrice) : "—"}</dd></div>
                <div><dt className="text-[11.5px] text-faint">最高</dt><dd>{maxPrice != null ? yuan(maxPrice) : "—"}</dd></div>
                <div><dt className="text-[11.5px] text-faint">记录条数</dt><dd>{prices.length}</dd></div>
                <div><dt className="text-[11.5px] text-faint">数据起点</dt><dd>{prices.length ? dateOf(prices[0][0]) : "—"}</dd></div>
              </dl>
              {prices.length > 2 && (
                <div className="mt-2">
                  <div className="mb-1 text-[11.5px] text-faint">折扣力度分布（每次价格变动）</div>
                  <Bars
                    height={110}
                    format={(v) => `${v}`}
                    data={[0, 25, 50, 75].map((lo) => ({ label: lo === 75 ? "75%+" : `-${lo}–${lo + 24}%`, value: prices.filter((p) => p[2] >= lo && p[2] < lo + 25).length }))}
                  />
                </div>
              )}
            </Section>
          </div>
        </div>
        <Section title="地区价格对比" dense info="同一款游戏在各区域商店的售价，按汇率折合人民币后从低到高排列；国区用主色标出。">
          <Regions g={g} />
        </Section>
        </>
      )}

      {tab === "reviews" && (
        <div className="grid gap-2.5 xl:grid-cols-[minmax(0,1fr)_320px]">
          <Section title="好评率历史" sub="来自 Steam 评价直方图，按月聚合；未结束的最后一个月会被移除，避免假性下跌。" dense>
            {det.loading ? <Skeleton h={240} /> : rate.length > 1 ? <LineChart height={280} name={`rate-${g.id}`} series={[{ name: "好评率 %", data: rate }]} format={(v) => `${Math.round(v)}%`} /> : <Empty title="暂无评价历史" hint="部分长尾游戏没有公开的评价直方图。" />}
          </Section>
          <div className="space-y-2.5">
            <Section title="当前口碑" dense>
              <div className="flex items-center gap-2">
                <Gauge value={g.pct} label="好评率" sub={`${num(g.count)} 评`} size={132} />
                <div className="min-w-0 text-[12.5px] text-mute">
                  <p className="font-medium text-fg">{reviewTone(g.pct)}</p>
                  <p className="mt-1">Wilson 95% 下界 <b className="text-fg">{(g.wilson * 100).toFixed(1)}%</b>，排行时用它避免小样本虚高。</p>
                  {recentPct != null && <p className="mt-1">近三个月 <b className={recentPct >= g.pct ? "text-good" : "text-bad"}>{recentPct}%</b></p>}
                </div>
              </div>
            </Section>
            <Section title="每月新增评测" dense info="由评价直方图累加得到，反映热度变化。">
              {monthly.length > 1 ? <Bars height={150} data={monthly.map(([t, n]) => ({ label: new Date(t * 1000).toLocaleDateString("zh-CN", { month: "numeric" }), value: n }))} format={num} /> : <Empty compact title="暂无月度数据" />}
            </Section>
            <Section title="中文区" dense>
              {g.cnCount > 0 ? (
                <>
                  <div className="flex items-baseline gap-2"><span className="text-[20px] font-semibold">{g.cnPct}%</span><span className="text-[12px] text-mute">{num(g.cnCount)} 条中文评测</span></div>
                  <p className="mt-1 text-[12.5px] text-mute">{g.cnPct - g.pct >= 3 ? "中文玩家评价明显高于总体。" : g.cnPct - g.pct <= -3 ? "中文玩家评价低于总体，可能有本地化或联机问题。" : "与总体口碑接近。"}</p>
                  <div className="mt-2"><HBars format={num} data={[{ label: "全部评测", value: g.count }, { label: "中文评测", value: g.cnCount }]} /></div>
                </>
              ) : <p className="text-[12.5px] text-mute">还没有中文评测。</p>}
            </Section>
          </div>
        </div>
      )}

      {tab === "langs" && (
        <div className="grid gap-2.5 xl:grid-cols-[minmax(0,1fr)_320px]">
          <Section title="支持的语言" sub={langs.length ? `共 ${langs.length} 种 · 来自 Steam 商店接口` : undefined} dense>
            {det.loading ? <Skeleton h={140} /> : langs.length ? (
              <div className="grid gap-1 sm:grid-cols-2 lg:grid-cols-3">
                {[...langs].sort((a, b) => a[0] - b[0]).map(([idx, sup, audio, sub]) => (
                  <div key={idx} className="flex items-center gap-2 rounded-md border border-line px-2 py-1 text-[12.5px]">
                    <span className="min-w-0 flex-1 truncate">{LANG_NAMES[idx] ?? `语言 ${idx}`}</span>
                    {audio ? <Badge tone="good">配音</Badge> : null}
                    {sub ? <Badge>字幕</Badge> : null}
                    {sup && !audio && !sub ? <Badge>界面</Badge> : null}
                  </div>
                ))}
              </div>
            ) : <Empty compact title="暂无语言信息" hint="可以在 Steam 页面查看支持的语言列表。" />}
          </Section>
          <Section title="本地化概览" dense>
            <HBars
              format={(v) => `${v} 种`}
              data={[
                { label: "支持界面", value: langs.filter((l) => l[1]).length },
                { label: "含字幕", value: langs.filter((l) => l[3]).length },
                { label: "含配音", value: langs.filter((l) => l[2]).length },
              ]}
            />
            <p className="mt-2 text-[12.5px] text-mute">{cnLang ? (cnLang[2] ? "中文玩家可以直接听中文配音，门槛更低。" : "支持简体中文界面，剧情理解需要一定英语基础。") : "不支持简体中文，中文玩家需要汉化或依赖英文。"}</p>
          </Section>
        </div>
      )}

      {tab === "news" && (
        <Section title="官方公告与更新" sub={`${news.length} 条 · 来自 Steam 社区公告`} dense>
          {det.loading ? <Skeleton h={160} /> : news.length ? (
            <ul className="divide-y divide-line">
              {news.map(([at, title, url]) => (
                <li key={url} className="py-1.5">
                  <a href={url} target="_blank" rel="noreferrer" className="flex items-baseline gap-2 hover:text-accent">
                    <span className="min-w-0 flex-1 truncate text-[13px]">{title}</span>
                    <span className="shrink-0 text-[11.5px] text-faint">{dateOf(at)}</span>
                  </a>
                </li>
              ))}
            </ul>
          ) : <Empty compact title="暂无公告" hint="部分游戏不发布社区公告，或接口被拦截。" />}
        </Section>
      )}

      {tab === "ach" && (
        <div className="grid gap-2.5 xl:grid-cols-[minmax(0,1fr)_320px]">
          <Section title="全球成就完成率" sub={ach.length ? `${ach.length} 个成就 · 按完成率排序` : undefined} dense>
            {det.loading ? <Skeleton h={160} /> : ach.length ? (
              <div className="grid gap-1 sm:grid-cols-2">
                {ach.map((p, i) => (
                  <div key={i} className="flex items-center gap-2 text-[12.5px]">
                    <span className="w-5 text-right text-faint">{i + 1}</span>
                    <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-raise">
                      <span className="block h-full rounded-full bg-accent/70" style={{ width: `${Math.min(100, p)}%` }} />
                    </span>
                    <span className="w-10 text-right">{p}%</span>
                  </div>
                ))}
              </div>
            ) : <Empty compact title="暂无成就数据" hint="没有成就的游戏，或接口被拦截。" />}
          </Section>
          <Section title="完成率分布" dense info="多数玩家能拿到的「大众成就」和只有 1% 的「硬核成就」比例。">
            {ach.length ? (
              <Bars
                height={170}
                format={(v) => `${v}`}
                data={[
                  { label: ">50%", value: ach.filter((p) => p > 50).length },
                  { label: "20–50%", value: ach.filter((p) => p > 20 && p <= 50).length },
                  { label: "5–20%", value: ach.filter((p) => p > 5 && p <= 20).length },
                  { label: "1–5%", value: ach.filter((p) => p > 1 && p <= 5).length },
                  { label: "<1%", value: ach.filter((p) => p <= 1).length },
                ]}
              />
            ) : <Empty compact title="暂无分布" />}
            <p className="mt-1 text-[11.5px] text-faint">完成率来自 Steam 全球成就统计，接口不返回成就名称。</p>
          </Section>
        </div>
      )}

      {shot !== null && shots.length > 0 && <Lightbox shots={shots} start={shot} close={() => setShot(null)} />}
      <p className="text-[11.5px] text-faint">数据口径：价格为国区人民币；好评率与 Wilson 修正来自 Steam 评测；在线与历史来自 Steam 官方与本站 Supabase 采集；缺失项会在打开页面时实时向 Steam 请求。</p>
    </>
  );
}

/** 供其他地方复用的在线人数小部件 */
export function LivePlayers({ id, fallback, size = 13 }: { id: number; fallback: number; size?: number }) {
  const tick = useLive(60000);
  const live_ = useAsync(`mini-${id}-${tick}`, () => loadLivePlayers(id));
  const v = live_.data?.players ?? fallback;
  return <span className={cn("tabular-nums", size === 13 ? "text-[13.5px]" : "")}>{num(v)}</span>;
}
