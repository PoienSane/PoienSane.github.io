import { BarChart3, GitCompareArrows, Heart, Home as HomeIcon, Library as LibIcon, Moon, Percent, Rocket, Search, Settings as SettingsIcon, Sun, Trophy, X } from "lucide-react";
import { Component, useEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from "react";
import { Empty, Img, Price, Score, Skel } from "./components/ui";
import { initData, retryInit, search, useData } from "./lib/data";
import { compare, rememberSearch, searches, toggleCompare, watchlist } from "./lib/user";
import { cn, go, num, settings, toasts, useRoute } from "./lib/util";
import Compare from "./pages/Compare";
import Deals from "./pages/Deals";
import Detail from "./pages/Detail";
import Home from "./pages/Home";
import Insights from "./pages/Insights";
import Library from "./pages/Library";
import Radar from "./pages/Radar";
import { useNewGames } from "./lib/hooks";
import Rank from "./pages/Rank";
import Shelf from "./pages/Shelf";
import System from "./pages/System";

const PAGES: Record<string, ComponentType> = {
  "": Home, rank: Rank, library: Library, deals: Deals, insights: Insights, new: Radar, pulse: Radar, game: Detail, compare: Compare,
  shelf: Shelf, settings: System,
  // 兼容旧版链接
  discover: Library, search: Library, tags: Insights, me: Shelf, fav: Shelf, status: System, setup: System, help: System,
};
const NAV = [
  ["", "首页", HomeIcon], ["rank", "排行榜", Trophy], ["new", "新游雷达", Rocket], ["deals", "特惠", Percent],
  ["library", "游戏库", LibIcon], ["insights", "数据洞察", BarChart3], ["shelf", "我的", Heart],
] as const;

class Boundary extends Component<{ children: ReactNode }, { err: string }> {
  state = { err: "" };
  static getDerivedStateFromError(e: Error) { return { err: e.message || "未知错误" }; }
  render() {
    if (!this.state.err) return this.props.children;
    return <Empty title="这个页面出错了">{this.state.err}<div className="mt-3"><button className="btn btn-main" onClick={() => location.reload()}>重新加载</button></div></Empty>;
  }
}

function SearchBox() {
  const data = useData();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const history = searches.use();
  const hits = useMemo(() => (q.trim() ? search(q, 10) : []), [q, data.games.length]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const typing = /INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName);
      if (((e.metaKey || e.ctrlKey) && e.key === "k") || (e.key === "/" && !typing)) { e.preventDefault(); input.current?.focus(); }
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, []);
  const done = () => { rememberSearch(q); setOpen(false); setQ(""); input.current?.blur(); };
  const submit = () => {
    if (hits[sel]) go(`/game/${hits[sel].id}`);
    else if (q.trim()) go(`/library?q=${encodeURIComponent(q.trim())}`);
    done();
  };
  return (
    <div className="relative min-w-0 flex-1 lg:max-w-[460px]">
      <Search size={16} className="pointer-events-none absolute left-2.5 top-[9px] text-faint" />
      <input ref={input} className="input w-full !pl-8" value={q} placeholder={`搜索 ${data.meta.total ? num(data.meta.total) : ""} 款游戏 · 名称 / 拼音 / AppID`}
        aria-label="搜索游戏" onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 160)}
        onChange={(e) => { setQ(e.target.value); setSel(0); setOpen(true); }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => Math.min(hits.length - 1, s + 1)); }
          if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
          if (e.key === "Enter" && !e.nativeEvent.isComposing) submit();
          if (e.key === "Escape") input.current?.blur();
        }} />
      {open && (hits.length > 0 || (!q && history.length > 0)) && (
        <div className="fade panel absolute inset-x-0 top-10 z-50 max-h-[70vh] overflow-auto p-1.5 shadow-2xl max-sm:fixed max-sm:inset-x-2 max-sm:top-14">
          {!q && <div className="flex flex-wrap gap-1.5 p-1.5">{history.map((h) => <button key={h} className="tag border-0" onMouseDown={(e) => { e.preventDefault(); setQ(h); }}>{h}</button>)}</div>}
          {hits.map((g, i) => (
            <a key={g.id} href={`#/game/${g.id}`} onClick={done} onMouseEnter={() => setSel(i)} className={cn("flex items-center gap-2.5 rounded-lg p-1.5", i === sel && "bg-raise")}>
              <Img g={g} className="h-[52px] w-[112px] shrink-0 rounded" />
              <div className="min-w-0 flex-1"><div className="truncate font-medium">{g.name}</div><div className="flex gap-2 text-[13px]"><Score g={g} /><Price g={g} /></div></div>
              {g.players > 0 && <span className="num text-[13px] text-mute">{num(g.players)} 在线</span>}
            </a>
          ))}
          {q.trim() && <a href={`#/library?q=${encodeURIComponent(q.trim())}`} onClick={done} className="row block px-2 py-1.5 text-center text-[13px] text-accent">在游戏库中查看全部结果 →</a>}
        </div>
      )}
    </div>
  );
}

