import { useEffect, useMemo, useState } from "react";
import { BarList, Bars, ChartCard, Donut, Radar, Spark, TimeChart, WeekHeat } from "../components/charts";
import { IBell, ICompare, IExternal, ILeft, IBookmark, IBookmarked, IShare, ICheck, IPeople, ITag, IThumb, IHistory, IGlobe, IClose } from "../components/icons";
import { Btn, Card, Chip, Empty, GameCard, GameImage, Hint, IconBtn, LowBadge, PriceTag, Seg, Stat, Tabs, isLow, cx } from "../components/ui";
import { asset, similar, storeUrl, tagName, useData } from "../lib/data";
import { date, dateTime, full, monthLabel, num, pct, shortDate, yuan } from "../lib/format";
import { setQuery, useRoute } from "../lib/router";
import { useStore } from "../lib/store";
import { supabase } from "../lib/supabase";
import type { G } from "../lib/types";

type Tab = "overview" | "players" | "price" | "reviews" | "news";
const CURRENCY: Record<string, [string, string]> = { US: ["美国", "USD"], JP: ["日本", "JPY"], RU: ["俄罗斯", "RUB"], BR: ["巴西", "BRL"], IN: ["印度", "INR"], UA: ["乌克兰", "UAH"], KZ: ["哈萨克斯坦", "KZT"], HK: ["中国香港", "HKD"] };

/** 从 Supabase 读取长期历史；不可用时只用快照里的数据 */
function useHistory(g: G, hours: number) {
  const [remote, setRemote] = useState<[number, number][]>([]);
  const [week, setWeek] = useState<{ dow: number; hour: number; value: number }[]>([]);
  useEffect(() => {
    let alive = true;
    supabase.rpc("get_online_series", { p_appid: g.id, p_hours: hours }).then(({ data }) => {
      if (alive) setRemote(((data as { ts: string; players: number }[]) ?? []).map((r) => [Date.parse(r.ts) / 1000, r.players]));
    });
    supabase.rpc("get_weekhour", { p_appid: g.id }).then(({ data }) => {
      if (alive) setWeek(((data as { dow: number; hour: number; players: number }[]) ?? []).map((r) => ({ dow: r.dow, hour: r.hour, value: r.players })));
    });
    return () => { alive = false; };
  }, [g.id, hours]);
  return useMemo(() => {
    const m = new Map<number, number>([...remote, ...g.h]);
    const all = [...m].sort((a, b) => a[0] - b[0]);
    const end = all[all.length - 1]?.[0] ?? 0;
    const series = all.filter((p) => p[0] >= end - hours * 3600);
    let cells = week;
    if (!cells.length) {
      cells = g.h.map(([t, v]) => {
        const d = new Date((t + 8 * 3600) * 1000);
        return { dow: d.getUTCDay(), hour: d.getUTCHours(), value: v };
      });
    }
    return { series, cells };
  }, [remote, week, g, hours]);
}

function PriceBar({ g }: { g: G }) {
  if (!g.pr) return null;
  if (g.m.pos == null)
    return (
      <p className="rounded-lg bg-surface2 px-3 py-2 text-xs text-sub">
        价格记录积累中（自 {date(g.ph[0]?.[0])}）。记录满 30 天且出现过价格变化后显示历史位置。
        {g.pr[2] > 0 && <> 当前比原价省 <b className="text-ink">{yuan(g.pr[1] - g.pr[0])}</b>。</>}
      </p>
    );
  const p = g.m.pos;
  return (
    <div>
      <div className="relative h-1.5 rounded-full bg-surface2"><span className="absolute -top-1 size-3.5 -translate-x-1/2 rounded-full border-2 border-surface bg-accent" style={{ left: `${p * 100}%` }} /></div>
      <div className="mt-1.5 flex justify-between text-xs text-faint"><span>本站最低 {yuan(g.m.low)}</span><span>最高 {yuan(g.m.high)}</span></div>
      <p className="mt-1 text-sm">{p <= 0.05 ? "接近本站记录最低，可入手" : p < 0.35 ? "价格不错" : p < 0.7 ? "价格中等" : "建议再等等"}</p>
    </div>
  );
}

