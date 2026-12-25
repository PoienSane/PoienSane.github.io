"use client";
import {
  Activity, ArrowUp, BarChart3, Bell, Bookmark, CircleHelp, Compass, Flame, Gauge, Hash, Home, Library, Menu, Monitor, Moon, Radio, Scale, Search,
  Settings, Sun, Tag, X, CornerDownLeft,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { loadAll, loadChanges, search, useData, type Changes, type Game } from "../lib/data";
import { compare, recent, seenNotes, toggleCompare, watchlist } from "../lib/user";
import { ago, cn, go, num, settings, toasts, today, useRoute, yuan } from "../lib/util";
import { GameImage, GameRow } from "./games";
import { Drawer, Empty } from "./ui";

export const NAV: { group: string; items: [string, string, typeof Home, string][] }[] = [
  { group: "发现", items: [["", "总览", Home, "h"], ["pulse", "增量动态", Radio, "p"], ["rank", "榜单", Flame, "r"], ["deals", "折扣", Tag, "d"], ["library", "游戏库", Library, "l"]] },
  { group: "分析", items: [["discover", "选游台", Compass, "x"], ["compare", "对比", Scale, "c"], ["tags", "标签", Hash, "t"], ["insights", "市场洞察", BarChart3, "i"]] },
  { group: "我的", items: [["shelf", "收藏夹", Bookmark, "s"], ["status", "数据状态", Gauge, "u"], ["settings", "设置", Settings, ","], ["help", "帮助与反馈", CircleHelp, "?"]] },
];

function useTheme() {
  const s = settings.use();
  useEffect(() => {
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      document.documentElement.classList.toggle("dark", s.theme === "dark" || (s.theme === "system" && mq.matches));
      document.documentElement.dataset.accent = s.accent;
      document.documentElement.dataset.motion = s.motion ? "on" : "off";
    };
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [s.theme, s.accent, s.motion]);
  return s.theme;
}

// ---------- 通知 ----------
export interface Note {
  key: string;
  g: Game;
  title: string;
  detail: string;
}
export function useNotes(): Note[] {
  const data = useData();
  const list = watchlist.use();
  return useMemo(() => {
    const out: Note[] = [];
    for (const w of list) {
      const g = data.byId.get(w.id);
      if (!g || w.status === "own" || w.status === "done") continue;
      if (w.target != null && g.price >= 0 && g.price <= w.target)
        out.push({ key: `t${g.id}-${g.price}`, g, title: "到达目标价", detail: `现价 ${yuan(g.price)}，目标 ${yuan(w.target)}` });
      else if (g.discount > 0)
        out.push({ key: `d${g.id}-${g.price}`, g, title: `正在打折 -${g.discount}%`, detail: `${yuan(g.original)} → ${yuan(g.price)}` });
      else if (w.price > 0 && g.price >= 0 && g.price < w.price)
        out.push({ key: `p${g.id}-${g.price}`, g, title: "比收藏时便宜", detail: `${yuan(w.price)} → ${yuan(g.price)}` });
      else if (g.day === today()) out.push({ key: `r${g.id}`, g, title: "今天发售", detail: "你收藏的游戏上线了" });
    }
    return out;
  }, [list, data.games]);
}

function Notifications({ open, onClose, notes }: { open: boolean; onClose: () => void; notes: Note[] }) {
  const seen = seenNotes.use();
  useEffect(() => {
    if (open && notes.length) seenNotes.set((s) => [...new Set([...s, ...notes.map((n) => n.key)])].slice(-300));
  }, [open]);
  return (
    <Drawer open={open} onClose={onClose} title="通知">
      {!notes.length ? (
        <Empty icon={<Bell size={18} />} title="暂时没有提醒" hint="收藏游戏并设置目标价，打折或到价时会出现在这里。" />
      ) : (
        <div className="space-y-1" onClick={onClose}>
          {notes.map((n) => (
            <GameRow key={n.key} g={n.g} sub={n.detail} right={<span className={cn(seen.includes(n.key) ? "text-faint" : "text-accent")}>{n.title}</span>} />
          ))}
        </div>
      )}
      {typeof Notification !== "undefined" && Notification.permission === "default" && (
        <button className="btn mt-4 w-full justify-center" onClick={() => void Notification.requestPermission().then(onClose)}>开启浏览器提醒</button>
      )}
    </Drawer>
  );
}

// ---------- 命令面板 ----------
function Palette({ close }: { close: () => void }) {
  const data = useData();
  const [q, setQ] = useState("");
  const [i, setI] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const hits = useMemo(() => search(q, 10), [q, data.version]);
  const rec = recent.use();
  const pages = NAV.flatMap((g) => g.items).filter(([, label]) => !q || label.includes(q));
  const rows: { key: string; run: () => void; node: ReactNode; group: string }[] = [];
  const addGame = (g: Game, group: string) =>
    rows.push({
      key: group + g.id, group, run: () => go(`/game/${g.id}`),
      node: (
        <>
          <GameImage g={g} className="h-8 w-[68px]" />
          <span className="min-w-0 flex-1 truncate">{g.name}</span>
          <span className="text-xs text-faint">{g.pct >= 0 ? `${g.pct}%` : ""}</span>
          <span className="w-16 text-right text-xs text-mute">{yuan(g.price)}</span>
        </>
      ),
    });
  hits.forEach((g) => addGame(g, "游戏"));
  if (!q) rec.slice(0, 5).map((id) => data.byId.get(id)).forEach((g) => g && addGame(g, "最近浏览"));
  pages.forEach(([path, label, Icon, key]) =>
    rows.push({ key: "p" + path, group: "页面", run: () => go("/" + path), node: (<><Icon size={15} className="text-mute" /><span className="flex-1">{label}</span><kbd className="kbd">g {key}</kbd></>) }),
  );
  if (q) rows.push({ key: "lib", group: "操作", run: () => go(`/library?q=${encodeURIComponent(q)}`), node: (<><Search size={15} className="text-mute" /><span>在游戏库中搜索 “{q}”</span></>) });
  const sel = Math.min(i, rows.length - 1);
  const run = (k: number) => {
    rows[k]?.run();
    close();
  };
  useEffect(() => { list.current?.querySelector('[data-on="true"]')?.scrollIntoView({ block: "nearest" }); }, [sel]);
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center px-4 pt-[10vh]">
      <div className="fade-in absolute inset-0 bg-black/30 backdrop-blur-[2px]" onClick={close} />
      <div className="rise relative w-full max-w-xl overflow-hidden rounded-2xl border border-line bg-surface shadow-pop" role="dialog" aria-modal aria-label="搜索">
        <div className="flex items-center gap-3 border-b border-line px-4">
          <Search size={16} className="text-faint" />
          <input autoFocus value={q} onChange={(e) => { setQ(e.target.value); setI(0); }} placeholder="游戏名、拼音首字母、AppID 或商店链接" className="h-12 min-w-0 flex-1 bg-transparent outline-none"
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") { e.preventDefault(); setI((sel + 1) % rows.length); }
              else if (e.key === "ArrowUp") { e.preventDefault(); setI((sel - 1 + rows.length) % rows.length); }
              else if (e.key === "Enter" && !e.nativeEvent.isComposing) run(sel);
              else if (e.key === "Escape") close();
            }} />
          <button className="kbd" onClick={close}>Esc</button>
        </div>
        <div ref={list} className="max-h-[56vh] overflow-y-auto p-2">
          {rows.map((r, k) => (
            <div key={r.key}>
              {r.group !== rows[k - 1]?.group && <div className="px-2 pb-1 pt-2 text-[11px] text-faint">{r.group}</div>}
              <button data-on={k === sel} className={cn("flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left text-[13px]", k === sel && "bg-raise")} onMouseMove={() => setI(k)} onClick={() => run(k)}>
                {r.node}
                {k === sel && <CornerDownLeft size={13} className="text-faint" />}
              </button>
            </div>
          ))}
        </div>
        {q && data.loadedShards < data.meta.shards.length && (
          <button className="w-full border-t border-line py-2.5 text-xs text-mute hover:text-accent" onClick={() => void loadAll()}>
            {data.loadingAll ? "正在加载全库…" : "没找到？加载全库 18 万+ 款再搜"}
          </button>
        )}
      </div>
    </div>
  );
}

