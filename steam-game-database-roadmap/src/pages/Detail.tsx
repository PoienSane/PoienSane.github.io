import { useEffect, useMemo, useState } from "react";
import { cn } from "../utils/cn";
import { ago, compare, dateOf, dateOfDay, num, settings, setQuery, toast, toggleCompare, toggleWatch, useRoute, watchlist, yuan } from "../lib/app";
import { F, asset, completeHist, deckOf, imageChain, loadAll, loadLiveDetail, loadLivePlayers, loadStaticDetail, shotChain, similar, useData, type Detail as D, type Game } from "../lib/data";
import { appHistory, live, useAsync } from "../lib/supabase";
import { Bars, HBars, LineChart, WeekHour } from "../components/charts";
import { Empty, GameCard, GameImage, Section, Skeleton, Stat, Tabs } from "../components/ui";
import { ShareButton } from "../components/Layout";
import { ICompare, IExternal, IHistory, IPeople, ITag, IThumb, IWatch, IWatched, IClose, ILeft, IRight, IInfo } from "../components/icons";

const LANG = ["英语", "德语", "法语", "意大利语", "韩语", "西班牙语", "简体中文", "繁体中文", "俄语", "泰语", "日语", "葡萄牙语", "波兰语", "丹麦语", "荷兰语", "芬兰语", "挪威语", "瑞典语", "匈牙利语", "捷克语", "罗马尼亚语", "土耳其语", "葡萄牙语-巴西", "保加利亚语", "希腊语", "阿拉伯语", "乌克兰语", "西班牙语-拉美", "越南语", "印尼语"];
const DECK = ["未知", "不支持", "可运行", "已验证"];
const REGIONS: [string, string, string][] = [["cn", "中国", "CNY"], ["hk", "中国香港", "HKD"], ["us", "美国", "USD"], ["jp", "日本", "JPY"], ["kr", "韩国", "KRW"], ["gb", "英国", "GBP"], ["de", "欧元区", "EUR"], ["ru", "俄罗斯", "RUB"], ["in", "印度", "INR"], ["br", "巴西", "BRL"]];
type Tab = "overview" | "players" | "price" | "reviews" | "news";