function BuyBox({ g }: { g: G }) {
  const s = useStore();
  const w = s.watch.find((x) => x.id === g.id);
  const [target, setTarget] = useState(w?.target ? String(w.target / 100) : "");
  return (
    <div className="space-y-3 rounded-xl border border-line bg-surface/90 p-4 backdrop-blur">
      <div className="flex items-center justify-between gap-2"><PriceTag g={g} big />{isLow(g) && <LowBadge />}</div>
      {g.pr && g.pr[3] > 0 && g.pr[2] > 0 && <p className="text-xs text-sub">优惠截止 {dateTime(g.pr[3])}</p>}
      <PriceBar g={g} />
      <a href={storeUrl(g.id)} target="_blank" rel="noreferrer" className="flex items-center justify-center gap-1.5 rounded-lg bg-accent py-2 font-semibold text-white hover:brightness-110">前往 Steam<IExternal size={14} /></a>
      {!g.free && (
        <form className="flex items-center gap-2 text-xs" onSubmit={(e) => {
          e.preventDefault();
          const v = Math.round(Number(target) * 100);
          if (!(v > 0)) return s.toast("请输入目标价");
          if (!w) s.toggleWatch(g.id, g.pr?.[0]);
          setTimeout(() => s.setTarget(g.id, v), 0);
          s.toast("目标价已设置，到价时在本站提示");
        }}>
          <span className="text-faint"><IBell size={14} /></span>
          <input type="number" min="0" step="0.01" value={target} onChange={(e) => setTarget(e.target.value)} placeholder="目标价（元）" aria-label="目标价" className="min-w-0 flex-1 rounded-lg border border-line bg-surface px-2 py-1" />
          <button type="submit" className="rounded-lg border border-line px-2 py-1 hover:bg-surface2">提醒我</button>
        </form>
      )}
    </div>
  );
}

export default function GamePage({ id }: { id: number }) {
  const data = useData();
  const g = data.byId.get(id);
  if (!g) return <Empty title="本站还没有追踪这款游戏" text={`AppID ${id}。登录后可在「我的」页面请求追踪。`} action={<a className="text-accent" href={storeUrl(id)} target="_blank" rel="noreferrer">在 Steam 查看</a>} />;
  return <Detail key={g.id} g={g} />;
}

