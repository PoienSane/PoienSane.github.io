import { ArrowUp, BarChart3, CalendarDays, Dices, Ellipsis, Flame, GitCompareArrows, Hash, Heart, Home as HomeIcon, Library as LibIcon, Moon, Percent, Rocket, Search, Settings as SettingsIcon, Sun, Trophy, X } from "lucide-react";
import { Component, useEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from "react";
import { Empty, Img, Price, Score, Skel } from "./components/ui";
import { initData, retryInit, search, useData } from "./lib/data";
import { compare, rememberSearch, searches, seenNotes, toggleCompare, watchlist } from "./lib/user";
import { applyPrefs, cn, go, notifySupported, num, settings, toast, toasts, useDebounced, useRoute, yuan } from "./lib/util";
import Calendar from "./pages/Calendar";
import Charts from "./pages/Charts";
import Compare from "./pages/Compare";
import Deals from "./pages/Deals";
import Detail from "./pages/Detail";
import Home from "./pages/Home";
import Insights from "./pages/Insights";
import Library from "./pages/Library";
import Radar from "./pages/Radar";
import { useCatalogDelta, useNewGames } from "./lib/hooks";
import Rank from "./pages/Rank";
import Shelf from "./pages/Shelf";
import System from "./pages/System";

const PAGES: Record<string, ComponentType> = {
  "": Home, rank: Rank, charts: Charts, calendar: Calendar, library: Library, deals: Deals, insights: Insights, new: Radar, pulse: Radar, game: Detail, compare: Compare,
  shelf: Shelf, settings: System,
  // 兼容旧版链接
  discover: Library, search: Library, tags: Insights, me: Shelf, fav: Shelf, status: System, setup: System, help: System,
};
const NAV = [
  ["", "首页", HomeIcon], ["rank", "排行榜", Trophy], ["charts", "热销榜", Flame], ["new", "新游雷达", Rocket], ["calendar", "发售日历", CalendarDays], ["deals", "特惠", Percent],
  ["library", "游戏库", LibIcon], ["insights", "数据洞察", BarChart3], ["shelf", "我的", Heart],
] as const;
/** 手机底栏放不下全部入口：常用四个直接放，其余收进“更多” */
const DOCK = ["", "rank", "charts", "deals"];

function MobileNav({ current }: { current: string }) {
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [current]);
  const item = (p: string, label: string, Icon: typeof HomeIcon) => (
    <a key={p} href={`#/${p}`} aria-current={current === p ? "page" : undefined} onClick={() => setOpen(false)}
      className={cn("relative flex flex-col items-center gap-0.5 py-1.5 text-[11px]", current === p ? "text-accent" : "text-faint")}>
      {current === p && <i className="absolute inset-x-4 top-0 h-[2px] rounded-full bg-accent" />}
      <Icon size={19} strokeWidth={current === p ? 2.4 : 1.9} />{label}
    </a>
  );
  const more = !DOCK.includes(current);
  return (
    <div className="xl:hidden">
      {open && <button aria-label="关闭菜单" className="fixed inset-0 z-40 border-0 bg-black/50" onClick={() => setOpen(false)} />}
      {open && (
        <div className="fade panel fixed inset-x-2 bottom-[62px] z-50 grid grid-cols-3 gap-1 p-2 shadow-2xl">
          {NAV.filter((n) => !DOCK.includes(n[0])).map(([p, label, Icon]) => item(p, label, Icon))}
          {item("settings", "设置", SettingsIcon)}
        </div>
      )}
      <nav className="fixed inset-x-0 bottom-0 bg-panel/[.97] backdrop-blur z-50 grid grid-cols-5 border-t border-line pb-[env(safe-area-inset-bottom)]">
        {NAV.filter((n) => DOCK.includes(n[0])).map(([p, label, Icon]) => item(p, label, Icon))}
        <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className={cn("flex flex-col items-center gap-0.5 border-0 bg-transparent py-1.5 text-[11px]", open || more ? "text-accent" : "text-faint")}>
          <Ellipsis size={19} />更多
        </button>
      </nav>
    </div>
  );
}

function ToTop() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const on = () => setShow((window.scrollY || 0) > 900);
    on();
    addEventListener("scroll", on, { passive: true });
    return () => removeEventListener("scroll", on);
  }, []);
  if (!show) return null;
  return <button className="btn fade fixed bottom-[72px] right-3 z-30 !h-10 !w-10 !rounded-full !p-0 shadow-xl xl:bottom-5 xl:right-5" aria-label="回到顶部" onClick={() => scrollTo({ top: 0, behavior: "smooth" })}><ArrowUp size={17} /></button>;
}

