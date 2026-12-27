import { X } from "lucide-react";
import { useMemo, useState } from "react";
import { PALETTE, Radar, TimeChart, type Pt } from "../components/charts";
import { Empty, Img, Panel, Price, Score } from "../components/ui";
import { appHistory, live, useAsync } from "../lib/cloud";
import { DECK, F, completeHist, deckOf, loadStaticDetail, search, useData, type Game } from "../lib/data";
import { useBoard } from "../lib/hooks";
import { MAX_COMPARE, compare, sets, toggleCompare } from "../lib/user";
import { clamp, dateOfDay, num, share, toast, useRoute, yuan } from "../lib/util";

export default function Compare() {
  const data = useData();
  const route = useRoute();
  const stored = compare.use();
  const saved = sets.use();
  const shared = [...new Set((route.q.get("ids") ?? "").split(",").map(Number).filter((n) => Number.isFinite(n) && n > 0))];
  const ids = [...new Set(shared.length ? shared : stored)].slice(0, MAX_COMPARE);
  const games = ids.map((id) => data.byId.get(id)).filter((g): g is Game => !!g);
  const [q, setQ] = useState("");
  const hits = useMemo(() => (q.trim() ? search(q, 6) : []), [q, data.games.length]);
  const { ranks } = useBoard(168);
  const hist = useAsync(`cmp-${games.map((g) => g.id)}`, () => Promise.all(games.map(async (g) => (await live<{ hist: [number, number, number][] }>(g.id, "histogram"))?.hist ?? (await loadStaticDetail(g.id))?.hist ?? [])));
  // 云端 30 天历史（在线/价格）：选了至少 2 款就自动读取，没配置数据库时安静地为空
  const cloud = useAsync(games.length >= 2 ? `cmpcloud-${games.map((g) => g.id).join("-")}` : null, () =>
    Promise.all(games.map((g) => appHistory(g.id).catch(() => null))),
  );
  const cloudHas = !!cloud.data?.some((c) => c && (c.players.length > 1 || c.price.length > 1));
  const bestValue = games.length >= 2 ? [...games].sort((a, b) => b.value - a.value)[0] : null;
  const cheapest = games.length >= 2 ? games.filter((g) => g.price > 0).sort((a, b) => a.price - b.price)[0] : null;

  const add = (id: number) => {
    if (shared.length) { compare.set(shared); location.hash = "#/compare"; }
    if (!compare.get().includes(id)) toggleCompare(id);
    setQ("");
  };
  const metrics: [string, (g: Game) => number, (v: number) => string, "high" | "low"][] = [
    ["好评率", (g) => g.pct, (v) => (v < 0 ? "—" : `${v}%`), "high"],
    ["评测数", (g) => g.count, num, "high"],
    ["中文好评率", (g) => (g.cnCount ? g.cnPct : -1), (v) => (v < 0 ? "—" : `${v}%`), "high"],
    ["在线人数", (g) => ranks.find((r) => r.g.id === g.id)?.now ?? g.players, num, "high"],
    ["现价", (g) => g.price, yuan, "low"],
    ["折扣", (g) => g.discount, (v) => (v ? `-${v}%` : "无"), "high"],
    ["入手分", (g) => g.value, (v) => String(v), "high"],
  ];
  // 雷达：每项按本次对比里的最大值归一化，只用来比较相对强弱
  const axes: { label: string; get: (g: Game) => number }[] = [
    { label: "口碑", get: (g) => Math.max(0, g.pct) },
    { label: "评测量", get: (g) => Math.log10(g.count + 1) },
    { label: "在线", get: (g) => Math.log10(Math.max(1, ranks.find((r) => r.g.id === g.id)?.now ?? g.players)) },
    { label: "中文", get: (g) => Math.max(0, g.cnPct) },
    { label: "折扣", get: (g) => g.discount },
    { label: "性价比", get: (g) => (g.price <= 0 ? 70 : clamp(100 - g.price / 150, 5, 100)) },
  ];
  const radar = games.map((g, i) => ({
    name: g.name,
    color: PALETTE[i],
    values: axes.map((a) => {
      const max = Math.max(1, ...games.map((x) => a.get(x)).filter((v) => Number.isFinite(v)));
      return Math.max(4, Math.round((a.get(g) / max) * 100));
    }),
  }));

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="m-0 text-[20px] font-extrabold">对比</h1>
        <div className="relative">
          <input className="input w-64" placeholder="添加游戏…" value={q} onChange={(e) => setQ(e.target.value)} />
          {hits.length > 0 && <div className="panel absolute left-0 top-10 z-30 w-80 p-1 shadow-2xl">{hits.map((g) => <button key={g.id} className="row flex w-full items-center gap-2 border-0 bg-transparent p-1 text-left" onClick={() => add(g.id)}><Img g={g} className="h-9 w-20 rounded" /><span className="truncate">{g.name}</span></button>)}</div>}
        </div>
        {games.length > 1 && (
          <span className="ml-auto flex gap-2">
            <button className="btn" onClick={() => { history.replaceState(null, "", `#/compare?ids=${ids.join(",")}`); void share({ title: "游戏对比" }); }}>分享对比</button>
            <button className="btn" onClick={() => { const name = games.map((g) => g.name.slice(0, 6)).join(" vs "); sets.set((l) => [{ name, ids, at: Date.now() }, ...l.filter((x) => x.name !== name)].slice(0, 10)); toast("已保存对比组"); }}>保存组合</button>
          </span>
        )}
      </div>
      {saved.length > 0 && <div className="flex flex-wrap gap-1.5">{saved.map((s) => <span key={s.name} className="tag gap-1.5"><button className="border-0 bg-transparent p-0" onClick={() => { compare.set(s.ids); location.hash = "#/compare"; }}>{s.name}</button><button className="border-0 bg-transparent p-0 text-faint" aria-label="删除" onClick={() => sets.set((l) => l.filter((x) => x.name !== s.name))}>×</button></span>)}</div>}

      {!games.length ? <Empty title="还没有要对比的游戏">在上方搜索添加，或在任意游戏卡片上点对比按钮，最多 {MAX_COMPARE} 款。</Empty> : (
        <>
          {bestValue && (
            <p className="m-0 text-[13px] text-mute">
              一句话：综合入手分看 <span className="font-bold text-fg">{bestValue.name}</span>（{bestValue.value}）最占优{cheapest ? <>；付费游戏里 <span className="font-bold text-fg">{cheapest.name}</span> 最便宜（{yuan(cheapest.price)}）</> : null}。
            </p>
          )}
          <div className="panel overflow-x-auto p-3">
            <div className="grid gap-x-3" style={{ gridTemplateColumns: `90px repeat(${games.length}, minmax(180px, 1fr))` }}>
              <span />
              {games.map((g, i) => (
                <div key={g.id} className="relative min-w-0 border-t-4 pt-2" style={{ borderColor: PALETTE[i] }}>
                  <a href={`#/game/${g.id}`}><Img g={g} className="aspect-[616/353] w-full rounded-lg" /><div className="mt-1.5 truncate text-[15px] font-bold">{g.name}</div></a>
                  <button className="btn btn-sm absolute right-1 top-3 !px-1.5" aria-label="移除" onClick={() => { if (shared.length) { compare.set(shared.filter((x) => x !== g.id)); location.hash = "#/compare"; } else toggleCompare(g.id); }}><X size={13} /></button>
                  <div className="flex justify-between text-[13px]"><Score g={g} /><Price g={g} /></div>
                </div>
              ))}
              {metrics.map(([label, get, fmt, dir]) => {
                const vals = games.map(get);
                const valid = vals.filter((v) => v >= 0);
                const best = dir === "high" ? Math.max(...valid) : Math.min(...valid);
                const max = Math.max(1, ...valid);
                return (
                  <div key={label} className="contents">
                    <span className="border-t border-line py-2 text-mute">{label}</span>
                    {vals.map((v, i) => (
                      <div key={games[i].id} className="border-t border-line py-2">
                        <b className="num text-[18px]" style={{ color: v === best && games.length > 1 ? "var(--accent)" : undefined }}>{fmt(v)}</b>
                        <div className="mt-1 h-1.5 rounded-full bg-raise"><div className="h-full rounded-full transition-all duration-700" style={{ width: `${(Math.max(0, v) / max) * 100}%`, background: PALETTE[i] }} /></div>
                      </div>
                    ))}
                  </div>
                );
              })}
              {([["发售日", (g: Game) => (g.flags & F.soon ? "未发售" : dateOfDay(g.day))], ["中文", (g: Game) => (g.flags & F.cnAudio ? "界面 + 配音" : g.flags & F.cnUI ? "界面 / 字幕" : "无")], ["Deck", (g: Game) => DECK[deckOf(g)]], ["类型", (g: Game) => g.tags.map((t) => data.meta.tags[t]).filter(Boolean).join("、")]] as const).map(([label, f]) => (
                <div key={label} className="contents"><span className="border-t border-line py-2 text-mute">{label}</span>{games.map((g) => <span key={g.id} className="border-t border-line py-2 text-[13.5px]">{f(g)}</span>)}</div>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-1 gap-2.5 xl:grid-cols-3">
            <Panel title="六维相对强弱" extra={<span className="text-[12px] text-faint">归一化后比较</span>}>
              <Radar axes={axes.map((a) => a.label)} series={radar} height={280} />
            </Panel>
            <Panel title="近 7 天在线人数"><TimeChart height={230} series={games.map((g, i) => ({ name: g.name, color: PALETTE[i], data: ranks.find((r) => r.g.id === g.id)?.series ?? [] }))} legend /></Panel>
            <Panel title="评测增长（每期新增）"><TimeChart height={230} series={games.map((g, i) => ({ name: g.name, color: PALETTE[i], data: completeHist(hist.data?.[i]).slice(-24).map((r) => [r[0], r[1] + r[2]] as Pt) }))} legend /></Panel>
          </div>
          {cloudHas ? (
            <div className="grid grid-cols-1 gap-2.5 xl:grid-cols-2">
              <Panel title="云端近 30 天在线人数" extra={<span className="text-[12px] text-faint">Supabase 采样</span>}>
                <TimeChart height={220} series={games.map((g, i) => ({ name: g.name, color: PALETTE[i], data: cloud.data?.[i]?.players ?? [] }))} legend />
              </Panel>
              <Panel title="云端近 30 天价格（元）" extra={<span className="text-[12px] text-faint">折扣变化时记录</span>}>
                <TimeChart height={220} fmt={(v) => `¥${num(v)}`} series={games.map((g, i) => ({ name: g.name, color: PALETTE[i], data: (cloud.data?.[i]?.price ?? []).map((pr) => [pr[0], pr[1] / 100] as Pt) }))} legend />
              </Panel>
            </div>
          ) : games.length >= 2 && !cloud.loading ? (
            <p className="m-0 text-[12px] text-faint">云端 30 天历史暂无数据：需在 Supabase 执行 01–05 号 SQL 且采集任务已运行（在线采样每 10 分钟写入）。</p>
          ) : null}
        </>
      )}
    </>
  );
}