function CompareTray() {
  const ids = compare.use();
  const data = useData();
  const route = useRoute();
  if (!ids.length || route.parts[0] === "compare") return null;
  return (
    <div className="fade panel fixed bottom-16 left-1/2 z-40 flex max-w-[95vw] -translate-x-1/2 items-center gap-2 p-2 shadow-2xl xl:bottom-3">
      <div className="no-bar flex gap-2 overflow-x-auto">
        {ids.map((id) => {
          const g = data.byId.get(id);
          return g && (
            <div key={id} className="relative shrink-0">
              <Img g={g} className="h-10 w-[86px] rounded" />
              <button aria-label={`移除 ${g.name}`} className="absolute -right-1 -top-1 grid h-4 w-4 place-items-center rounded-full border-0 bg-bg p-0" onClick={() => toggleCompare(id)}><X size={11} /></button>
            </div>
          );
        })}
      </div>
      <a className="btn btn-main btn-sm" href="#/compare"><GitCompareArrows size={14} />对比 {ids.length}</a>
    </div>
  );
}

export default function App() {
  const route = useRoute();
  const data = useData();
  const prefs = settings.use();
  const watch = watchlist.use();
  const notes = toasts.use();
  const key = route.parts[0] ?? "";
  useEffect(() => { void initData(); }, []);
  useNewGames();
  useEffect(() => {
    const mq = matchMedia("(prefers-color-scheme: light)");
    const apply = () => {
      document.documentElement.dataset.theme = prefs.theme === "system" ? (mq.matches ? "light" : "dark") : prefs.theme;
      document.documentElement.dataset.motion = prefs.motion ? "on" : "off";
    };
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [prefs.theme, prefs.motion]);
  useEffect(() => {
    scrollTo(0, 0);
    const name = key === "game" ? data.byId.get(Number(route.parts[1]))?.name : NAV.find((n) => n[0] === key)?.[1];
    document.title = `${name || "Steam 游戏数据"} · PlayPulse`;
  }, [route.path, data.status]);

  const Page = PAGES[key];
  const loaded = data.games.length;
  const total = data.meta.total;
  const loading = data.status === "ready" && data.loadedShards < data.meta.shards.length;
  const ready = data.status === "ready" || data.games.length > 0 || key === "settings";

  return (
    <div className="min-h-screen pb-16 xl:pb-4">
      <header className="sticky top-0 z-40 border-b border-line bg-panel/95 backdrop-blur">
        <div className="mx-auto flex h-13 max-w-[1680px] items-center gap-3 px-3 py-2">
          <a href="#/" className="flex shrink-0 items-center gap-1.5 text-[18px] font-extrabold tracking-tight">
            <span className="grid h-7 w-7 place-items-center rounded-md bg-accent text-[var(--accent-ink)]">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M2 13h4l3-8 5 14 3-9 2 3h3" /></svg>
            </span>
            <span className="max-sm:hidden">PlayPulse</span>
          </a>
          <nav className="hidden items-center xl:flex">
            {NAV.map(([p, label]) => (
              <a key={p} href={`#/${p}`} className={cn("relative px-2.5 py-1.5 text-[14.5px]", key === p ? "font-bold text-fg after:absolute after:inset-x-2.5 after:-bottom-2 after:h-[3px] after:rounded-full after:bg-accent" : "text-mute hover:text-fg")}>
                {label}{p === "shelf" && watch.length > 0 && <span className="num ml-1 text-[12px] text-accent">{watch.length}</span>}
              </a>
            ))}
          </nav>
          <div className="ml-auto flex min-w-0 flex-1 justify-end"><SearchBox /></div>
          <button className="btn !px-2" aria-label="切换深浅色" onClick={() => settings.set((s) => ({ ...s, theme: document.documentElement.dataset.theme === "light" ? "dark" : "light" }))}>
            {prefs.theme === "light" ? <Moon size={16} /> : <Sun size={16} />}
          </button>
          <a className="btn !px-2" href="#/settings" aria-label="设置与账号"><SettingsIcon size={16} /></a>
        </div>
        {loading && (
          <div className="relative h-[3px] bg-line" title={`正在加载全库 ${num(loaded)} / ${num(total)}`}>
            <div className="h-full bg-accent transition-all duration-500" style={{ width: `${(loaded / (total || 1)) * 100}%` }} />
          </div>
        )}
      </header>

      <main className="mx-auto max-w-[1680px] space-y-2.5 px-3 py-2.5">
        {data.status === "fallback" && (
          <div className="panel flex items-center gap-3 p-2.5"><span>目录加载失败（{data.loadError}），当前仅显示内置样本。</span><button className="btn btn-sm ml-auto" onClick={() => void retryInit()}>重试</button></div>
        )}
        <Boundary key={route.path}>
          {!Page ? <Empty title="页面不存在"><a className="btn btn-main mt-2" href="#/">返回首页</a></Empty>
            : ready ? <div className="fade space-y-2.5"><Page /></div>
            : <><Skel h={340} /><Skel h={90} /><Skel h={300} /></>}
        </Boundary>
        <footer className="flex flex-wrap justify-center gap-x-4 gap-y-1 py-4 text-[13px] text-faint">
          <span>目录 {num(loaded)} / {num(total)} 款{loading ? "（加载中）" : ""}</span>
          <span>数据采集于 {data.meta.updatedAt ? new Date(data.meta.updatedAt * 1000).toLocaleString("zh-CN", { hour12: false }) : "—"}</span>
          <span>数据来自 Steam 公开接口 · 与 Valve 无关联</span>
        </footer>
      </main>

      <CompareTray />
      <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-7 border-t border-line bg-panel xl:hidden">
        {NAV.map(([p, label, Icon]) => (
          <a key={p} href={`#/${p}`} className={cn("flex flex-col items-center py-1.5 text-[11.5px]", key === p ? "text-accent" : "text-faint")}><Icon size={18} />{label}</a>
        ))}
      </nav>
      <div className="fixed right-3 top-16 z-[80] space-y-2" role="status">
        {notes.map((t) => (
          <div key={t.id} className="fade panel flex items-center gap-3 px-3 py-2 shadow-2xl" style={{ borderColor: t.kind === "bad" ? "var(--down)" : t.kind === "warn" ? "var(--accent)" : "var(--up)" }}>
            {t.text}
            {t.undo && <button className="border-0 bg-transparent p-0 text-accent" onClick={() => { t.undo!(); toasts.set((l) => l.filter((x) => x.id !== t.id)); }}>撤销</button>}
          </div>
        ))}
      </div>
    </div>
  );
}