function CompareTray() {
  const ids = compare.use();
  const data = useData();
  const route = useRoute();
  // 只在能挑选游戏的页面出现，避免遮挡图表
  if (!ids.length || !["", "rank", "deals", "library", "discover", "game", "tags", "pulse"].includes(route.parts[0] ?? "")) return null;
  return (
    <div className="rise fixed bottom-[76px] left-1/2 z-30 flex w-max max-w-[94vw] -translate-x-1/2 items-center gap-2 rounded-2xl border border-line bg-surface/95 p-2 pl-3 shadow-pop backdrop-blur lg:bottom-6">
      <span className="hidden text-xs text-mute sm:block">对比栏</span>
      {ids.map((id) => {
        const g = data.byId.get(id);
        return (
          <span key={id} className="group relative">
            {g ? <GameImage g={g} className="h-8 w-[52px] sm:w-[68px]" /> : <span className="block h-8 w-[52px] rounded-lg bg-raise" />}
            <button className="absolute -right-1.5 -top-1.5 grid h-4 w-4 place-items-center rounded-full border border-line bg-surface text-mute hover:text-bad" aria-label="移除" onClick={() => toggleCompare(id)}><X size={10} /></button>
          </span>
        );
      })}
      <button className="btn btn-primary" disabled={ids.length < 2} onClick={() => go("/compare")}>{ids.length < 2 ? "再选一款" : `对比 ${ids.length} 款`}</button>
      <button className="icon-btn" aria-label="清空对比" onClick={() => compare.set([])}><X size={15} /></button>
    </div>
  );
}