/** 随机挑一款口碑过硬的游戏，逛累了换换口味 */
function lucky(games: { id: number; pct: number; count: number }[]) {
  const pool = games.filter((g) => g.pct >= 90 && g.count >= 500);
  if (pool.length) go(`/game/${pool[Math.floor(Math.random() * pool.length)].id}`);
  else toast("游戏库还在加载，稍等一下");
}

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
  const dq = useDebounced(q, 120);
  const hits = useMemo(() => (dq.trim() ? search(dq, 10) : []), [dq, data.games.length]);
  const stale = dq !== q;
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const typing = /INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName);
      if (((e.metaKey || e.ctrlKey) && e.key === "k") || (e.key === "/" && !typing)) { e.preventDefault(); input.current?.focus(); }
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, []);
  const done = () => { rememberSearch(q); setOpen(false); setQ(""); input.current?.blur(); };
  // 纯数字当 AppID 处理：目录里没有也能打开（详情页会实时向 Steam 要资料）
  const appid = /^\d{3,9}$/.test(q.trim()) ? Number(q.trim()) : 0;
  const inCatalog = appid > 0 && !!data.byId.get(appid);
  const submit = () => {
    if (hits[sel]) go(`/game/${hits[sel].id}`);
    else if (appid) go(`/game/${appid}`);
    else if (q.trim()) go(`/library?q=${encodeURIComponent(q.trim())}`);
    done();
  };
  return (
    <div className="relative min-w-0 flex-1 lg:max-w-[460px]">
      <Search size={16} className="pointer-events-none absolute left-2.5 top-[9px] text-faint" />
      <input ref={input} className="input w-full !pl-8 !pr-16" value={q} placeholder={typeof matchMedia === "function" && matchMedia("(max-width: 639px)").matches ? "搜索游戏 / AppID" : `搜索 ${data.meta.total ? num(data.meta.total) : ""} 款游戏 · 名称 / 拼音 / AppID`}
        aria-label="搜索游戏" role="combobox" aria-expanded={open} aria-autocomplete="list"
        onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 160)}
        onChange={(e) => { setQ(e.target.value); setSel(0); setOpen(true); }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => Math.min(hits.length - 1, s + 1)); }
          if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
          if (e.key === "Enter" && !e.nativeEvent.isComposing) submit();
          if (e.key === "Escape") { if (q) setQ(""); else input.current?.blur(); }
        }} />
      {q ? (
        <button className="absolute right-1.5 top-1.5 grid h-6 w-6 place-items-center rounded text-faint hover:bg-raise hover:text-fg" aria-label="清空搜索" onMouseDown={(e) => { e.preventDefault(); setQ(""); input.current?.focus(); }}><X size={13} /></button>
      ) : (
        <kbd className="pointer-events-none absolute right-2 top-[7px] hidden sm:block">/</kbd>
      )}
      {open && (hits.length > 0 || (!q && history.length > 0) || appid > 0) && (
        <div className="fade panel absolute inset-x-0 top-10 z-50 max-h-[70vh] overflow-auto p-1.5 shadow-2xl max-sm:fixed max-sm:inset-x-2 max-sm:top-14">
          {!q && (
            <div className="space-y-1.5 p-1.5">
              {history.length > 0 && (
                <div>
                  <div className="px-0.5 pb-1 text-[11.5px] text-faint">最近搜索</div>
                  <div className="flex flex-wrap gap-1.5">{history.map((h) => <button key={h} className="tag border-0" onMouseDown={(e) => { e.preventDefault(); setQ(h); }}>{h}</button>)}</div>
                </div>
              )}
              <div>
                <div className="px-0.5 pb-1 text-[11.5px] text-faint">快捷筛选</div>
                <div className="flex flex-wrap gap-1.5">
                  {[["免费开玩", "/library?price=free&rate=80"], ["正在打折", "/deals"], ["近 30 天新作", "/new"], ["好评如潮", "/rank?board=rated"], ["中文配音", "/library?f=dub"]].map(([label, href]) => (
                    <a key={href} href={`#${href}`} onClick={done} className="tag border-0">{label}</a>
                  ))}
                </div>
              </div>
            </div>
          )}
          {appid > 0 && !hits.some((h) => h.id === appid) && (
            <a href={`#/game/${appid}`} onClick={done} className="flex items-center gap-2.5 rounded-lg p-1.5 hover:bg-raise">
              <span className="grid h-[52px] w-[52px] shrink-0 place-items-center rounded bg-raise text-faint"><Hash size={18} /></span>
              <div className="min-w-0 flex-1">
                <div className="font-medium">打开 AppID {appid}</div>
                <div className="text-[12.5px] text-faint">{inCatalog ? "目录里有这款游戏，直接进详情页" : "目录里还没有：详情页会实时向 Steam 拉取资料"}</div>
              </div>
              <kbd>↵</kbd>
            </a>
          )}
          {hits.map((g, i) => (
            <a key={g.id} href={`#/game/${g.id}`} onClick={done} onMouseEnter={() => setSel(i)} className={cn("flex items-center gap-2.5 rounded-lg p-1.5", i === sel && "bg-raise")}>
              <Img g={g} className="h-[52px] w-[112px] shrink-0 rounded" />
              <div className="min-w-0 flex-1"><div className="truncate font-medium">{g.name}</div><div className="flex gap-2 text-[13px]"><Score g={g} /><Price g={g} /></div></div>
              {g.players > 0 && <span className="num text-[13px] text-mute">{num(g.players)} 在线</span>}
            </a>
          ))}
          {q.trim() && (
            <a href={`#/library?q=${encodeURIComponent(q.trim())}`} onClick={done} className="row block px-2 py-1.5 text-center text-[13px] text-accent">
              {stale ? "搜索中…" : hits.length ? `在游戏库中查看全部结果（${num(data.games.length)} 款可搜）→` : "没有匹配，去游戏库里按条件筛 →"}
            </a>
          )}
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
  useCatalogDelta();
  useEffect(() => {
    const mq = matchMedia("(prefers-color-scheme: light)");
    const apply = () => applyPrefs(prefs);
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [prefs.theme, prefs.motion, prefs.accent, prefs.density]);
  // 到价提醒：收藏里设了目标价的游戏跌到目标价时，提示一次并（已授权时）发浏览器通知
  useEffect(() => {
    if (data.status !== "ready" || !data.games.length) return;
    const list = watchlist.get();
    if (!list.length) return;
    const seen = seenNotes.get();
    const fresh = list
      .filter((w) => w.target != null)
      .map((w) => ({ w, g: data.byId.get(w.id) }))
      .filter((x) => !!x.g && x.g.price >= 0 && x.g.price <= (x.w.target ?? 0) && !seen.includes(`price:${x.w.id}:${x.w.target}`));
    if (!fresh.length) return;
    seenNotes.set((l) => [...l, ...fresh.map((x) => `price:${x.w.id}:${x.w.target}`)].slice(-400));
    const names = fresh.slice(0, 3).map((x) => x.g!.name).join("、");
    toast(fresh.length > 1 ? `${fresh.length} 款收藏已到目标价：${names}` : `${names} 已到目标价`, () => go("/shelf"));
    try {
      if (notifySupported() && Notification.permission === "granted") {
        new Notification("PlayPulse · 到价提醒", { body: fresh.slice(0, 3).map((x) => `${x.g!.name} ${yuan(x.g!.price)}`).join("\n"), tag: "pp-price" });
      }
    } catch { /* 部分浏览器禁止页面内通知 */ }
  }, [data.status, data.loadedShards]);

  const pageTitle = key === "game"
    ? data.byId.get(Number(route.parts[1]))?.name
    : (NAV.find((n) => n[0] === key)?.[1] ?? (key === "settings" ? "设置" : key === "compare" ? "对比" : ""));
  useEffect(() => {
    document.title = `${pageTitle || "Steam 游戏数据"} · PlayPulse`;
    // 游戏资料是异步补进来的，标题要在拿到名字后再刷一次
  }, [route.path, data.status, pageTitle]);

  // 记住每个页面离开时的滚动位置：从详情返回长列表不会被打回顶部
  const scrolls = useRef(new Map<string, number>());
  const lastY = useRef(0);
  const prevPath = useRef<string | null>(null);
  useEffect(() => {
    const onScroll = () => { lastY.current = scrollY; };
    addEventListener("scroll", onScroll, { passive: true });
    return () => removeEventListener("scroll", onScroll);
  }, []);
  useEffect(() => {
    const prev = prevPath.current;
    if (prev === route.path) return;
    if (prev !== null) scrolls.current.set(prev, lastY.current);
    const y = scrolls.current.get(route.path) ?? 0;
    prevPath.current = route.path;
    lastY.current = 0;
    scrollTo(0, 0);
    if (y > 0) requestAnimationFrame(() => { scrollTo(0, y); lastY.current = y; });
  }, [route.path]);

  const Page = PAGES[key];
  const loaded = data.games.length;
  const total = data.meta.total;
  const loading = data.status === "ready" && data.loadedShards < data.meta.shards.length;
  // 进度按「已加载分片」算：隐藏成人内容时 games.length 永远到不了 meta.total，用条数会卡在 95%
  const shards = data.meta.shards.length;
  const progress = shards ? data.loadedShards / shards : 0;
  const ready = data.status === "ready" || data.games.length > 0 || key === "settings";

  return (
    <div className="min-h-screen pb-16 xl:pb-4">
      <header className="glass sticky top-0 z-40 border-b border-line">
        <div className="mx-auto flex h-13 max-w-[1680px] items-center gap-2 px-3 py-2 sm:gap-3">
          <a href="#/" aria-label="PlayPulse 首页" className="flex shrink-0 items-center gap-2 text-[17.5px] font-extrabold tracking-tight">
            <span className="grid h-7 w-7 place-items-center rounded-lg text-white shadow-lg" style={{ background: "linear-gradient(140deg, var(--accent), color-mix(in srgb, var(--accent) 45%, #7c3aed))" }}>
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round"><path d="M2 13h4l3-8 5 14 3-9 2 3h3" /></svg>
            </span>
            <span className="max-sm:hidden">PlayPulse</span>
          </a>
          <nav className="hidden items-center gap-0.5 xl:flex">
            {NAV.map(([p, label]) => (
              <a key={p} href={`#/${p}`} aria-current={key === p ? "page" : undefined} className="nav-link max-2xl:!px-2">
                {label}{p === "shelf" && watch.length > 0 && <span className="num ml-1 rounded-full bg-accent/20 px-1.5 text-[11px] font-bold text-accent">{watch.length}</span>}
              </a>
            ))}
          </nav>
          <div className="ml-auto flex min-w-0 flex-1 justify-end"><SearchBox /></div>
          <button className="btn !px-2 max-sm:hidden" aria-label="随机一款好游戏" title="随机一款好游戏" onClick={() => lucky(data.games)}><Dices size={16} /></button>
          <button className="btn !px-2" aria-label="切换深浅色" onClick={() => settings.set((s) => ({ ...s, theme: document.documentElement.dataset.theme === "light" ? "dark" : "light" }))}>
            {prefs.theme === "light" ? <Moon size={16} /> : <Sun size={16} />}
          </button>
          <a className="btn !px-2" href="#/settings" aria-label="设置与账号"><SettingsIcon size={16} /></a>
        </div>
        {loading && (
          <div className="relative h-[3px] bg-line" title={`正在加载全库 ${num(loaded)} / ${num(total)}（分片 ${data.loadedShards}/${shards}）`}>
            <div className="h-full bg-accent transition-all duration-500" style={{ width: `${Math.max(4, progress * 100)}%` }} />
          </div>
        )}
      </header>

      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-[90] focus:rounded-lg focus:bg-panel focus:px-3 focus:py-1.5">跳到主要内容</a>
      <main id="main" className="mx-auto max-w-[1680px] space-y-2.5 px-3 py-2.5">
        {data.status === "fallback" && (
          <div className="panel flex items-center gap-3 p-2.5"><span>目录加载失败（{data.loadError}），当前仅显示内置样本。</span><button className="btn btn-sm ml-auto" onClick={() => void retryInit()}>重试</button></div>
        )}
        <Boundary key={route.path}>
          {!Page ? <Empty title="页面不存在"><a className="btn btn-main mt-2" href="#/">返回首页</a></Empty>
            : ready ? <div className="fade space-y-2.5"><Page /></div>
            : <><Skel h={340} /><Skel h={90} /><Skel h={300} /></>}
        </Boundary>
        <footer className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 border-t border-line py-4 text-[12.5px] text-faint">
          <span>目录 {num(loaded)} / {num(total)} 款{loading ? "（加载中）" : ""}</span>
          <span className="flex items-center gap-1.5"><i className={cn("h-1.5 w-1.5 rounded-full", data.status === "fallback" ? "bg-down" : "bg-up")} />{data.status === "fallback" ? "离线样本" : data.status === "loading" ? "连接中" : "数据正常"}</span>
          <span>采集于 {data.meta.updatedAt ? new Date(data.meta.updatedAt * 1000).toLocaleString("zh-CN", { hour12: false, month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "—"}</span>
          <a className="hover:text-accent" href="#/settings">设置</a>
          <a className="hover:text-accent" href="#/help">帮助</a>
          <span>数据来自 Steam 公开接口 · 与 Valve 无关联</span>
        </footer>
      </main>

      <CompareTray />
      <ToTop />
      <MobileNav current={key} />
      <div className="fixed right-3 top-16 z-[80] space-y-2" role="status">
        {notes.map((t) => (
          <div key={t.id} className="fade panel flex items-center gap-3 px-3 py-2 shadow-2xl" style={{ borderColor: t.kind === "bad" ? "var(--down)" : t.kind === "warn" ? "var(--warn)" : "var(--up)", boxShadow: "var(--shadow-pop)" }}>
            {t.text}
            {t.undo && <button className="border-0 bg-transparent p-0 text-accent" onClick={() => { t.undo!(); toasts.set((l) => l.filter((x) => x.id !== t.id)); }}>撤销</button>}
          </div>
        ))}
      </div>
    </div>
  );
}