function Detail({ g }: { g: G }) {
  const { games, cat } = useData();
  const s = useStore();
  const { query } = useRoute();
  const tab = (query.get("tab") as Tab) || "players";
  const [hours, setHours] = useState<"24" | "168" | "720" | "8760">("168");
  const [shot, setShot] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);
  const [events, setEvents] = useState(true);
  const { series, cells } = useHistory(g, Number(hours));
  const sim = useMemo(() => similar(games, g, 8), [games, g]);
  const markers = events ? (g.news ?? []).map((n) => ({ x: n[0], label: n[1] })) : [];

  useEffect(() => { document.title = `${g.n} - PlayPulse`; window.scrollTo(0, 0); return () => { document.title = "PlayPulse - Steam 数据站"; }; }, [g.n]);

  const mo = g.mo ?? [], dy = g.dy ?? [];
  const up30 = dy.reduce((a, d) => a + d[1], 0), all30 = dy.reduce((a, d) => a + d[1] + d[2], 0);
  const r30 = all30 >= 20 ? up30 / all30 : null;
  const trend = r30 != null && g.m.rate != null ? r30 - g.m.rate : null;
  const offs = g.ph.filter((p, i) => p[2] > 0 && (i === 0 || g.ph[i - 1][2] === 0));
  const regions = [{ code: "CN", name: "中国大陆", cny: g.pr?.[0] ?? 0 },
    ...Object.entries(g.reg).map(([code, v]) => ({ code, name: CURRENCY[code][0], cny: cat.fx?.r[CURRENCY[code][1]] ? v / cat.fx.r[CURRENCY[code][1]] : 0 }))].filter((r) => r.cny > 0).sort((a, b) => a.cny - b.cny);
  const priceSeries: [number, number][] = g.ph.length ? [...g.ph.map((p) => [p[0], p[1]] as [number, number]), ...(cat.at > g.ph[g.ph.length - 1][0] ? [[cat.at, g.pr?.[0] ?? g.ph[g.ph.length - 1][1]] as [number, number]] : [])] : [];

  const share = () => {
    navigator.clipboard?.writeText(location.href).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); s.toast("链接已复制"); }, () => s.toast("复制失败，请手动复制地址栏"));
  };
  const watched = s.isWatched(g.id);

  return (
    <>
      <button type="button" onClick={() => history.back()} className="flex items-center gap-1 text-xs text-sub hover:text-ink"><ILeft size={14} />返回</button>

      <section className="relative overflow-hidden rounded-xl border border-line">
        <div className="absolute inset-0 opacity-25"><GameImage g={g} kind="hero" eager className="h-full w-full" /></div>
        <div className="absolute inset-0" style={{ background: `linear-gradient(100deg, var(--surface) 25%, color-mix(in srgb, ${g.col ?? "var(--surface)"} 22%, transparent)), linear-gradient(0deg, var(--surface), transparent)` }} />
        <div className="relative grid gap-4 p-4 lg:grid-cols-[1fr_320px]">
          <div className="flex min-w-0 flex-col gap-4 sm:flex-row">
            <span className="shrink-0 self-start" style={{ viewTransitionName: "cover" }}><GameImage g={g} kind="header" eager className="aspect-[460/215] w-full max-w-72 rounded-lg shadow-xl" /></span>
            <div className="min-w-0">
              <h1 className="text-2xl font-semibold leading-tight sm:text-3xl">{g.n}</h1>
              {g.en && <p className="text-xs text-faint">{g.en}</p>}
              <p className="mt-2 text-xs text-sub">{[g.dev.join("、"), g.pub.join("、")].filter(Boolean).join(" · ")} · {g.soon ? "即将推出" : date(g.rel) + " 发售"}</p>
              <div className="mt-2 flex flex-wrap gap-1">{g.tags.slice(0, 8).map(([t]) => <a key={t} href={`#/discover?tags=${t}`}><Chip>{tagName(cat, t)}</Chip></a>)}</div>
              <div className="mt-2 flex flex-wrap gap-1">
                {[g.os & 1 && "Windows", g.os & 2 && "macOS", g.os & 4 && "SteamOS / Linux", ["", "Deck 不支持", "Deck 可玩", "Deck 已验证"][g.deck], ["", "部分手柄支持", "完整手柄支持"][g.ctl], g.coop && "合作游戏", ["无简中", "简中界面", "简中配音"][g.zh]].filter(Boolean).map((x) => <Chip key={String(x)}>{x}</Chip>)}
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <Btn onClick={() => s.toggleWatch(g.id, g.pr?.[0])}>{watched ? <IBookmarked size={14} /> : <IBookmark size={14} />}{watched ? "已关注" : "关注"}</Btn>
                <Btn onClick={() => s.toggleCompare(g.id)}><ICompare size={14} />{s.compare.includes(g.id) ? "移出对比" : "加入对比"}</Btn>
                <Btn onClick={share}>{copied ? <ICheck size={14} /> : <IShare size={14} />}分享</Btn>
              </div>
            </div>
          </div>
          <BuyBox g={g} />
        </div>
      </section>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="当前在线" value={full(g.ccu)} sub={g.m.chg24 != null ? `24H ${pct(g.m.chg24)}` : "24H 变化积累中"}>{g.h.length > 1 && <Spark data={g.h.map((p) => p[1])} w={120} />}</Stat>
        <Stat label="当日峰值" value={num(g.peak)} sub={g.r ? `在线排名第 ${g.r}` : "未进前 100"} hint="Steam 官方榜单提供，仅前 100 名游戏有此数据" />
        <Stat label="好评率" hint="Wilson 下界会修正小样本带来的虚高" value={g.m.rate != null ? <span className="flex items-center gap-2"><Donut value={g.m.rate} size={32} />{Math.round(g.m.rate * 100)}%</span> : "—"} sub={g.rv ? `修正 ${(g.m.wilson * 100).toFixed(1)} · ${num(g.rv[0])} 评价` : "暂无评价"} />
        <Stat label="近 30 天好评" value={r30 != null ? Math.round(r30 * 100) + "%" : "—"} sub={trend == null ? "样本不足" : trend > 0.03 ? <span className="text-up">评价回暖</span> : trend < -0.03 ? <span className="text-down">评价下滑</span> : "与总体持平"} />
        <Stat label="拥有者（估算）" value={g.own ? num(g.own[0]) + "+" : "—"} sub={g.own ? `上限 ${num(g.own[1])} · SteamSpy` : "暂无估算"} />
        <Stat label="值得入手分" value={g.m.worth} sub={g.m.stage} hint="好评 40% + 价格 35% + 热度趋势 25%。价格历史不足时按折扣力度估计。" />
      </div>

      <Tabs value={tab} onChange={(t) => setQuery(`/game/${g.id}`, { tab: t })} items={[{ id: "players", label: "玩家数据" }, { id: "price", label: "价格" }, { id: "reviews", label: "评价" }, { id: "overview", label: "概览" }, { id: "news", label: "动态与成就" }]} />

      {tab === "players" && (
        <>
          <ChartCard name={`online-${g.id}`} title="在线人数" icon={<IPeople size={16} />} table={[["时间", "在线"], ...series.map((p) => [dateTime(p[0]), p[1]])]}
            extra={<><Chip active={events} onClick={() => setEvents(!events)}>更新事件</Chip><Seg value={hours} onChange={setHours} items={[{ id: "24", label: "24H" }, { id: "168", label: "7D" }, { id: "720", label: "30D" }, { id: "8760", label: "1Y" }]} /></>}>
            <TimeChart height={300} series={[{ name: "在线人数", data: series }]} xFormat={Number(hours) > 168 ? shortDate : dateTime} markers={markers} />
          </ChartCard>
          <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
            <Card title="活跃时段（北京时间）" icon={<IHistory size={16} />} extra={<span className="text-xs text-faint">越亮人越多，空格为暂无采样</span>}><WeekHeat cells={cells} /></Card>
            <Card title="综合画像" extra={<Hint text="均为追踪游戏内的相对分数（0-100）。活跃度 = 近 30 天评价占总评价比例；生命周期综合发售时长与趋势。" />}>
              <Radar axes={["热度", "口碑", "性价比", "活跃度", "生命周期"]} series={[{ name: g.n, values: [g.m.heat, g.m.quality, g.m.value, g.m.activity, g.m.life] }]} />
              {g.play && g.play[0] > 0 && <p className="mt-2 text-center text-xs text-sub">游玩时长（SteamSpy 估算）：平均 {(g.play[0] / 60).toFixed(1)} 小时 · 中位 {(g.play[1] / 60).toFixed(1)} 小时</p>}
            </Card>
          </div>
        </>
      )}

      {tab === "price" && (
        <>
          <ChartCard name={`price-${g.id}`} title="价格历史（中国区）" icon={<ITag size={16} />} table={[["时间", "价格(元)"], ...priceSeries.map((p) => [dateTime(p[0]), p[1] / 100])]}>
            {g.free ? <Empty title="免费游戏" /> : <TimeChart step zero height={220} series={[{ name: "价格", data: priceSeries }]} format={(v) => yuan(Math.round(v))} xFormat={dateTime} />}
            <p className="mt-2 text-xs text-faint">{offs.length >= 2 ? `已记录打折 ${offs.length} 次，平均间隔 ${Math.round((offs[offs.length - 1][0] - offs[0][0]) / 86400 / (offs.length - 1))} 天` : `自 ${date(g.ph[0]?.[0] ?? cat.start)} 起记录价格变化，打折规律会随记录增加而出现。`}</p>
          </ChartCard>
          <Card title="地区价差" icon={<IGlobe size={16} />} extra={<span className="text-xs text-faint">按 {date(cat.fx?.at)} 汇率折合人民币，仅供参考</span>}>
            {regions.length > 1 ? <BarList format={(v) => yuan(Math.round(v))} items={regions.map((r, i) => ({ key: r.code, label: r.name + (i === 0 ? "（最低）" : ""), value: r.cny, color: i === 0 ? "var(--gold)" : r.code === "CN" ? "var(--accent)" : "var(--faint)" }))} /> : <Empty title="没有地区价格" text="免费或未发售游戏没有价格。" />}
          </Card>
        </>
      )}

      {tab === "reviews" && (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Stat label="全球总体" value={g.rv ? g.rv[1] + "%" : "—"} sub={g.rv ? full(g.rv[0]) + " 条" : ""} />
            <Stat label="简体中文区" value={g.cn && g.cn[0] ? g.cn[1] + "%" : "—"} sub={g.cn ? full(g.cn[0]) + " 条" : "无数据"} />
            <Stat label="近 30 天" value={r30 != null ? Math.round(r30 * 100) + "%" : "—"} sub={full(all30) + " 条"} />
          </div>
          <ChartCard name={`rate-${g.id}`} title="每月好评率走势" icon={<IThumb size={16} />} table={[["月份", "好评", "差评"], ...mo.map((m) => [monthLabel(m[0]), m[1], m[2]])]}>
            <TimeChart series={[{ name: "当月好评率", data: mo.filter((m) => m[1] + m[2] >= 10).map((m) => [m[0], (m[1] / (m[1] + m[2])) * 100]) }]} format={(v) => Math.round(v) + "%"} xFormat={monthLabel} />
          </ChartCard>
          <div className="grid gap-4 xl:grid-cols-2">
            <ChartCard name={`monthly-${g.id}`} title="每月评价数量">
              <Bars data={mo.map((m) => ({ label: monthLabel(m[0]), values: [m[1], m[2]] }))} labels={[{ name: "好评", color: "var(--accent)" }, { name: "差评", color: "var(--down)" }]} />
            </ChartCard>
            <ChartCard name={`daily-${g.id}`} title="近 30 天每日评价">
              <Bars data={dy.map((m) => ({ label: shortDate(m[0]), values: [m[1], m[2]] }))} labels={[{ name: "好评", color: "var(--accent)" }, { name: "差评", color: "var(--down)" }]} />
            </ChartCard>
          </div>
        </>
      )}

      {tab === "overview" && (
        <Card title="简介">
          <p className="max-w-3xl leading-relaxed text-sub">{g.desc || "暂无简介"}</p>
          <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {g.shots.map((f, i) => <button key={f} type="button" onClick={() => setShot(i)} className="overflow-hidden rounded-lg bg-surface2"><img src={asset(f.replace(".jpg", ".600x338.jpg"))} alt={`${g.n} 截图 ${i + 1}`} loading="lazy" className="aspect-video w-full object-cover transition-transform hover:scale-105" onError={(e) => { const t = e.currentTarget; if (t.src.includes(".600x338")) t.src = asset(f); else t.style.visibility = "hidden"; }} /></button>)}
          </div>
        </Card>
      )}

      {tab === "news" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title="官方公告与更新" icon={<IHistory size={16} />}>
            {g.news?.length ? <ol className="border-l border-line pl-4">{g.news.map((n) => (
              <li key={n[2]} className="relative pb-4 last:pb-0">
                <span className="absolute -left-[21px] top-1.5 size-2 rounded-full bg-accent" />
                <div className="text-xs text-faint">{date(n[0])}</div>
                <a href={`https://store.steampowered.com/news/app/${g.id}/view/${n[2]}`} target="_blank" rel="noreferrer" className="hover:text-accent">{n[1]}</a>
              </li>))}</ol> : <Empty title="暂无公告" />}
          </Card>
          <Card title="成就达成率分布">
            {g.ach ? <><Bars data={g.ach.map((v, i) => ({ label: `${i * 10}%`, values: [v] }))} labels={[{ name: "成就数量", color: "var(--accent)" }]} />
              <p className="mt-2 text-xs text-sub">共 {g.ach.reduce((a, b) => a + b, 0)} 个成就，达成率低于 10% 的稀有成就有 {g.ach[0]} 个。</p></> : <Empty title="没有成就数据" />}
          </Card>
        </div>
      )}

      <Card title="相似游戏" extra={<span className="text-xs text-faint">按共同标签、口碑与价格带匹配</span>}>
        {sim.length ? <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{sim.map((x) => (
          <GameCard key={x.g.id} g={x.g} note={"同为 " + x.common.slice(0, 3).map((t) => tagName(cat, t)).join(" · ")} />
        ))}</div> : <Empty title="没有找到足够相似的游戏" />}
      </Card>

      {shot != null && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/85 p-4" onClick={() => setShot(null)}>
          <img src={asset(g.shots[shot])} alt="" className={cx("max-h-[85vh] max-w-full rounded-lg")} onClick={(e) => { e.stopPropagation(); setShot((shot + 1) % g.shots.length); }} />
          <IconBtn label="关闭" className="absolute right-4 top-4 bg-surface" onClick={() => setShot(null)}><IClose size={16} /></IconBtn>
        </div>
      )}
    </>
  );
}