function Toasts() {
  const list = toasts.use();
  return (
    <div className="pointer-events-none fixed right-3 top-16 z-[60] flex flex-col items-end gap-2" role="status" aria-live="polite">
      {list.map((t) => (
        <div key={t.id} className="rise pointer-events-auto flex items-center gap-3 rounded-xl border border-line bg-surface px-4 py-2.5 text-[13px] shadow-pop">
          {t.text}
          {t.undo && <button className="text-accent" onClick={() => { t.undo!(); toasts.set((l) => l.filter((x) => x.id !== t.id)); }}>撤销</button>}
        </div>
      ))}
    </div>
  );
}

function Nav({ notes, changes, onPick }: { notes: number; changes: Changes | null; onPick?: () => void }) {
  const route = useRoute();
  const cur = route.parts[0] ?? "";
  const cmp = compare.use().length;
  return (
    <nav className="space-y-5">
      {NAV.map((g) => (
        <div key={g.group}>
          <div className="px-3 pb-1.5 text-[11px] tracking-widest text-faint">{g.group}</div>
          {g.items.map(([path, label, Icon]) => {
            const on = cur === path;
            const badge = path === "shelf" ? notes : path === "compare" ? cmp : path === "pulse" ? (changes ? changes.counts.priceDown : 0) : 0;
            return (
              <a key={path} href={`#/${path}`} onClick={onPick} aria-current={on ? "page" : undefined}
                className={cn("flex items-center gap-2.5 rounded-xl px-3 py-[7px] text-[13px] transition-colors", on ? "bg-accent/10 text-accent" : "text-mute hover:bg-raise hover:text-fg")}>
                <Icon size={16} strokeWidth={1.6} />
                {label}
                {badge > 0 && <span className={cn("ml-auto rounded-full px-1.5 text-[10px]", on ? "bg-accent/15" : "bg-raise text-mute")}>{badge > 999 ? num(badge) : badge}</span>}
              </a>
            );
          })}
        </div>
      ))}
    </nav>
  );
}

const Logo = () => (
  <a href="#/" className="flex items-center gap-2.5">
    <span className="grid h-8 w-8 place-items-center rounded-[10px] bg-accent text-white"><Activity size={17} strokeWidth={1.8} /></span>
    <span className="text-[15px] font-semibold tracking-tight">PlayPulse</span>
  </a>
);

