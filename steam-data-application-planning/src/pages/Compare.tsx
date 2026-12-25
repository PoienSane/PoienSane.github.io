import { useEffect, useState, type ReactNode } from "react";
import { COLORS, ChartCard, Radar, TimeChart } from "../components/charts";
import { IClose, IPlus, IShare } from "../components/icons";
import { Btn, Card, Chip, Empty, GameImage, IconBtn, PriceTag, cx } from "../components/ui";
import { board, search, useData } from "../lib/data";
import { dateTime, monthLabel, num, shortDate, yuan } from "../lib/format";
import { setQuery, useRoute } from "../lib/router";
import { useStore } from "../lib/store";
import type { G } from "../lib/types";

export default function Compare() {
  const { games, byId } = useData();
  const s = useStore();
  const { query, raw } = useRoute();
  const [q, setQ] = useState("");
  const [metric, setMetric] = useState<"daily" | "rate" | "online" | "price">("daily");
  const [diff, setDiff] = useState(false);
  const fromUrl = (query.get("ids") ?? "").split(",").map(Number).filter((id) => byId.has(id)).slice(0, 4);
  const ids = fromUrl.length ? fromUrl : s.compare;
  const list = ids.map((id) => byId.get(id)!).filter(Boolean);
  useEffect(() => { if (fromUrl.length) s.setCompare(fromUrl); }, []); // eslint-disable-line
  const update = (next: number[]) => { s.setCompare(next); setQuery("/compare", { ids: next.join(",") }); };
  const results = q ? search(games, q, 6).filter((g) => !ids.includes(g.id)) : [];

  const series = list.map((g) => ({
    name: g.n,
    data: (metric === "daily" ? (g.dy ?? []).slice(0, -1).map((d) => [d[0], d[1] + d[2]])
      : metric === "rate" ? (g.mo ?? []).filter((m) => m[1] + m[2] >= 10).map((m) => [m[0], (m[1] / (m[1] + m[2])) * 100])
      : metric === "online" ? g.h : g.ph.map((p) => [p[0], p[1]])) as [number, number][],
  }));

  const rows: { label: string; v: (g: G) => number | null; show: (g: G) => ReactNode; low?: boolean }[] = [
    { label: "当前价", v: (g) => (g.free ? 0 : g.pr?.[0] ?? null), show: (g) => <PriceTag g={g} />, low: true },
    { label: "原价", v: (g) => (g.free ? 0 : g.pr?.[1] ?? null), show: (g) => yuan(g.free ? 0 : g.pr?.[1]), low: true },
    { label: "当前在线", v: (g) => g.ccu ?? null, show: (g) => num(g.ccu) },
    { label: "好评率", v: (g) => g.m.rate, show: (g) => (g.m.rate != null ? Math.round(g.m.rate * 100) + "%" : "—") },
    { label: "中文区好评", v: (g) => (g.cn?.[0] ? g.cn[1] : null), show: (g) => (g.cn?.[0] ? g.cn[1] + "%" : "—") },
    { label: "评价总数", v: (g) => g.m.reviews, show: (g) => num(g.m.reviews) },
    { label: "近 30 天评价", v: (g) => g.m.r30, show: (g) => num(g.m.r30) },
    { label: "拥有者估算", v: (g) => g.own?.[0] ?? null, show: (g) => (g.own ? num(g.own[0]) + "+" : "—") },
    { label: "平均时长（时）", v: (g) => (g.play?.[0] ? g.play[0] / 60 : null), show: (g) => (g.play?.[0] ? (g.play[0] / 60).toFixed(0) : "—") },
    { label: "简中支持", v: (g) => g.zh, show: (g) => ["无", "界面", "配音"][g.zh] },
    { label: "Deck", v: (g) => g.deck, show: (g) => ["未知", "不支持", "可玩", "已验证"][g.deck] },
    { label: "值得入手分", v: (g) => g.m.worth, show: (g) => g.m.worth },
  ];

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h1 className="text-2xl font-semibold">对比</h1>
        {list.length >= 2 && <div className="flex gap-2">
          <Btn onClick={() => { const url = location.origin + location.pathname + "#/compare?ids=" + ids.join(","); navigator.clipboard?.writeText(url).then(() => s.toast("对比链接已复制"), () => s.toast("复制失败")); }}><IShare size={14} />分享</Btn>
          <Btn onClick={() => s.save({ kind: "compare", name: list.map((g) => g.n).join(" vs "), to: `/compare?ids=${ids.join(",")}` })}>保存方案</Btn>
        </div>}
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {list.map((g, i) => (
          <div key={g.id} className="relative overflow-hidden rounded-xl border border-line bg-surface">
            <a href={`#/game/${g.id}`}><GameImage g={g} kind="header" className="aspect-[460/215] w-full" /></a>
            <div className="flex items-center gap-2 p-2"><i className="size-2 shrink-0 rounded-full" style={{ background: COLORS[i] }} /><span className="truncate">{g.n}</span></div>
            <IconBtn label="移除" className="absolute right-1 top-1 bg-surface/90" onClick={() => update(ids.filter((x) => x !== g.id))}><IClose size={14} /></IconBtn>
          </div>
        ))}
        {list.length < 4 && (
          <div className="relative flex min-h-32 flex-col justify-center gap-2 rounded-xl border border-dashed border-line p-3">
            <span className="flex items-center gap-1.5 text-sub"><IPlus size={16} />添加游戏</span>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="输入名称或拼音首字母" aria-label="添加对比游戏" className="w-full rounded-lg border border-line bg-surface px-2 py-1.5 text-xs" />
            {results.length > 0 && <div className="absolute inset-x-0 top-full z-20 mt-1 rounded-lg border border-line bg-surface p-1 shadow-xl">
              {results.map((g) => <button key={g.id} type="button" onClick={() => { update([...ids, g.id]); setQ(""); }} className="flex w-full items-center gap-2 rounded p-1.5 text-left text-xs hover:bg-surface2"><GameImage g={g} className="h-6 w-12 rounded" /><span className="truncate">{g.n}</span></button>)}
            </div>}
          </div>
        )}
      </div>

      {list.length < 2 ? (
        <Card><Empty title="至少选择两款游戏" text="用上方搜索框添加，或试试热门组合。" action={<Btn primary onClick={() => update(board(games, "online").slice(0, 3).map((g) => g.id))}>对比在线前三名</Btn>} /></Card>
      ) : (
        <div key={raw}>
          <div className="grid gap-4 xl:grid-cols-[2fr_1fr]">
            <ChartCard name="compare" title="走势叠加" extra={<div className="flex flex-wrap gap-1">{([["daily", "每日评价"], ["rate", "月度好评率"], ["online", "在线"], ["price", "价格"]] as const).map(([k, l]) => <Chip key={k} active={metric === k} onClick={() => setMetric(k)}>{l}</Chip>)}</div>}>
              <TimeChart height={300} step={metric === "price"} series={series}
                format={metric === "rate" ? (v) => Math.round(v) + "%" : metric === "price" ? (v) => yuan(Math.round(v)) : num}
                xFormat={metric === "rate" ? monthLabel : metric === "daily" ? shortDate : dateTime} />
            </ChartCard>
            <Card title="综合雷达">
              <Radar axes={["热度", "口碑", "性价比", "活跃度", "生命周期"]} series={list.map((g) => ({ name: g.n, values: [g.m.heat, g.m.quality, g.m.value, g.m.activity, g.m.life] }))} />
              <p className="mt-2 text-center text-xs text-faint">追踪游戏内的相对分数</p>
            </Card>
          </div>
          <Card className="mt-4" title="参数对比" extra={<Chip active={diff} onClick={() => setDiff(!diff)}>只看不同点</Chip>}>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] table-fixed text-left">
                <thead><tr className="border-b border-line text-xs text-faint"><th className="w-28 py-2 font-normal">项目</th>{list.map((g) => <th key={g.id} className="truncate px-2 font-normal">{g.n}</th>)}</tr></thead>
                <tbody>
                  {rows.filter((r) => !diff || new Set(list.map((g) => r.v(g))).size > 1).map((r) => {
                    const vals = list.map((g) => r.v(g)).filter((v): v is number => v != null);
                    const best = vals.length > 1 && new Set(vals).size > 1 ? (r.low ? Math.min(...vals) : Math.max(...vals)) : null;
                    const max = Math.max(1, ...vals);
                    return (
                      <tr key={r.label} className="border-b border-line/60 last:border-0">
                        <td className="py-2 text-xs text-faint">{r.label}</td>
                        {list.map((g, i) => { const v = r.v(g); return (
                          <td key={g.id} className={cx("px-2 py-2", v != null && v === best && "font-semibold text-accent")}>
                            {r.show(g)}
                            <span className="mt-1 block h-1 rounded-full bg-surface2"><span className="block h-full rounded-full" style={{ width: `${((v ?? 0) / max) * 100}%`, background: COLORS[i] }} /></span>
                          </td>
                        ); })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}
    </>
  );
}
