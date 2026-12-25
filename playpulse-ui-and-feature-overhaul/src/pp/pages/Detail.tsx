"use client";
import { ArrowLeft, Bookmark, BookmarkCheck, ChevronLeft, ChevronRight, ExternalLink, Scale, Share2, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { appHistory, live, useAsync } from "../lib/cloud";
import { DECK, F, completeHist, deckOf, imageChain, loadAll, loadStaticDetail, shotChain, similar, useData, type Detail as D, type Game } from "../lib/data";
import { STATUS, compare, patchWatch, toggleCompare, toggleWatch, visit, watchlist, type Status } from "../lib/user";
import { ago, cn, dateOf, dateOfDay, num, setQuery, share, toast, today, useRoute, yuan } from "../lib/util";
import { Bars, HBars, LineChart, WeekHour } from "../components/charts";
import { GameCard, GameImage, Rating } from "../components/games";
import { Empty, Section, Skeleton, Stat, Tabs } from "../components/ui";

const LANG = ["英语", "德语", "法语", "意大利语", "韩语", "西班牙语", "简体中文", "繁体中文", "俄语", "泰语", "日语", "葡萄牙语", "波兰语", "丹麦语", "荷兰语", "芬兰语", "挪威语", "瑞典语", "匈牙利语", "捷克语", "罗马尼亚语", "土耳其语", "巴西葡语", "保加利亚语", "希腊语", "阿拉伯语", "乌克兰语", "拉美西语", "越南语", "印尼语"];
const REGIONS: [string, string, string][] = [["cn", "中国", "CNY"], ["us", "美国", "USD"], ["jp", "日本", "JPY"], ["kr", "韩国", "KRW"], ["hk", "中国香港", "HKD"], ["gb", "英国", "GBP"], ["de", "欧元区", "EUR"], ["ru", "俄罗斯", "RUB"], ["in", "印度", "INR"], ["br", "巴西", "BRL"]];
type Tab = "overview" | "players" | "price" | "reviews" | "news";

function Shot({ path, onClick }: { path: string; onClick: () => void }) {
  const urls = useMemo(() => shotChain(path).flatMap((u) => (u.includes(".jpg") ? [u.replace(/\.jpg(?=[?#]|$)/, ".600x338.jpg"), u] : [u])), [path]);
  const [i, setI] = useState(0);
  if (i >= urls.length) return null;
  return (
    <button onClick={onClick} className="overflow-hidden rounded-xl">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={urls[i]} onError={() => setI((x) => x + 1)} loading="lazy" alt="游戏截图" className="aspect-video w-full bg-raise object-cover transition-transform duration-500 hover:scale-[1.04]" />
    </button>
  );
}

function Lightbox({ shots, start, close }: { shots: string[]; start: number; close: () => void }) {
  const [i, setI] = useState(start);
  const [mirror, setMirror] = useState(0);
  const urls = useMemo(() => shotChain(shots[i]), [i]);
  const move = (d: number) => { setMirror(0); setI((x) => (x + d + shots.length) % shots.length); };
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") close(); if (e.key === "ArrowLeft") move(-1); if (e.key === "ArrowRight") move(1); };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, []);
  return (
    <div className="fade-in fixed inset-0 z-50 flex items-center justify-center gap-2 bg-black/92 p-3" onClick={close} role="dialog" aria-modal>
      <button className="icon-btn !text-white" aria-label="上一张" onClick={(e) => { e.stopPropagation(); move(-1); }}><ChevronLeft /></button>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {mirror < urls.length && <img src={urls[mirror]} alt="" className="max-h-full min-w-0 max-w-full rounded-xl" onError={() => setMirror((n) => n + 1)} onClick={(e) => { e.stopPropagation(); move(1); }} />}
      <button className="icon-btn !text-white" aria-label="下一张" onClick={(e) => { e.stopPropagation(); move(1); }}><ChevronRight /></button>
      <button className="icon-btn !absolute right-3 top-3 !text-white" aria-label="关闭" onClick={close}><X /></button>
      <span className="absolute bottom-4 text-xs text-white/70">{i + 1} / {shots.length}</span>
    </div>
  );
}

function Regions({ g }: { g: Game }) {
  const r = useAsync(`regions${g.id}`, async () => {
    const [prices, fx] = await Promise.all([
      Promise.all(REGIONS.map(async ([cc, label, cur]) => ({ cc, label, cur, p: await live<{ cents: number; text: string }>(g.id, `price_${cc}`) }))),
      fetch("https://open.er-api.com/v6/latest/CNY").then((x) => x.json()).catch(() => null),
    ]);
    const rows = prices.filter((x) => x.p && fx?.rates?.[x.cur]).map((x) => ({ ...x, cny: x.p!.cents / 100 / fx.rates[x.cur] }));
    return rows.length ? rows : null;
  });
  if (r.loading) return <Skeleton h={220} />;
  if (!r.data) return <Empty title="暂时拿不到地区价格" hint="免费或未发售游戏没有价格；否则请稍后重试（数据库限流每分钟 90 次）。" />;
  const rows = [...r.data].sort((a, b) => a.cny - b.cny);
  return (
    <>
      <HBars format={(v) => `¥${v.toFixed(1)}`} data={rows.map((x, i) => ({ key: x.cc, label: x.label, note: x.p!.text, value: x.cny, color: x.cc === "cn" ? "var(--c1)" : i === 0 ? "var(--c3)" : "var(--line-strong)" }))} />
      <p className="mt-3 text-[11px] text-faint">按 open.er-api.com 汇率折合人民币，仅供参考，以 Steam 为准。</p>
    </>
  );
}

export default function Detail() {
  const route = useRoute();
  const id = Number(route.parts[1]);
  const data = useData();
  const g = data.byId.get(id);
  useEffect(() => { if (!g && data.status === "ready") void loadAll(); }, [id, data.status]);
  useEffect(() => { if (g) visit(g.id); }, [g?.id]);
  if (!g) {
    if (data.status === "loading" || data.loadingAll || data.loadedShards < data.meta.shards.length) return <><Skeleton h={300} /><Skeleton h={340} /></>;
    return <div className="card"><Empty title="没有找到这款游戏" hint={`AppID ${id} 不在目录中（可能是新上架、DLC 或被过滤的内容）。`} action={<a className="btn" href={`https://store.steampowered.com/app/${id}`} target="_blank" rel="noreferrer">去 Steam 看看</a>} /></div>;
  }
  return <Body key={g.id} g={g} />;
}

function Body({ g }: { g: Game }) {
  const route = useRoute();
  const data = useData();
  const tab = (route.q.get("tab") as Tab) || "overview";
  const watch = watchlist.use().find((w) => w.id === g.id);
  const inCmp = compare.use().includes(g.id);
  const det = useAsync(`detail${g.id}`, async () => {
    const s = await loadStaticDetail(g.id);
    if (s?.hist?.length && s.desc) return s;
    const [item, hist, news, ach] = await Promise.all([live<Partial<D>>(g.id, "item"), live<{ hist: D["hist"] }>(g.id, "histogram"), live<{ news: D["news"] }>(g.id, "news"), live<{ ach: number[] }>(g.id, "achievements")]);
    if (!s && !item && !hist && !news && !ach) return null;
    const pick = <T extends unknown[]>(a?: T, b?: T) => (a?.length ? a : b) ?? ([] as unknown as T);
    return {
      desc: s?.desc || item?.desc || "", dev: pick(s?.dev, item?.dev), pub: pick(s?.pub, item?.pub), shots: pick(s?.shots, item?.shots), langs: pick(s?.langs, item?.langs),
      hero: s?.hero || item?.hero || "", hist: pick(s?.hist, hist?.hist), news: pick(s?.news, news?.news), ach: pick(s?.ach, ach?.ach),
    } as D;
  });
  const hist = useAsync(`hist${g.id}`, () => appHistory(g.id));
  const now = useAsync(`now${g.id}`, () => live<{ players: number; ts: number }>(g.id, "players"));
  const [shot, setShot] = useState<number | null>(null);
  const [allNews, setAllNews] = useState(false);
  const d = det.data;
  const h = hist.data;

  const players = now.data?.players ?? g.players;
  const pts = h?.players ?? [];
  const merged = now.data && (!pts.length || now.data.ts > pts[pts.length - 1][0]) ? [...pts, [now.data.ts, now.data.players] as [number, number]] : pts;
  const rank = data.meta.concurrent.find((r) => r[0] === g.id);
  const peak24 = Math.max(rank?.[2] ?? -1, ...merged.filter((p) => p[0] > Date.now() / 1000 - 86400).map((p) => p[1]), players);
  const peakAll = Math.max(peak24, ...(h?.daily.map((x) => x[2]) ?? []), ...merged.map((p) => p[1]));
  const prices = h?.price ?? [];
  const minPrice = prices.length ? Math.min(...prices.map((p) => p[1]), ...(g.price >= 0 ? [g.price] : [])) : null;

  const trend = completeHist(d?.hist).slice(-36);
  const rate = trend.filter((r) => r[1] + r[2] > 0).map((r) => [r[0], (r[1] / (r[1] + r[2])) * 100] as [number, number]);
  const recent3 = trend.slice(-3).reduce((a, r) => [a[0] + r[1], a[1] + r[2]], [0, 0]);
  const recentPct = recent3[0] + recent3[1] >= 10 ? Math.round((recent3[0] / (recent3[0] + recent3[1])) * 100) : null;
  const markers = (d?.news ?? []).map((n) => [n[0], n[1]] as [number, string]);
  const sim = useMemo(() => similar(g, 8), [g.id, data.games.length]);
  const hero = d?.hero?.startsWith("http") ? d.hero : imageChain(g, "hero")[0];
  const names = g.tags.map((t) => [t, data.meta.tags[t]] as const).filter((x) => x[1]);

  // 同标签游戏中的相对位置
  const peers = useMemo(() => {
    const main = g.tags[0];
    const list = data.games.filter((x) => x.tags.includes(main) && x.count >= 50);
    const below = (f: (x: Game) => number) => (list.length ? Math.round((list.filter((x) => f(x) < f(g)).length / list.length) * 100) : 0);
    return { tag: data.meta.tags[main], n: list.length, rating: below((x) => x.wilson), heat: below((x) => x.count), cheap: list.length ? Math.round((list.filter((x) => x.price > g.price).length / list.length) * 100) : 0 };
  }, [g.id, data.games.length]);

  const enough = prices.length > 1 && Date.now() / 1000 - prices[0][0] > 30 * 86400;
  const verdict = g.flags & F.free ? ["免费游戏", "直接开玩"] : g.flags & F.soon ? ["尚未发售", "先收藏，发售当天提醒你"] : g.price < 0 ? ["国区暂无法购买", "可关注价格变化"]
    : enough && minPrice != null && g.price <= minPrice ? ["可以入手", "处于本站记录最低价"]
    : g.discount >= 50 ? ["适合入手", `半价以下（-${g.discount}%）`]
    : g.discount > 0 ? ["正在打折", `-${g.discount}%，可以考虑`] : ["建议等折扣", "原价中，设个目标价"];

  const target = watch?.target;
  const setTarget = (cents?: number) => {
    if (!watch) toggleWatch(g.id, g.price);
    patchWatch(g.id, { target: cents });
    toast(cents === undefined ? "已清除目标价" : `目标价设为 ${yuan(cents)}`);
  };

  return (
    <>
      <button className="btn-ghost -ml-2" onClick={() => (history.length > 1 ? history.back() : (location.hash = "/rank"))}><ArrowLeft size={14} />返回</button>

      <div className="card relative overflow-hidden">
        <div className="absolute inset-0 scale-125 bg-cover bg-center opacity-[0.14] blur-3xl" style={{ backgroundImage: `url("${hero}")` }} aria-hidden />
        <div className="relative grid gap-6 p-5 sm:p-7 lg:grid-cols-[minmax(0,440px)_minmax(0,1fr)]">
          <GameImage g={g} className="aspect-[460/215] w-full self-start !rounded-xl" />
          <div className="min-w-0">
            <h1 className="text-[26px] font-semibold leading-tight tracking-tight">{g.name}</h1>
            <p className="mt-1.5 text-xs text-mute">{d?.dev.join("、") || "开发商 —"}{d?.pub.length ? ` · 发行 ${d.pub.join("、")}` : ""} · {g.flags & F.soon && g.day > today() ? "即将发售" : `${dateOfDay(g.day)} 发售`}</p>
            <div className="mt-3 flex flex-wrap gap-1.5">{names.map(([t, n]) => <a key={t} className="chip" href={`#/tags?tag=${t}`}>{n}</a>)}</div>
            <div className="mt-5 flex flex-wrap items-end gap-x-8 gap-y-3">
              <div>
                <div className="text-[11px] text-faint">当前价格</div>
                <div className="flex items-baseline gap-2">
                  <span className="text-3xl font-semibold tracking-tight">{yuan(g.price)}</span>
                  {g.discount > 0 && <><span className="rounded-md bg-good/10 px-1.5 text-xs text-good">-{g.discount}%</span><s className="text-xs text-faint">{yuan(g.original)}</s></>}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-faint">购买建议</div>
                <div className="text-[15px] font-medium text-accent">{verdict[0]}</div>
                <div className="text-xs text-mute">{verdict[1]}</div>
              </div>
            </div>
            <div className="mt-5 flex flex-wrap gap-2">
              <button className={cn("btn", watch ? "!border-accent/50 !text-accent" : "btn-primary")} onClick={() => toggleWatch(g.id, g.price)}>
                {watch ? <><BookmarkCheck size={14} className="pop" />已收藏</> : <><Bookmark size={14} />收藏</>}
              </button>
              <button className={cn("btn", inCmp && "!border-accent/50 !text-accent")} onClick={() => toggleCompare(g.id)}><Scale size={14} />{inCmp ? "已在对比" : "加入对比"}</button>
              <a className="btn" href={`https://store.steampowered.com/app/${g.id}`} target="_blank" rel="noreferrer"><ExternalLink size={14} />Steam 商店</a>
              <a className="btn" href={`steam://store/${g.id}`}>用客户端打开</a>
              <button className="btn" onClick={() => void share()}><Share2 size={14} />分享</button>
            </div>
            {watch && (
              <div className="rise mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-4">
                <select className="select !pr-3" aria-label="状态" value={watch.status ?? "wish"} onChange={(e) => patchWatch(g.id, { status: e.target.value as Status })}>
                  {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
                <input className="input min-w-40 flex-1" placeholder="写点笔记…" defaultValue={watch.note} onBlur={(e) => e.target.value !== (watch.note ?? "") && (patchWatch(g.id, { note: e.target.value }), toast("笔记已保存"))} />
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="当前在线" value={num(players)} sub={now.data ? `实时 · ${ago(now.data.ts)}` : "来自最近一次采集"} />
        <Stat label="24 小时峰值" value={num(peak24)} sub={`记录峰值 ${num(peakAll)}`} />
        <Stat label="好评率" value={g.pct >= 0 ? `${g.pct}%` : "—"} sub={`${num(g.count)} 条评测${recentPct != null ? ` · 近期 ${recentPct}%` : ""}`} />
        <Stat label="中文区好评" value={g.cnPct >= 0 ? `${g.cnPct}%` : "—"} sub={`${num(g.cnCount)} 条中文评测`} />
      </div>

      <Tabs value={tab} onChange={(v) => setQuery({ tab: v === "overview" ? null : v })} items={[["overview", "概览"], ["players", "在线"], ["price", "价格"], ["reviews", "评测"], ["news", "公告"]]} />

      {tab === "overview" && (
        <>
          <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
            <Section title="简介与截图">
              {det.loading ? <Skeleton h={260} /> : (
                <>
                  <p className="text-[13px] leading-6 text-mute">{d?.desc || "暂无简介。"}</p>
                  {!!d?.shots.length && <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-3">{d.shots.slice(0, 9).map((s, i) => <Shot key={s} path={s} onClick={() => setShot(i)} />)}</div>}
                </>
              )}
            </Section>
            <div className="space-y-5">
              <Section title="同类对位" sub={peers.tag ? `${peers.tag} · ${num(peers.n)} 款热门游戏中` : undefined}>
                <HBars format={(v) => `超过 ${v}%`} data={[{ label: "口碑", value: peers.rating }, { label: "热度", value: peers.heat, color: "var(--c2)" }, { label: "价格更低", value: peers.cheap, color: "var(--c3)" }]} />
              </Section>
              <Section title="支持情况">
                <dl className="grid grid-cols-2 gap-3 text-[13px]">
                  {([["系统", [g.flags & F.win && "Win", g.flags & F.mac && "Mac", g.flags & F.linux && "Linux"].filter(Boolean).join(" / ") || "—"], ["Steam Deck", DECK[deckOf(g)]], ["手柄", g.flags & F.pad ? "完整支持" : "—"], ["VR", g.flags & F.vr ? "支持" : "—"], ["简体中文", g.flags & F.cnUI ? "支持" : "不支持"], ["中文配音", g.flags & F.cnAudio ? "有" : "无"]] as [string, string][]).map(([k, v]) => (
                    <div key={k}><dt className="text-[11px] text-faint">{k}</dt><dd>{v}</dd></div>
                  ))}
                </dl>
                {!!d?.langs.length && (
                  <details className="mt-4 text-xs">
                    <summary className="cursor-pointer text-mute hover:text-fg">全部 {d.langs.length} 种语言</summary>
                    <div className="mt-2 flex flex-wrap gap-1.5">{d.langs.map((l) => <span key={l[0]} className="chip">{LANG[l[0]] ?? `#${l[0]}`}{l[2] ? " · 配音" : ""}</span>)}</div>
                  </details>
                )}
              </Section>
            </div>
          </div>
          {!!d?.ach?.length && (
            <Section title="成就达成率分布" sub={`共 ${d.ach.length} 个成就 · 中位达成率 ${[...d.ach].sort((a, b) => a - b)[d.ach.length >> 1]}%`}>
              <Bars height={190} format={(v) => String(v)} data={Array.from({ length: 10 }, (_, i) => ({ label: `${i * 10}%`, value: d.ach!.filter((a) => a >= i * 10 && (i === 9 || a < (i + 1) * 10)).length }))} />
            </Section>
          )}
          {sim.length > 0 && (
            <Section title="相似游戏" extra={<button className="btn" onClick={() => { compare.set([g.id, ...sim.slice(0, 3).map((s) => s.g.id)]); location.hash = "/compare"; }}><Scale size={13} />与前三款对比</button>}>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-4">
                {sim.map((s) => <GameCard key={s.g.id} g={s.g} sub={`同为 ${s.common.slice(0, 2).map((t) => data.meta.tags[t]).filter(Boolean).join("、")}`} />)}
              </div>
            </Section>
          )}
        </>
      )}

      {tab === "players" && (
        <>
          <Section title="在线人数" info="来自 Supabase 每 30 分钟的采样；打开过的游戏会自动进入追踪名单。">
            {hist.loading ? <Skeleton h={340} /> : merged.length > 1
              ? <LineChart height={340} ranges name={`${g.name} 在线`} series={[{ name: "在线", data: merged }]} markers={markers} />
              : <Empty title="还在积累数据" hint="这款游戏刚进入追踪名单，半小时到一天后会出现曲线。" />}
          </Section>
          {(h?.daily.length ?? 0) > 1 && (
            <Section title="每日峰值与均值"><LineChart height={280} ranges name={`${g.name} 日峰值`} series={[{ name: "峰值", data: h!.daily.map((x) => [x[0], x[2]]) }, { name: "均值", data: h!.daily.map((x) => [x[0], x[1]]) }]} /></Section>
          )}
          <Section title="周 × 小时活跃"><WeekHour data={h?.weekhour ?? []} /></Section>
        </>
      )}

      {tab === "price" && (
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
          <div className="space-y-5">
            <Section title="价格历史" sub={minPrice != null ? `本站记录最低 ${yuan(minPrice)}` : undefined} info="只从开始采集起记录，价格变化时写入；不代表 Steam 史低。">
              {prices.length ? (
                <LineChart step zero height={300} name={`${g.name} 价格`} format={(v) => `¥${(v / 100).toFixed(0)}`}
                  series={[{ name: "价格", data: [...prices.map((p) => [p[0], p[1]] as [number, number]), [Math.floor(Date.now() / 1000), Math.max(0, g.price >= 0 ? g.price : prices[prices.length - 1][1])]] }, ...(target != null ? [{ name: "目标价", dashed: true, color: "var(--c3)", data: [[prices[0][0], target], [Math.floor(Date.now() / 1000), target]] as [number, number][] }] : [])]} />
              ) : <Empty title="还没有价格记录" hint="打开过的游戏会进入追踪名单，下一轮价格采集后出现。" />}
            </Section>
            <Section title="地区价格对比"><Regions g={g} /></Section>
          </div>
          <Section title="降价提醒" sub="到价后在通知中心提醒你" className="self-start">
            {g.price <= 0 ? <Empty title="这款游戏无需提醒" /> : (
              <>
                <div className="grid grid-cols-3 gap-2">
                  {[20, 50, 75].map((off) => {
                    const v = Math.round(((g.original || g.price) * (1 - off / 100)) / 100) * 100;
                    return <button key={off} className={cn("btn flex-col !h-auto !py-2", target === v && "!border-accent !text-accent")} onClick={() => setTarget(v)}><span className="text-[11px] text-faint">-{off}%</span>{yuan(v)}</button>;
                  })}
                </div>
                <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); const v = Number(new FormData(e.currentTarget).get("t")); if (v > 0) setTarget(Math.round(v * 100)); }}>
                  <input name="t" type="number" min="1" step="1" className="input flex-1" placeholder="自定义目标价（元）" />
                  <button className="btn">设定</button>
                </form>
                {target != null && (
                  <div className="mt-4 text-[13px]">
                    <div className="flex justify-between"><span className="text-mute">当前目标 {yuan(target)}</span><button className="text-xs text-faint hover:text-bad" onClick={() => setTarget(undefined)}>清除</button></div>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-raise"><div className="grow-x h-full rounded-full bg-accent" style={{ width: `${Math.min(100, (target / g.price) * 100)}%` }} /></div>
                    <p className="mt-1.5 text-xs text-faint">{g.price <= target ? "已经到价，可以入手" : `还差 ${yuan(g.price - target)}`}</p>
                  </div>
                )}
              </>
            )}
          </Section>
        </div>
      )}

      {tab === "reviews" && (
        det.loading ? <Skeleton h={340} /> : !trend.length ? <div className="card"><Empty title="暂无评测历史" /></div> : (
          <>
            <Section title="每月评测量" sub="好评与差评分开看，虚线标记为官方公告">
              <LineChart height={320} name={`${g.name} 评测量`} markers={markers} zero series={[{ name: "好评", data: trend.map((r) => [r[0], r[1]]), color: "var(--c2)" }, { name: "差评", data: trend.map((r) => [r[0], r[2]]), color: "var(--c4)" }]} />
            </Section>
            <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
              <Section title="每月好评率"><LineChart height={260} name={`${g.name} 好评率`} format={(v) => `${v.toFixed(0)}%`} series={[{ name: "好评率", data: rate }]} /></Section>
              <Section title="总体与近期" className="self-start">
                <HBars format={(v) => `${v}%`} data={[{ label: "全部评测", value: Math.max(0, g.pct) }, ...(recentPct != null ? [{ label: "近三个完整月", value: recentPct, color: "var(--c2)" }] : []), ...(g.cnPct >= 0 ? [{ label: "中文区", value: g.cnPct, color: "var(--c3)" }] : [])]} />
                <div className="mt-4 text-xs text-mute"><Rating pct={g.pct} count={g.count} /> · Wilson 下界 {(g.wilson * 100).toFixed(1)}%</div>
                {(h?.review.length ?? 0) > 1 && <p className="mt-2 text-xs text-faint">云端记录：{h!.review.length} 天内评测 +{num(h!.review.at(-1)![2] - h!.review[0][2])}</p>}
              </Section>
            </div>
          </>
        )
      )}

      {tab === "news" && (
        <Section title="官方公告">
          {det.loading ? <Skeleton h={200} /> : !d?.news?.length ? <Empty title="暂无公告" /> : (
            <ol className="relative ml-2 border-l border-line">
              {d.news.slice(0, allNews ? 50 : 6).map((n) => (
                <li key={n[2]} className="relative py-3 pl-5">
                  <i className="absolute -left-[3.5px] top-[19px] h-1.5 w-1.5 rounded-full bg-accent" />
                  <a className="text-[13px] hover:text-accent" href={n[2]} target="_blank" rel="noreferrer">{n[1]}</a>
                  <div className="text-[11px] text-faint">{dateOf(n[0])}</div>
                </li>
              ))}
            </ol>
          )}
          {!allNews && (d?.news?.length ?? 0) > 6 && <button className="btn mt-2" onClick={() => setAllNews(true)}>展开全部</button>}
        </Section>
      )}
      {shot !== null && d && <Lightbox shots={d.shots} start={shot} close={() => setShot(null)} />}
    </>
  );
}