function Onboarding() {
  const [show, setShow] = useState(false);
  useEffect(() => { try { setShow(!localStorage.getItem("pp.onboard2")); } catch { /* 隐私模式 */ } }, []);
  if (!show) return null;
  const done = () => { try { localStorage.setItem("pp.onboard2", "1"); } catch { /* 忽略 */ } setShow(false); };
  return (
    <div className="card rise flex flex-wrap items-center gap-x-6 gap-y-2 p-4 text-xs text-mute">
      <b className="text-[13px] font-medium text-fg">三步上手</b>
      <span><kbd className="kbd">⌘K</kbd> 随时搜索，支持拼音首字母</span>
      <span className="flex items-center gap-1"><Bookmark size={13} />收藏后可设目标价，到价提醒</span>
      <span className="flex items-center gap-1"><Scale size={13} />最多 6 款并排对比</span>
      <button className="btn ml-auto" onClick={done}>知道了</button>
    </div>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const data = useData();
  const route = useRoute();
  const [palette, setPalette] = useState(false);
  const [bell, setBell] = useState(false);
  const [menu, setMenu] = useState(false);
  const [top, setTop] = useState(false);
  const [changes, setChanges] = useState<Changes | null>(null);
  const notes = useNotes();
  const seen = seenNotes.use();
  const unread = notes.filter((n) => !seen.includes(n.key)).length;

  useEffect(() => { void loadChanges().then(setChanges); }, []);
  useEffect(() => { window.scrollTo(0, 0); setMenu(false); }, [route.path]);
  useEffect(() => {
    let g = 0;
    const key = (e: KeyboardEvent) => {
      const typing = /INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName);
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPalette((v) => !v); return; }
      if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "/") { e.preventDefault(); setPalette(true); }
      else if (e.key === "g") g = Date.now();
      else if (Date.now() - g < 900) {
        const hit = NAV.flatMap((x) => x.items).find((x) => x[3] === e.key);
        if (hit) go("/" + hit[0]);
        g = 0;
      }
    };
    const scroll = () => setTop(scrollY > 700);
    addEventListener("keydown", key);
    addEventListener("scroll", scroll, { passive: true });
    return () => { removeEventListener("keydown", key); removeEventListener("scroll", scroll); };
  }, []);
  // 浏览器提醒：同一条只弹一次
  useEffect(() => {
    if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
    const fresh = notes.filter((n) => !seen.includes(n.key)).slice(0, 3);
    if (!fresh.length) return;
    fresh.forEach((n) => new Notification(`${n.g.name} · ${n.title}`, { body: n.detail, tag: n.key }));
    seenNotes.set((s) => [...s, ...fresh.map((n) => n.key)].slice(-300));
  }, [notes]);

  const ThemeIcon = theme === "dark" ? Moon : theme === "light" ? Sun : Monitor;
  return (
    <div className="min-h-screen lg:pl-[216px]">
      <aside className="fixed bottom-0 left-0 top-0 hidden w-[216px] flex-col border-r border-line bg-surface/60 lg:flex">
        <div className="px-4 py-4"><Logo /></div>
        <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto px-3 pb-4"><Nav notes={notes.length} changes={changes} /></div>
        <div className="border-t border-line px-5 py-3 text-[11px] leading-5 text-faint">
          {data.status === "ready" ? <>目录更新于 {ago(data.meta.updatedAt)}<br />{num(data.meta.total)} 款 · 数据来自 Steam</> : "正在读取数据…"}
        </div>
      </aside>

      <header className="sticky top-0 z-30 border-b border-line bg-bg/80 backdrop-blur-xl">
        <div className="mx-auto flex h-14 max-w-[1360px] items-center gap-2 px-4 lg:px-8">
          <button className="icon-btn lg:!hidden" aria-label="菜单" onClick={() => setMenu(true)}><Menu size={18} /></button>
          <div className="lg:hidden"><Logo /></div>
          <button onClick={() => setPalette(true)} className="ml-auto flex h-9 items-center gap-2 rounded-xl border border-line bg-surface px-3 text-xs text-faint transition-colors hover:border-accent/40 lg:ml-0 lg:w-80">
            <Search size={14} />
            <span className="hidden sm:inline">搜索游戏或页面</span>
            <kbd className="kbd ml-auto hidden lg:inline">⌘K</kbd>
          </button>
          <div className="flex items-center gap-1 lg:ml-auto">
            <button className="icon-btn" aria-label="切换主题" title={`主题：${theme === "dark" ? "深色" : theme === "light" ? "浅色" : "跟随系统"}`}
              onClick={() => settings.set((s) => ({ ...s, theme: s.theme === "system" ? "light" : s.theme === "light" ? "dark" : "system" }))}><ThemeIcon size={16} /></button>
            <button className="icon-btn relative" aria-label={`通知，${unread} 条未读`} onClick={() => setBell(true)}>
              <Bell size={16} />
              {unread > 0 && <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-bad" />}
            </button>
          </div>
        </div>
        {(data.status === "loading" || data.loadingAll) && <div className="loading-bar" />}
      </header>

      <main className="mx-auto w-full max-w-[1360px] space-y-5 px-4 pb-32 pt-5 lg:px-8 lg:pb-16">
        {route.path === "/" && <Onboarding />}
        {children}
      </main>

      <nav className="fixed bottom-0 left-0 right-0 z-30 grid grid-cols-5 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
        {([["", "总览", Home], ["pulse", "动态", Radio], ["rank", "榜单", Flame], ["compare", "对比", Scale], ["shelf", "收藏", Bookmark]] as const).map(([p, l, Icon]) => (
          <a key={p} href={`#/${p}`} className={cn("flex flex-col items-center gap-0.5 py-2 text-[10px]", (route.parts[0] ?? "") === p ? "text-accent" : "text-faint")}>
            <Icon size={18} strokeWidth={1.6} />{l}
          </a>
        ))}
      </nav>

      {menu && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="fade-in absolute inset-0 bg-black/30" onClick={() => setMenu(false)} />
          <div className="absolute bottom-0 left-0 top-0 w-64 overflow-y-auto border-r border-line bg-surface p-4">
            <div className="mb-4 flex items-center justify-between"><Logo /><button className="icon-btn" aria-label="关闭菜单" onClick={() => setMenu(false)}><X size={17} /></button></div>
            <Nav notes={notes.length} changes={changes} onPick={() => setMenu(false)} />
          </div>
        </div>
      )}
      {top && <button className="icon-btn fixed bottom-20 right-4 z-30 !h-10 !w-10 border border-line !bg-surface shadow-pop lg:bottom-6" aria-label="回到顶部" onClick={() => scrollTo({ top: 0, behavior: "smooth" })}><ArrowUp size={16} /></button>}
      <CompareTray />
      <Toasts />
      <Notifications open={bell} onClose={() => setBell(false)} notes={notes} />
      {palette && <Palette close={() => setPalette(false)} />}
    </div>
  );
}