function ShotImage({ path, alt }: { path: string; alt: string }) {
  const urls = useMemo(() => shotChain(path).flatMap((url) => url.includes(".jpg") ? [url.replace(/\\.jpg(?=[?#]|$)/, ".600x338.jpg"), url] : [url]), [path]);
  const [index, setIndex] = useState(0);
  useEffect(() => setIndex(0), [urls]);
  return index < urls.length
    ? <img src={urls[index]} onError={() => setIndex((i) => i + 1)} loading="lazy" alt={alt} className="aspect-video w-full rounded-lg bg-raise object-cover hover:opacity-80" />
    : <div className="grid aspect-video place-items-center rounded-lg bg-raise px-2 text-center text-xs text-faint">截图暂不可用</div>;
}

function Regions({ g }: { g: Game }) {
  const r = useAsync(`regions${g.id}`, async () => {
    const [prices, fx] = await Promise.all([
      Promise.all(REGIONS.map(async ([cc, label, cur]) => ({ cc, label, cur, p: await live<{ cents: number; text: string }>(g.id, `price_${cc}`) }))),
      fetch("https://open.er-api.com/v6/latest/CNY").then((x) => x.json()).catch(() => null),
    ]);
    const rows = prices.filter((x) => x.p && fx?.rates?.[x.cur]).map((x) => ({ ...x, cny: x.p!.cents / 100 / fx.rates[x.cur] }));
    return rows.length ? { rows, date: fx.time_last_update_utc as string } : null;
  });
  if (r.loading) return <Skeleton h={180} />;
  if (!r.data) return <Empty title="地区价格需要连接数据库" hint="执行 02_collector.sql 后，可实时查询 10 个地区的价格。免费或未发售游戏没有价格。" action={<a className="btn" href="#/setup">去设置</a>} />;
  const rows = [...r.data.rows].sort((a, b) => a.cny - b.cny);
  return (
    <>
      <HBars format={(v) => `¥${v.toFixed(1)}`} data={rows.map((x, i) => ({ label: `${x.label} · ${x.p!.text}`, value: x.cny, color: i === 0 ? "var(--gold)" : x.cc === "cn" ? "var(--accent)" : "var(--faint)" }))} />
      <p className="mt-3 text-xs text-faint">按 open.er-api.com 汇率折算（{new Date(r.data.date).toLocaleDateString("zh-CN")}）。仅供参考，以 Steam 为准。</p>
    </>
  );
}

function Lightbox({ shots, start, close }: { shots: string[][]; start: number; close: () => void }) {
  const [i, setI] = useState(start);
  const [mirror, setMirror] = useState(0);
  useEffect(() => setMirror(0), [i]);
  const move = (d: number) => setI((x) => (x + d + shots.length) % shots.length);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") close(); if (e.key === "ArrowLeft") move(-1); if (e.key === "ArrowRight") move(1); };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, []);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center gap-2 bg-black/90 p-4" onClick={close}>
      <button className="icon-btn !text-white" aria-label="上一张" onClick={(e) => { e.stopPropagation(); move(-1); }}><ILeft /></button>
      {mirror < (shots[i]?.length ?? 0) ? <img src={shots[i][mirror]} alt="" className="max-h-full min-w-0 max-w-full rounded-lg" onError={() => setMirror((n) => n + 1)} onClick={(e) => e.stopPropagation()} /> : <div className="rounded-lg bg-neutral-900 px-8 py-12 text-sm text-white/70">截图暂不可用</div>}
      <button className="icon-btn !text-white" aria-label="下一张" onClick={(e) => { e.stopPropagation(); move(1); }}><IRight /></button>
      <button className="icon-btn !absolute right-3 top-3 !text-white" aria-label="关闭"><IClose /></button>
    </div>
  );
}

export default function Detail() {
  const route = useRoute();
  const id = Number(route.parts[1]);
  const data = useData();
  const g = data.byId.get(id);
  useEffect(() => { if (!g && data.status === "ready") void loadAll(); window.scrollTo(0, 0); }, [id, data.status]);
  if (!g) {
    if (data.status === "loading" || data.loadingAll || data.loadedShards < data.meta.shards.length) return <><Skeleton h={260} /><Skeleton h={300} /></>;
    return <div className="card"><Empty title="没有找到这款游戏" hint={`AppID ${id} 不在目录中（可能是新上架、DLC 或被过滤的内容）。`} action={<a className="btn" href={`https://store.steampowered.com/app/${id}`} target="_blank" rel="noreferrer">在 Steam 查看</a>} /></div>;
  }
  return <Body g={g} />;
}

function Body({ g }: { g: Game }) {
  const route = useRoute();
  const data = useData();
  const tab = (route.q.get("tab") as Tab) || "overview";
  const watch = watchlist.use().find((w) => w.id === g.id);
  const inCmp = compare.use().includes(g.id);
  settings.use();
  const det = useAsync(`detail${g.id}`, async () => {
    const s = await loadStaticDetail(g.id);
    if (s?.hist?.length) return s; // 精细档静态详情（评价历史齐全）直接用，不再多发请求
    const [item, hist, news, ach] = await Promise.all([live<D>(g.id, "item"), live<{ hist: D["hist"] }>(g.id, "histogram"), live<{ news: D["news"] }>(g.id, "news"), live<{ ach: number[] }>(g.id, "achievements")]);
    const base = (s ?? { desc: "", dev: [], pub: [], shots: [], hero: "", langs: [], ...item, ...hist, ...news, ...ach }) as D;
    if ((base.desc || base.shots?.length) && base.hist?.length) return base;
    // 静态文件 / 数据库都没有的字段（如长尾游戏的简介与截图），直接向 Steam 商店接口实时取
    const liveD = await loadLiveDetail(g.id);
    if (!liveD) return s || item || hist ? base : null;
    return {
      desc: base.desc || liveD.desc,
      dev: base.dev?.length ? base.dev : liveD.dev,
      pub: base.pub?.length ? base.pub : liveD.pub,
      shots: base.shots?.length ? base.shots : liveD.shots,
      langs: base.langs?.length ? base.langs : liveD.langs,
      hero: base.hero || liveD.hero,
      hist: base.hist?.length ? base.hist : liveD.hist,
      news: base.news?.length ? base.news : liveD.news,
      ach: base.ach?.length ? base.ach : liveD.ach,
    };
  });
  const hist = useAsync(`hist${g.id}`, () => appHistory(g.id));
  const now = useAsync(`now${g.id}`, async () => (await live<{ players: number; ts: number }>(g.id, "players")) ?? (await loadLivePlayers(g.id)));
  const [shot, setShot] = useState<number | null>(null);
  const d = det.data;
  const h = hist.data;
  const players = now.data?.players ?? g.players;
  const pts = h?.players ?? [];
  const merged = now.data && (!pts.length || now.data.ts > pts[pts.length - 1][0]) ? [...pts, [now.data.ts, now.data.players] as [number, number]] : pts;
  const rank = data.meta.concurrent.find((r) => r[0] === g.id);
  const peak24 = Math.max(rank?.[2] ?? -1, ...merged.filter((p) => p[0] > Date.now() / 1000 - 86400).map((p) => p[1]), players);
  const peakAll = Math.max(peak24, ...(h?.daily.map((x) => x[2]) ?? []), ...merged.map((p) => p[1]));
  const prices = h?.price ?? [];
  const minPrice = prices.length ? Math.min(...prices.map((p) => p[1])) : null;
  const maxPrice = prices.length ? Math.max(...prices.map((p) => p[1]), g.original) : null;
  const firstPrice = prices[0]?.[0];
  const enough = prices.length > 1 && Date.now() / 1000 - firstPrice! > 30 * 86400 && maxPrice! > minPrice!;
  const pos = enough && g.price >= 0 ? (g.price - minPrice!) / (maxPrice! - minPrice!) : null;
  const verdict = g.flags & F.free ? "免费游戏，直接开玩" : g.flags & F.soon ? "尚未发售，可先关注" : g.price < 0 ? "国区暂无法购买"
    : pos !== null ? (pos <= 0.05 ? "处于本站记录最低价，可以入手" : pos <= 0.35 ? "价格不错" : pos <= 0.7 ? "价格中等" : "处于高位，建议再等等")
    : g.discount >= 50 ? `半价以下（-${g.discount}%），力度较大` : g.discount > 0 ? `打折中（-${g.discount}%）` : "原价中，可关注等待折扣";

  const trend = completeHist(d?.hist).slice(-36);
  const rate = trend.map((r) => [r[0], r[1] + r[2] ? (r[1] / (r[1] + r[2])) * 100 : 0] as [number, number]).filter((p) => p[1] > 0);
  const recent = (d?.hist ?? []).slice(-3).reduce((a, r) => [a[0] + r[1], a[1] + r[2]], [0, 0]);
  const recentPct = recent[0] + recent[1] >= 10 ? Math.round((recent[0] / (recent[0] + recent[1])) * 100) : null;
  const markers = (d?.news ?? []).map((n) => [n[0], n[1]] as [number, string]);
  const sim = useMemo(() => similar(g, 8), [g.id, data.games.length]);
  const hero = d?.hero ? (d.hero.startsWith("http") ? d.hero : asset(g.id, d.hero)) : imageChain(g, "hero")[0];
  const names = g.tags.map((t) => [t, data.meta.tags[t]] as const).filter((x) => x[1]);

  return (
    <>
      <button className="flex items-center gap-1 text-xs text-mute hover:text-fg" onClick={() => (history.length > 1 ? history.back() : (location.hash = "/rank"))}><ILeft size={14} />返回</button>
      <div className="card relative overflow-hidden">
        <div className="absolute inset-0 scale-110 bg-cover bg-center opacity-25 blur-2xl" style={{ backgroundImage: `url("${hero}")` }} aria-hidden />
        <div className="relative grid gap-4 p-4 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)_300px]">
          <GameImage g={g} className="aspect-[460/215] w-full self-start !rounded-lg" />
          <div className="min-w-0 space-y-2">
            <h1 className="text-2xl font-semibold leading-tight">{g.name}</h1>
            <div className="text-xs text-mute">{d?.dev.join("、") || "开发商 —"}{d?.pub.length ? ` · 发行：${d.pub.join("、")}` : ""} · {g.flags & F.soon ? "即将发售" : `${dateOfDay(g.day)} 发售`}</div>
            <div className="flex flex-wrap gap-1">{names.map(([t, n]) => <a key={t} className="chip !h-6 bg-surface/60" href={`#/library?tag=${t}`}>{n}</a>)}</div>
            <div className="flex flex-wrap gap-x-3 text-xs text-mute">
              {[[g.flags & F.win, "Windows"], [g.flags & F.mac, "macOS"], [g.flags & F.linux, "Linux"], [g.flags & F.pad, "手柄"], [g.flags & F.vr, "VR"]].filter((x) => x[0]).map((x) => <span key={x[1]}>{x[1]}</span>)}
              <span>Steam Deck：{DECK[deckOf(g)]}</span>
              <span>{g.flags & F.cnAudio ? "中文配音" : g.flags & F.cnUI ? "支持简中" : "无简中"}</span>
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              <button className="btn" onClick={() => toggleWatch(g.id, g.price)}>{watch ? <IWatched className="text-accent" /> : <IWatch />}{watch ? "已关注" : "关注"}</button>
              <button className="btn" onClick={() => toggleCompare(g.id)}><ICompare />{inCmp ? "移出对比" : "对比"}</button>
              <ShareButton />
            </div>
          </div>
          <div className="rounded-xl border border-line bg-surface/85 p-4 backdrop-blur">
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-semibold">{g.flags & F.soon ? "未发售" : yuan(g.price)}</span>
              {g.discount > 0 && <><span className="rounded bg-up/15 px-1.5 text-sm font-semibold text-up">-{g.discount}%</span><s className="text-faint">{yuan(g.original)}</s></>}
            </div>
            {g.discountEnd > Date.now() / 1000 && <div className="text-xs text-mute">优惠至 {dateOf(g.discountEnd)}</div>}
            {pos !== null ? (
              <div className="mt-3">
                <div className="relative h-1.5 rounded-full bg-raise"><i className="absolute -top-1 h-3.5 w-3.5 -translate-x-1/2 rounded-full border-2 border-surface bg-accent" style={{ left: `${pos * 100}%` }} /></div>
                <div className="mt-1 flex justify-between text-[11px] text-faint"><span>记录最低 {yuan(minPrice!)}</span><span>最高 {yuan(maxPrice!)}</span></div>
              </div>
            ) : g.price > 0 && <div className="mt-2 text-xs text-faint">价格位置：记录积累中{firstPrice ? `（自 ${dateOf(firstPrice)} 起）` : ""}</div>}
            <div className="my-3 text-sm font-semibold text-accent">{verdict}</div>
            <a className="btn btn-primary w-full" href={`https://store.steampowered.com/app/${g.id}`} target="_blank" rel="noreferrer">前往 Steam <IExternal /></a>
            {g.price > 0 && (
              <form className="mt-2 flex gap-2" onSubmit={(e) => {
                e.preventDefault();
                const v = Number(new FormData(e.currentTarget).get("t"));
                if (!(v > 0)) return toast("请输入大于 0 的目标价");
                watchlist.set([...watchlist.get().filter((w) => w.id !== g.id), { id: g.id, at: watch?.at ?? Date.now(), price: watch?.price ?? g.price, target: Math.round(v * 100) }]);
                toast("目标价已保存，打开网站时提示");
              }}>
                <input name="t" type="number" step="0.01" min="0" className="field min-w-0 flex-1" placeholder="目标价 ¥" defaultValue={watch?.target ? watch.target / 100 : ""} />
                <button className="btn">提醒我</button>
              </form>
            )}
          </div>
        </div>
      </div>

      <div className="card grid grid-cols-2 divide-line md:grid-cols-3 md:divide-x xl:grid-cols-6">
        <Stat label="当前在线" value={num(players)} sub={now.data ? `实时 · ${ago(now.data.ts)}` : players >= 0 ? `目录采集 ${ago(data.meta.updatedAt)}` : "暂无"} />
        <Stat label="24 小时峰值" value={num(peak24)} sub={rank ? "来自 Steam 热门榜" : "基于已采集样本"} />
        <Stat label="本站记录峰值" value={num(peakAll)} sub={h?.daily.length ? "从开始采集起算" : "历史积累中"} />
        <Stat label="好评率" value={g.pct < 0 ? "—" : `${g.pct}%`} sub={g.count ? `${num(g.count)} 评测 · 修正 ${Math.round(g.wilson * 100)}` : "暂无评测"} />
        <Stat label="中文区好评" value={g.cnPct < 0 ? "—" : `${g.cnPct}%`} sub={g.cnCount ? `${num(g.cnCount)} 条简中评测${g.cnPct - g.pct >= 5 ? " · 高于全球" : g.pct - g.cnPct >= 5 ? " · 低于全球" : ""}` : "暂无"} />
        <Stat label="近 3 个月好评" value={recentPct === null ? "—" : `${recentPct}%`} sub={recentPct === null || g.pct < 0 ? "样本不足" : recentPct - g.pct >= 4 ? "评价回暖" : g.pct - recentPct >= 4 ? "评价下滑" : "保持稳定"} />
      </div>

      <Tabs<Tab> items={[["overview", "概览"], ["players", "玩家数据"], ["price", "价格"], ["reviews", "评价"], ["news", "动态与成就"]]} value={tab} onChange={(t) => setQuery({ tab: t })} />
      {det.loading && tab !== "players" && tab !== "price" && <Skeleton h={220} />}

      {tab === "overview" && !det.loading && (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
          <div className="min-w-0 space-y-4">
            <Section title="简介" icon={<IInfo />}>
              {d?.desc ? <p className="whitespace-pre-line leading-7 text-mute">{d.desc}</p> : <p className="text-mute">这次没能取到该游戏的简介与截图（Steam 接口暂时不可用时可刷新重试，或执行 <a className="text-accent" href="#/setup">02_collector.sql</a> 启用数据库实时查询）。其余内容可在 <a className="text-accent" href={`https://store.steampowered.com/app/${g.id}`} target="_blank" rel="noreferrer">Steam 商店页</a> 查看。</p>}
              {!!d?.shots.length && (
                <div className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-4">
                  {d.shots.slice(0, 8).map((s, i) => {
                    return <button key={s} onClick={() => setShot(i)} aria-label={`截图 ${i + 1}`}><ShotImage path={s} alt={`${g.name} 截图 ${i + 1}`} /></button>;
                  })}
                </div>
              )}
            </Section>
            <Section title="相似游戏" icon={<IThumb />} info="按共同标签、口碑与价格带排序">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {sim.map((s) => <GameCard key={s.g.id} g={s.g} sub={<span className="truncate">同为 {s.common.slice(0, 2).map((t) => data.meta.tags[t]).filter(Boolean).join("、")}{s.near ? " · 价位接近" : ""}</span>} />)}
              </div>
            </Section>
          </div>
          <Section title="语言支持" className="self-start">
            {d?.langs.length ? (
              <div className="max-h-96 overflow-auto">
                <table className="w-full text-xs"><thead className="text-mute"><tr><th className="text-left">语言</th><th>界面</th><th>配音</th><th>字幕</th></tr></thead>
                  <tbody>{[...d.langs].sort((a, b) => +(b[0] === 6 || b[0] === 7) - +(a[0] === 6 || a[0] === 7)).map((l) => (
                    <tr key={l[0]} className="border-t border-line"><td className="py-1.5">{LANG[l[0]] ?? `语言 ${l[0]}`}</td>{[l[1], l[2], l[3]].map((v, i) => <td key={i} className="text-center">{v ? "✓" : "—"}</td>)}</tr>
                  ))}</tbody></table>
              </div>
            ) : <p className="text-xs text-mute">暂无语言明细。</p>}
          </Section>
        </div>
      )}

      {tab === "players" && (
        <>
          <Section title="在线人数" icon={<IPeople />} info="采集开始后持续累积；菱形为官方更新公告">
            {hist.loading ? <Skeleton h={260} /> : <LineChart name={`players-${g.id}`} series={[{ name: "在线", data: merged }]} height={260} ranges markers={markers} />}
          </Section>
          <div className="grid gap-4 lg:grid-cols-2">
            <Section title="活跃时段（北京时间）" icon={<IHistory />}>
              {h?.weekhour.length ? <WeekHour data={h.weekhour} /> : <Empty title="数据积累中" hint="采集几天后会显示一周各时段的活跃规律。" />}
            </Section>
            <Section title="日均与峰值" icon={<IHistory />}>
              <LineChart name={`daily-${g.id}`} height={180} series={[{ name: "峰值", data: (h?.daily ?? []).map((x) => [x[0], x[2]]) }, { name: "日均", data: (h?.daily ?? []).map((x) => [x[0], x[1]]) }]} />
            </Section>
          </div>
        </>
      )}

      {tab === "price" && (
        <div className="grid gap-4 xl:grid-cols-2">
          <Section title="价格历史（国区）" icon={<ITag />} info="本站记录，仅在价格变化时写入">
            <LineChart name={`price-${g.id}`} step format={(v) => `¥${Math.round(v)}`} height={240}
              series={[{ name: "价格", data: prices.length ? [...prices.map((p) => [p[0], p[1] / 100] as [number, number]), [Math.floor(Date.now() / 1000), g.price / 100]] : [] }]} />
            {prices.length > 0 && <p className="mt-2 text-xs text-mute">自 {dateOf(firstPrice!)} 起记录到 {prices.filter((p) => p[2] > 0).length} 次折扣，记录最低 {yuan(minPrice!)}。</p>}
          </Section>
          <Section title="地区价差" icon={<ITag />}><Regions g={g} /></Section>
        </div>
      )}

      {tab === "reviews" && !det.loading && (
        trend.length ? (
          <div className="grid gap-4 xl:grid-cols-2">
            <Section title="好评率走势" icon={<IThumb />} info="Steam 官方评测直方图，按月（新游按周或日）">
              <LineChart name={`rate-${g.id}`} series={[{ name: "好评率", data: rate }]} format={(v) => `${Math.round(v)}%`} height={240} />
            </Section>
            <Section title="评测数量（好评 / 差评）" icon={<IThumb />}>
              <Bars height={240} data={trend.map((r) => ({ label: new Date(r[0] * 1000).toISOString().slice(2, 7), value: r[1], down: r[2], color: "var(--up)" }))} />
            </Section>
          </div>
        ) : <div className="card"><Empty title="暂无评价历史" hint="没有评测，或需要先执行 02_collector.sql 开启实时查询。" /></div>
      )}

      {tab === "news" && !det.loading && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Section title="更新与公告" icon={<IHistory />}>
            {d?.news?.length ? (
              <ul className="space-y-0">
                {d.news.map((n) => (
                  <li key={n[2]} className="relative border-l border-line pb-3 pl-4">
                    <i className="absolute -left-[3.5px] top-1.5 h-1.5 w-1.5 rounded-full bg-accent" />
                    <div className="text-xs text-faint">{dateOf(n[0])}</div>
                    <a href={encodeURI(n[2])} target="_blank" rel="noreferrer" className="hover:text-accent">{n[1]}</a>
                  </li>
                ))}
              </ul>
            ) : <Empty title="暂无公告" />}
          </Section>
          <Section title="全球成就达成率" icon={<IThumb />}>
            {d?.ach?.length ? (
              <>
                <Bars height={140} format={(v) => `${v} 个成就`} data={Array.from({ length: 10 }, (_, i) => ({ label: `${i * 10}%`, value: d.ach!.filter((a) => Math.min(9, Math.floor(a / 10)) === i).length }))} />
                <div className={cn("mt-3 grid grid-cols-3 gap-2 text-center")}>
                  {[["成就总数", d.ach.length], ["最易达成", `${Math.max(...d.ach)}%`], ["最稀有", `${Math.min(...d.ach)}%`]].map(([l, v]) => <div key={l} className="rounded-lg bg-raise p-2"><div className="text-xs text-mute">{l}</div><b>{v}</b></div>)}
                </div>
              </>
            ) : <Empty title="没有成就数据" />}
          </Section>
        </div>
      )}
      {shot !== null && d && <Lightbox shots={d.shots.slice(0, 8).map(shotChain)} start={shot} close={() => setShot(null)} />}
    </>
  );
}
