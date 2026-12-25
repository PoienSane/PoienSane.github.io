import { useMemo, useState } from "react";
import { COLORS, Scatter } from "../components/charts";
import { ICompare, IDice, IFilter, IGrid, IScatter, ITable, IClose, IDown, IRight } from "../components/icons";
import { Btn, Chip, Empty, GameCard, GameRow, Seg } from "../components/ui";
import { useData } from "../lib/data";
import { num } from "../lib/format";
import { navigate, setQuery, useRoute } from "../lib/router";
import { useStore } from "../lib/store";

function Group({ title, open, children }: { title: string; open?: boolean; children: React.ReactNode }) {
  const [o, set] = useState(!!open);
  return (
    <div className="border-b border-line py-2 last:border-0">
      <button type="button" aria-expanded={o} onClick={() => set(!o)} className="flex w-full items-center justify-between py-1 font-semibold">{title}{o ? <IDown size={14} /> : <IRight size={14} />}</button>
      {o && <div className="space-y-2 pt-2">{children}</div>}
    </div>
  );
}

export default function Discover() {
  const { games, cat } = useData();
  const s = useStore();
  const { query, raw } = useRoute();
  const [mobile, setMobile] = useState(false);
  const [limit, setLimit] = useState(48);
  const tags = (query.get("tags") ?? "").split(",").filter(Boolean);
  const price = Number(query.get("price") ?? 400);
  const rate = Number(query.get("rate") ?? 0);
  const year = query.get("year") ?? "";
  const flags = (query.get("f") ?? "").split(",").filter(Boolean);
  const view = (query.get("view") as "bubble" | "grid" | "list") || "bubble";
  const set = (p: Record<string, string | undefined>) => { setLimit(48); setQuery("/discover", { ...Object.fromEntries(query), ...p }); };
  const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]).join(",");

  const list = games.filter((g) =>
    tags.every((t) => g.tags.some((x) => String(x[0]) === t)) &&
    (price >= 400 || g.free || (g.pr && g.pr[0] <= price * 100)) &&
    (g.m.rate ?? 0) * 100 >= rate &&
    (!year || (g.rel && (year === "old" ? new Date(g.rel * 1000).getFullYear() < 2020 : String(new Date(g.rel * 1000).getFullYear()) === year))) &&
    (!flags.includes("zh") || g.zh > 0) && (!flags.includes("voice") || g.zh === 2) && (!flags.includes("deck") || g.deck === 3) &&
    (!flags.includes("free") || g.free) && (!flags.includes("coop") || g.coop) && (!flags.includes("mac") || g.os & 2) && (!flags.includes("sale") || (g.pr && g.pr[2] > 0)),
  ).sort((a, b) => b.m.potential - a.m.potential);

  const topTags = useMemo(() => {
    const m = new Map<string, number>();
    games.forEach((g) => g.tags.slice(0, 6).forEach(([t]) => m.set(String(t), (m.get(String(t)) ?? 0) + 1)));
    return [...m].sort((a, b) => b[1] - a[1]).map((x) => x[0]).slice(0, 36);
  }, [games]);

  const groups = ["动作", "角色扮演", "策略", "模拟"];
  const color = (g: (typeof games)[0]) => {
    const i = groups.findIndex((n) => g.tags.some((t) => cat.tags[t[0]] === n));
    return i < 0 ? "var(--faint)" : COLORS[i];
  };
  const dots = list.filter((g) => g.m.rate != null && g.m.reviews >= 100 && (g.ccu ?? 0) > 0).map((g) => ({
    id: g.id, x: g.m.rate! * 100, y: g.ccu!, r: Math.max(3, Math.min(14, Math.log10(g.m.reviews + 1) * 2 - 3)), color: color(g), label: g.n,
  }));
  const hist = Array.from({ length: 12 }, (_, i) => list.filter((g) => g.m.rate != null && (i === 0 ? g.m.rate < 0.45 : g.m.rate >= 0.4 + i * 0.05 && g.m.rate < 0.45 + i * 0.05 + (i === 11 ? 1 : 0))).length);
  const years = [...new Set(games.filter((g) => g.rel).map((g) => new Date(g.rel! * 1000).getFullYear()))].filter((y) => y >= 2020).sort((a, b) => b - a);

  const lucky = () => {
    if (!list.length) return s.toast("当前条件下没有游戏");
    const total = list.reduce((a, g) => a + g.m.worth ** 3, 0);
    let r = Math.random() * total;
    navigate(`/game/${(list.find((g) => (r -= g.m.worth ** 3) <= 0) ?? list[0]).id}`);
  };
  const active = [
    ...tags.map((t) => ({ k: "t" + t, label: cat.tags[t], clear: () => set({ tags: toggle(tags, t) }) })),
    ...(price < 400 ? [{ k: "p", label: `≤ ¥${price}`, clear: () => set({ price: undefined }) }] : []),
    ...(rate ? [{ k: "r", label: `好评 ≥ ${rate}%`, clear: () => set({ rate: undefined }) }] : []),
    ...(year ? [{ k: "y", label: year === "old" ? "2020 年以前" : year + " 年", clear: () => set({ year: undefined }) }] : []),
  ];

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div><h1 className="text-2xl font-semibold">发现</h1><p className="text-xs text-faint">按条件挖掘好游戏。默认按潜力指数（高口碑 × 低热度 × 上升趋势）排序。</p></div>
        <div className="flex gap-2">
          <Btn className="lg:hidden" onClick={() => setMobile(!mobile)}><IFilter size={14} />筛选</Btn>
          <Btn primary onClick={lucky}><IDice size={14} />手气不错</Btn>
          <Btn onClick={() => s.save({ kind: "filter", name: active.map((a) => a.label).join(" · ") || "全部游戏", to: raw })}>保存方案</Btn>
        </div>
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-[250px_1fr]">
        <aside className={`${mobile ? "" : "hidden"} rounded-xl border border-line bg-surface px-3 py-1 text-xs lg:block`}>
          <Group title="标签" open><div className="flex max-h-56 flex-wrap gap-1 overflow-y-auto">{topTags.map((t) => <Chip key={t} active={tags.includes(t)} onClick={() => set({ tags: toggle(tags, t) })}>{cat.tags[t]}</Chip>)}</div></Group>
          <Group title="价格" open><label>{price >= 400 ? "不限" : `¥${price} 以内`}<input type="range" min="0" max="400" step="10" value={price} onChange={(e) => set({ price: e.target.value === "400" ? undefined : e.target.value })} /></label></Group>
          <Group title="好评率" open><label>至少 {rate}%<input type="range" min="0" max="95" step="5" value={rate} onChange={(e) => set({ rate: e.target.value === "0" ? undefined : e.target.value })} /></label></Group>
          <Group title="发售年份"><div className="flex flex-wrap gap-1">{[...years.map(String), "old"].map((y) => <Chip key={y} active={year === y} onClick={() => set({ year: year === y ? undefined : y })}>{y === "old" ? "更早" : y}</Chip>)}</div></Group>
          <Group title="语言与平台"><div className="flex flex-wrap gap-1">{[["zh", "简中"], ["voice", "中文配音"], ["deck", "Deck 验证"], ["mac", "macOS"], ["coop", "合作"], ["free", "免费"], ["sale", "折扣中"]].map(([k, l]) => <Chip key={k} active={flags.includes(k)} onClick={() => set({ f: toggle(flags, k) })}>{l}</Chip>)}</div></Group>
        </aside>
        <div className="min-w-0 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            {active.map((a) => <Chip key={a.k} active onClick={a.clear}>{a.label}<IClose size={12} /></Chip>)}
            {(active.length > 0 || flags.length > 0) && <button type="button" className="text-xs text-sub" onClick={() => setQuery("/discover", { view })}>清除全部</button>}
            <span className="text-sm text-sub">共 <b className="text-ink">{list.length}</b> 款</span>
            <span className="flex h-6 items-end gap-px" title="结果的好评率分布（<45% 到 95%+）">{hist.map((n, i) => <i key={i} className="w-1.5 rounded-sm bg-accent/60" style={{ height: `${Math.max(8, (n / Math.max(1, ...hist)) * 100)}%` }} />)}</span>
            <span className="ml-auto"><Seg value={view} onChange={(v) => set({ view: v })} items={[{ id: "bubble", label: <><IScatter size={14} />气泡</> }, { id: "grid", label: <><IGrid size={14} />卡片</> }, { id: "list", label: <><ITable size={14} />列表</> }]} /></span>
          </div>
          {!list.length ? <Empty title="没有符合条件的游戏" action={<Btn onClick={() => setQuery("/discover", {})}>清除筛选</Btn>} /> : view === "bubble" ? (
            <div className="rounded-xl border border-line bg-surface p-3">
              <Scatter dots={dots} onClick={(id) => navigate(`/game/${id}`)} onSelect={(ids) => {
                const pick = ids.slice(0, 4);
                if (pick.length) { s.setCompare(pick); s.toast(`已选 ${pick.length} 款加入对比${ids.length > 4 ? "（最多 4 款）" : ""}`); }
              }} />
              <div className="mt-2 flex flex-wrap gap-3 text-xs text-sub">
                {[...groups, "其他"].map((g, i) => <span key={g} className="flex items-center gap-1.5"><i className="size-2 rounded-full" style={{ background: COLORS[i] ?? "var(--faint)" }} />{g}</span>)}
                <span className="ml-auto flex items-center gap-1 text-faint"><ICompare size={12} />横轴好评率，纵轴在线（对数），仅显示评价 ≥ 100 的游戏，拖动框选可对比</span>
              </div>
            </div>
          ) : view === "grid" ? (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{list.slice(0, limit).map((g) => <GameCard key={g.id} g={g} note={`在线 ${num(g.ccu)} · 潜力 ${g.m.potential}`} />)}</div>
          ) : (
            <div className="rounded-xl border border-line bg-surface p-3">{list.slice(0, limit).map((g) => <GameRow key={g.id} g={g} right={<><b>{g.m.rate != null ? Math.round(g.m.rate * 100) + "%" : "—"}</b><br /><span className="text-xs text-faint">在线 {num(g.ccu)}</span></>} />)}</div>
          )}
          {view !== "bubble" && limit < list.length && <div className="text-center"><Btn onClick={() => setLimit(limit + 48)}>加载更多</Btn></div>}
        </div>
      </div>
    </>
  );
}
