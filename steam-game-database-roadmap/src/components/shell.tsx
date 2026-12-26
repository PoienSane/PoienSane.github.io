import {
  Activity, ArrowUp, ArrowUpRight, BarChart3, Bell, Bookmark, CircleHelp, Compass, CornerDownLeft, Dices, Flame, Gauge, Hash, Home, Keyboard,
  Library, Menu, Monitor, Moon, Radio, Scale, Search, Settings, Share2, Sun, Tag, Trash2, X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { loadAll, loadChanges, search, useData, type Changes, type Game } from "../lib/data";
import { askNotify, compare, go, num, recent, seenNotes, settings, toast, toasts, useNow, useRoute, watchlist, watchStatus, type Status } from "../lib";
import { ago, cn, copyText, today, useDebounced, yuan } from "../lib/util";
import { GameImage } from "./games";
import { Drawer, Empty, Modal } from "./ui";

export const NAV: { group: string; items: [string, string, typeof Home, string][] }[] = [
  { group: "发现", items: [["", "总览", Home, "h"], ["pulse", "增量动态", Radio, "p"], ["rank", "榜单", Flame, "r"], ["deals", "折扣", Tag, "d"], ["library", "游戏库", Library, "l"]] },
  { group: "分析", items: [["discover", "选游台", Compass, "x"], ["compare", "对比", Scale, "c"], ["tags", "标签", Hash, "t"], ["insights", "市场洞察", BarChart3, "i"]] },
  { group: "我的", items: [["shelf", "收藏夹", Bookmark, "s"], ["status", "数据状态", Gauge, "u"], ["settings", "设置", Settings, ","], ["help", "帮助与反馈", CircleHelp, "?"]] },
];
export const TITLES: Record<string, string> = {
  "": "总览", pulse: "增量动态", rank: "榜单", deals: "折扣", library: "游戏库", discover: "选游台", compare: "对比", tags: "标签",
  insights: "市场洞察", shelf: "收藏夹", status: "数据状态", settings: "设置", help: "帮助与反馈", game: "游戏详情", search: "搜索", tag: "标签详情",
};

export function useTheme() {
  const s = settings.use();
  useEffect(() => {
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const dark = s.theme === "dark" || (s.theme === "system" && mq.matches);
      const el = document.documentElement;
      el.classList.toggle("dark", dark);
      el.dataset.accent = s.accent;
      el.dataset.motion = s.motion ? "on" : "off";
      el.dataset.density = s.density;
      document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#0d0e12" : "#f6f7f9");
    };
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [s.theme, s.accent, s.motion, s.density]);
  return s.theme;
}

// ---------- 通知 ----------
export interface Note {
  key: string;
  g: Game;
  title: string;
  detail: string;
  tone: "good" | "accent" | "bad";
}
const QUIET: Status[] = ["own", "done"];
export function useNotes(): Note[] {
  const data = useData();
  const list = watchlist.use();
  return useMemo(() => {
    const out: Note[] = [];
    for (const w of list) {
      const g = data.byId.get(w.id);
      if (!g || QUIET.includes(watchStatus(w))) continue;
      if (w.target != null && g.price >= 0 && g.price <= w.target) {
        out.push({ key: `t${g.id}-${g.price}`, g, title: "到达目标价", detail: `现价 ${yuan(g.price)}，目标 ${yuan(w.target)}`, tone: "good" });
      } else if (g.discount >= 50) {
        out.push({ key: `d${g.id}-${g.price}`, g, title: `大折扣 -${g.discount}%`, detail: `${yuan(g.original)} → ${yuan(g.price)}`, tone: "accent" });
      } else if (g.discount > 0) {
        out.push({ key: `s${g.id}-${g.price}`, g, title: `正在打折 -${g.discount}%`, detail: `${yuan(g.original)} → ${yuan(g.price)}`, tone: "accent" });
      } else if (w.price > 0 && g.price >= 0 && g.price < w.price) {
        out.push({ key: `p${g.id}-${g.price}`, g, title: "比收藏时便宜", detail: `${yuan(w.price)} → ${yuan(g.price)}`, tone: "good" });
      } else if (g.flags & 64 && g.day === today()) {
        out.push({ key: `r${g.id}`, g, title: "今天发售", detail: "你收藏的游戏上线了", tone: "good" });
      }
    }
    return out.sort((a, b) => (b.tone === "good" ? 1 : 0) - (a.tone === "good" ? 1 : 0));
  }, [list, data.games]);
}

function Notifications({ open, onClose, notes }: { open: boolean; onClose: () => void; notes: Note[] }) {
  const seen = seenNotes.use();
  useEffect(() => {
    if (open && notes.length) seenNotes.set((s) => [...new Set([...s, ...notes.map((n) => n.key)])].slice(-400));
  }, [open]);
  return (
    <Drawer open={open} onClose={onClose} title="通知">
      {!notes.length ? (
        <Empty
          icon={<Bell size={16} />}
          title="暂时没有提醒"
          hint="在收藏夹里设置目标价；打折、到价或发售时会出现在这里，也可以开启浏览器提醒。"
          action={
            <>
              <a className="btn btn-primary" href="#/shelf" onClick={onClose}>打开收藏夹</a>
              <a className="btn" href="#/deals" onClick={onClose}>看看折扣</a>
            </>
          }
        />
      ) : (
        <div className="space-y-1">
          <div className="flex items-center justify-between pb-1">
            <span className="text-[11.5px] text-faint">{notes.length} 条 · 未读 {notes.filter((n) => !seen.includes(n.key)).length}</span>
            <button className="btn-ghost" onClick={() => seenNotes.set(notes.map((n) => n.key))}>全部标记已读</button>
          </div>
          {notes.map((n) => (
            <button
              key={n.key}
              className="row-hover flex w-full items-center gap-2.5 rounded-lg p-1.5 text-left"
              onClick={() => { onClose(); go(`/game/${n.g.id}`); }}
            >
              <GameImage g={n.g} kind="thumb" className="h-9 w-[64px]" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px]">{n.g.name}</span>
                <span className="block truncate text-[11px] text-faint">{n.detail}</span>
              </span>
              <span className={cn("shrink-0 text-[11.5px]", n.tone === "good" ? "text-good" : n.tone === "bad" ? "text-bad" : "text-accent")}>{n.title}</span>
              {!seen.includes(n.key) && <i className="h-1.5 w-1.5 shrink-0 rounded-full bg-bad" />}
            </button>
          ))}
        </div>
      )}
    </Drawer>
  );
}

function Toasts() {
  const list = toasts.use();
  return (
    <div className="pointer-events-none fixed bottom-20 right-3 z-[70] flex flex-col items-end gap-1.5 sm:bottom-6" role="status" aria-live="polite">
      {list.map((t) => (
        <div key={t.id} className="rise pointer-events-auto flex max-w-[88vw] items-center gap-2.5 rounded-xl border border-line bg-surface px-3 py-2 text-[13px] shadow-pop">
          <span className={cn("h-1.5 w-1.5 rounded-full", t.kind === "bad" ? "bg-bad" : t.kind === "warn" ? "bg-gold" : "bg-good")} />
          <span className="min-w-0">{t.text}</span>
          {t.undo && (
            <button
              className="ml-1 shrink-0 text-[12.5px] text-accent hover:underline"
              onClick={() => { t.undo!(); toasts.set((l) => l.filter((x) => x.id !== t.id)); }}
            >
              撤销
            </button>
          )}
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
    <nav className="space-y-2.5">
      {NAV.map((g) => (
        <div key={g.group}>
          <div className="px-2 pb-1 text-[10px] font-medium tracking-[0.14em] text-faint">{g.group}</div>
          {g.items.map(([path, label, Icon]) => {
            const on = cur === path;
            const badge = path === "shelf" ? notes : path === "compare" ? cmp : path === "pulse" ? (changes ? changes.counts.saleStart + changes.counts.priceDown : 0) : 0;
            return (
              <a
                key={path}
                href={`#/${path}`}
                onClick={onPick}
                aria-current={on ? "page" : undefined}
                className="rail-link"
                data-on={on}
              >
                <Icon size={15} strokeWidth={1.7} />
                {label}
                {badge > 0 && <span className={cn("ml-auto rounded-full px-1.5 text-[10px] leading-4", on ? "bg-accent/15" : "bg-raise text-mute")}>{badge > 999 ? num(badge) : badge}</span>}
              </a>
            );
          })}
        </div>
      ))}
    </nav>
  );
}

const Logo = ({ compact }: { compact?: boolean }) => (
  <a href="#/" className="flex items-center gap-2">
    <span className="grid h-7 w-7 place-items-center rounded-[9px] bg-accent text-white shadow-sm"><Activity size={15} strokeWidth={2.1} /></span>
    <span className={cn("text-[14px] font-semibold tracking-tight", compact && "hidden sm:inline")}>PlayPulse</span>
  </a>
);

function Onboarding({ onOpenHelp }: { onOpenHelp: () => void }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    try {
      setShow(!localStorage.getItem("pp.onboard3"));
    } catch {
      /* 隐私模式 */
    }
  }, []);
  if (!show) return null;
  const done = () => {
    try {
      localStorage.setItem("pp.onboard3", "1");
    } catch {
      /* 忽略 */
    }
    setShow(false);
  };
  return (
    <div className="card rise flex flex-wrap items-center gap-x-4 gap-y-1.5 px-3 py-2 text-[12px] text-mute">
      <b className="text-[12.5px] font-semibold text-fg">三步上手</b>
      <button className="flex items-center gap-1 hover:text-fg" onClick={onOpenHelp}><kbd className="kbd">⌘K</kbd> 搜索游戏、页面与操作</button>
      <span className="flex items-center gap-1"><Bookmark size={12} />收藏后可设目标价，到价提醒</span>
      <span className="flex items-center gap-1"><Scale size={12} />最多 6 款并排对比</span>
      <button className="btn ml-auto !h-6 !px-2 !text-[11.5px]" onClick={done}>知道了</button>
    </div>
  );
}

// ---------- 命令面板 ----------
type Cmd = { key: string; label: string; kind: string; icon: ReactNode; run: () => void; game?: Game; hint?: string };
function useCommands(): Cmd[] {
  const data = useData();
  const list = watchlist.use();
  return useMemo(() => {
    const cmds: Cmd[] = [];
    for (const group of NAV) for (const [path, label] of group.items) {
      cmds.push({ key: `go:${path}`, label: `打开${label}`, kind: "页面", icon: <ArrowUpRight size={13} />, run: () => go(`/${path}`), hint: group.group });
    }
    cmds.push(
      { key: "act:random", label: "随机推荐一款游戏", kind: "操作", icon: <Dices size={13} />, run: () => { const pool = data.games.filter((g) => g.count > 500 && g.pct >= 85); const g = pool[Math.floor(Math.random() * pool.length)]; if (g) go(`/game/${g.id}`); } },
      { key: "act:all", label: "载入全库（18 万+ 款）", kind: "操作", icon: <Library size={13} />, run: () => void loadAll().then(() => toast("全库已载入")) },
      { key: "act:theme", label: "切换主题（浅色 / 深色 / 跟随系统）", kind: "操作", icon: <Sun size={13} />, run: () => settings.set((s) => ({ ...s, theme: s.theme === "system" ? "light" : s.theme === "light" ? "dark" : "system" })) },
      { key: "act:share", label: "复制当前页链接", kind: "操作", icon: <Share2 size={13} />, run: () => void copyText(location.href, "链接已复制") },
      { key: "act:compare", label: "清空对比栏", kind: "操作", icon: <Trash2 size={13} />, run: () => { compare.set([]); toast("已清空对比栏"); } },
      { key: "act:notify", label: "开启浏览器提醒", kind: "操作", icon: <Bell size={13} />, run: () => void askNotify().then((ok) => toast(ok ? "已开启浏览器提醒" : "浏览器未授权提醒", undefined, ok ? "ok" : "warn")) },
    );
    if (list.length) cmds.push({ key: "act:shelf", label: `查看收藏夹（${list.length} 项）`, kind: "操作", icon: <Bookmark size={13} />, run: () => go("/shelf") });
    return cmds;
  }, [data.games.length, list.length]);
}

function Palette({ close, openHelp }: { close: () => void; openHelp: () => void }) {
  const [q, setQ] = useState("");
  const debounced = useDebounced(q, 90);
  const [i, setI] = useState(0);
  const commands = useCommands();
  const data = useData();
  const rec = recent.use().map((id) => data.byId.get(id)).filter(Boolean) as Game[];
  const games = useMemo(() => (debounced.trim() ? search(debounced, 7) : []), [debounced, data.version]);
  const cmds = useMemo(() => {
    const s = q.trim().toLowerCase();
    return commands.filter((c) => !s || c.label.toLowerCase().includes(s)).slice(0, s ? 5 : 12);
  }, [commands, q]);
  const items: Cmd[] = [
    ...games.map((g) => ({ key: `g${g.id}`, label: g.name, kind: "游戏", icon: <GameImage g={g} kind="thumb" className="h-6 w-11 !rounded" />, run: () => go(`/game/${g.id}`), game: g, hint: g.count ? `${num(g.count)} 评测 · ${yuan(g.price)}` : undefined })),
    ...cmds,
  ];
  useEffect(() => setI(0), [debounced, q]);
  const run = (c?: Cmd) => {
    if (!c) return;
    close();
    c.run();
  };
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const t = setTimeout(() => inputRef.current?.focus(), 20);
    return () => clearTimeout(t);
  }, []);
  return (
    <div className="fixed inset-0 z-[65] flex items-start justify-center p-3 pt-[10vh]">
      <div className="fade-in absolute inset-0 bg-black/45 backdrop-blur-[2px]" onClick={close} />
      <div className="rise relative w-full max-w-xl overflow-hidden rounded-xl border border-line bg-surface shadow-pop" role="dialog" aria-modal="true" aria-label="搜索">
        <div className="flex items-center gap-2 border-b border-line px-3 py-2">
          <Search size={15} className="text-faint" />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="搜索游戏、页面或操作（支持拼音首字母、AppID）"
            className="h-8 flex-1 bg-transparent text-[13.5px] outline-none placeholder:text-faint"
            aria-label="搜索"
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") { e.preventDefault(); setI((x) => Math.min(x + 1, items.length - 1)); }
              else if (e.key === "ArrowUp") { e.preventDefault(); setI((x) => Math.max(x - 1, 0)); }
              else if (e.key === "Enter" && !e.nativeEvent.isComposing) run(items[i]);
              else if (e.key === "Escape") close();
              else if (e.key === "Tab") { e.preventDefault(); setI((x) => (x + 1) % Math.max(1, items.length)); }
            }}
          />
          <kbd className="kbd">Esc</kbd>
        </div>
        <div className="max-h-[56vh] overflow-y-auto p-1.5">
          {!q && rec.length > 0 && (
            <>
              <div className="px-2 pb-1 pt-1.5 text-[10px] tracking-widest text-faint">最近浏览</div>
              <div className="mb-1 flex gap-1.5 overflow-x-auto px-1 pb-1.5">
                {rec.slice(0, 6).map((g) => (
                  <button key={g.id} className="group w-[92px] shrink-0 text-left" onClick={() => run({ key: `r${g.id}`, label: g.name, kind: "游戏", icon: null, run: () => go(`/game/${g.id}`) })}>
                    <GameImage g={g} className="aspect-[460/215] w-full transition-opacity group-hover:opacity-80" />
                    <span className="mt-0.5 block truncate text-[11px] text-mute">{g.name}</span>
                  </button>
                ))}
              </div>
            </>
          )}
          {items.length === 0 ? (
            <div className="px-3 py-6 text-center text-[12.5px] text-faint">
              没有匹配结果。
              <button className="ml-1 text-accent hover:underline" onClick={() => { close(); void loadAll().then(() => toast("全库已载入，再搜一次")); }}>载入全库再搜</button>
            </div>
          ) : (
            items.map((c, k) => (
              <button
                key={c.key}
                className={cn("flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left", k === i ? "bg-raise" : "hover:bg-raise/60")}
                onMouseEnter={() => setI(k)}
                onClick={() => run(c)}
              >
                <span className="grid h-7 w-11 shrink-0 place-items-center overflow-hidden rounded text-faint">{c.icon}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px]">{c.label}</span>
                  {c.hint && <span className="block truncate text-[11px] text-faint">{c.hint}</span>}
                </span>
                <span className="shrink-0 text-[10px] text-faint">{c.kind}</span>
                {k === i && <CornerDownLeft size={12} className="shrink-0 text-faint" />}
              </button>
            ))
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2.5 border-t border-line px-3 py-1.5 text-[11px] text-faint">
          <span className="flex items-center gap-1"><kbd className="kbd">↑</kbd><kbd className="kbd">↓</kbd> 选择</span>
          <span className="flex items-center gap-1"><kbd className="kbd">Enter</kbd> 打开</span>
          <button className="ml-auto flex items-center gap-1 hover:text-fg" onClick={() => { close(); openHelp(); }}><Keyboard size={11} />全部快捷键</button>
        </div>
      </div>
    </div>
  );
}

/** 顶部实时搜索：输入即出结果，Enter 进入搜索页，⌘K 仍可打开命令面板 */
function QuickSearch() {
  const data = useData();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [i, setI] = useState(0);
  const debounced = useDebounced(q, 110);
  const hits = useMemo(() => (debounced.trim() ? search(debounced, 6) : []), [debounced, data.version]);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    addEventListener("mousedown", away);
    return () => removeEventListener("mousedown", away);
  }, []);
  useEffect(() => setI(0), [debounced]);
  const pick = (id?: number) => {
    setOpen(false);
    setQ("");
    if (id) go(`/game/${id}`);
  };
  const submit = () => {
    if (!q.trim()) return;
    setOpen(false);
    go(`/search?q=${encodeURIComponent(q.trim())}`);
  };
  return (
    <div ref={box} className="relative hidden w-full max-w-[420px] sm:block">
      <div className={cn("flex h-8 items-center gap-1.5 rounded-lg border bg-surface px-2 transition-colors", open ? "border-accent/60" : "border-line")}>
        <Search size={14} className="shrink-0 text-faint" />
        <input
          value={q}
          onChange={(e) => { setQ(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setI((x) => Math.min(x + 1, hits.length - 1)); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setI((x) => Math.max(x - 1, 0)); }
            else if (e.key === "Enter" && !e.nativeEvent.isComposing) { if (hits[i] && open) pick(hits[i].id); else submit(); }
            else if (e.key === "Escape") { setOpen(false); (e.target as HTMLInputElement).blur(); }
          }}
          placeholder="搜索游戏名、拼音首字母或 AppID"
          aria-label="全站搜索"
          className="min-w-0 flex-1 bg-transparent text-[13.5px] outline-none placeholder:text-faint"
        />
        <button className="shrink-0" title="打开命令面板" aria-label="打开命令面板" onClick={() => document.dispatchEvent(new KeyboardEvent("keydown", { key: "k", metaKey: true, bubbles: true }))}>
          <kbd className="kbd">⌘K</kbd>
        </button>
      </div>
      {open && q.trim() && (
        <div className="absolute left-0 right-0 top-[38px] z-40 overflow-hidden rounded-lg border border-line bg-surface shadow-pop">
          {!hits.length ? (
            <div className="px-3 py-3 text-[12.5px] text-mute">
              没有匹配「{q.trim()}」的游戏
              <button className="ml-2 text-accent hover:underline" onClick={submit}>进入搜索页</button>
            </div>
          ) : (
            hits.map((g, idx) => (
              <button
                key={g.id}
                onMouseEnter={() => setI(idx)}
                onClick={() => pick(g.id)}
                className={cn("flex w-full items-center gap-2 px-2 py-1.5 text-left", idx === i ? "bg-raise" : "hover:bg-raise/70")}
              >
                <GameImage g={g} kind="thumb" className="h-7 w-12" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px]">{g.name}</span>
                  <span className="block text-[11.5px] text-faint">{g.count ? `${num(g.count)} 评测 · ${g.pct}%` : "暂无评测"}</span>
                </span>
                <span className="shrink-0 text-[12px] text-mute">{yuan(g.price)}</span>
              </button>
            ))
          )}
          <button className="flex w-full items-center justify-between border-t border-line px-2 py-1.5 text-[12px] text-mute hover:bg-raise" onClick={submit}>
            <span>搜索「{q.trim()}」的全部结果</span>
            <span className="text-faint">Enter</span>
          </button>
        </div>
      )}
    </div>
  );
}

/** 目录载入进度：后台把长尾分片补齐，让所有页面都能覆盖 19.5 万款 */
function CatalogChip() {
  const data = useData();
  const done = data.meta.shards.length > 0 && data.loadedShards >= data.meta.shards.length;
  const pct = done ? 100 : Math.round((data.loadedShards / Math.max(1, data.meta.shards.length)) * 100);
  return (
    <button
      className="hidden items-center gap-1.5 rounded-md px-1.5 py-1 text-[12px] text-mute transition-colors hover:text-fg md:inline-flex"
      title={done ? `已载入全库 ${num(data.games.length)} 款` : `长尾数据载入中：${data.loadedShards}/${data.meta.shards.length} 个分片`}
      onClick={() => void loadAll().then(() => toast(`全库 ${num(data.games.length)} 款已就绪`))}
    >
      <span className="relative grid h-3.5 w-3.5 place-items-center">
        <svg viewBox="0 0 12 12" className="absolute inset-0 -rotate-90">
          <circle cx="6" cy="6" r="5" fill="none" stroke="var(--line)" strokeWidth="2" />
          <circle cx="6" cy="6" r="5" fill="none" stroke="var(--accent)" strokeWidth="2" strokeDasharray={`${(pct / 100) * 31.4} 31.4`} strokeLinecap="round" />
        </svg>
      </span>
      <span className="tabular-nums">{num(data.games.length)}</span>
      <span className="hidden text-faint lg:inline">/ {num(data.meta.total)} 款</span>
    </button>
  );
}

/** 头部数据条：在线、折扣、新游、增量，一屏之内交代「现在发生了什么」 */
function LiveStrip({ changes }: { changes: Changes | null }) {
  const data = useData();
  useNow(30000);
  const meta = data.meta;
  const series = meta.site.series;
  const dayAgo = series.find((p) => p[0] >= Date.now() / 1000 - 86400 - 1800);
  const delta = dayAgo ? meta.site.online - dayAgo[1] : null;
  const todayN = meta.calendar[String(Math.floor(Date.now() / 86400000))] ?? 0;
  const items: [ReactNode, ReactNode, string | undefined][] = [
    [<span key="o" className="flex items-center gap-1.5"><i className="live-dot" />全站在线</span>, <b key="ov" className="flash rounded px-1 tabular-nums">{num(meta.site.online)}</b>, undefined],
    [<span key="d">正在打折</span>, <a key="dv" href="#/deals" className="tabular-nums hover:text-accent">{num(meta.onSale)}</a>, undefined],
    [<span key="n">今日发售</span>, <a key="nv" href="#/rank?tab=new" className="tabular-nums hover:text-accent">{num(todayN)}</a>, undefined],
    changes ? [<span key="c">本次增量</span>, <a key="cv" href="#/pulse" className="tabular-nums hover:text-accent">+{num(changes.counts.added)} 新收录 · {num(changes.counts.priceDown)} 降价</a>, undefined] : [<span key="c2">目录</span>, <a key="cv2" href="#/status" className="hover:text-accent">{num(meta.total)} 款 · {ago(meta.updatedAt)}更新</a>, undefined],
  ];
  return (
    <div className="border-b border-line bg-surface/40">
      <div className="no-scrollbar mx-auto flex max-w-[1480px] items-center gap-x-4 overflow-x-auto px-2.5 py-1 text-[12px] text-mute lg:px-5">
        {items.map(([label, value], i) => (
          <span key={i} className="flex shrink-0 items-center gap-1.5">
            {i > 0 && <i className="h-2.5 w-px bg-line-strong" />}
            {label}
            {value}
            {i === 0 && delta != null && delta !== 0 && (
              <span className={cn("text-[11.5px]", delta > 0 ? "text-good" : "text-bad")}>{delta > 0 ? "▲" : "▼"}{num(Math.abs(delta))}</span>
            )}
          </span>
        ))}
        <span className="ml-auto hidden shrink-0 text-[11.5px] text-faint lg:inline">数据来自 Steam 公开接口 · 每日自动刷新</span>
      </div>
    </div>
  );
}

function CompareTray() {
  const data = useData();
  const ids = compare.use();
  if (!ids.length) return null;
  return (
    <div className="fixed bottom-[62px] left-1/2 z-30 flex max-w-[calc(100vw-16px)] -translate-x-1/2 items-center gap-1.5 rounded-xl border border-line bg-surface/95 p-1.5 shadow-pop backdrop-blur lg:bottom-4">
      <span className="hidden pl-1 text-[11.5px] text-mute sm:block">对比</span>
      {ids.map((id) => {
        const g = data.byId.get(id);
        return (
          <span key={id} className="group relative">
            {g ? <GameImage g={g} kind="thumb" className="h-7 w-12 sm:w-[62px]" /> : <span className="block h-7 w-12 rounded-md bg-raise" />}
            <button className="absolute -right-1.5 -top-1.5 grid h-4 w-4 place-items-center rounded-full border border-line bg-surface text-mute hover:text-bad" aria-label="移除" onClick={() => compare.set(ids.filter((x) => x !== id))}><X size={9} /></button>
          </span>
        );
      })}
      <button className="btn btn-primary !h-8" disabled={ids.length < 2} onClick={() => go("/compare")}>{ids.length < 2 ? "再选一款" : `对比 ${ids.length} 款`}</button>
      <button className="icon-btn !h-8 !w-8" aria-label="清空对比" onClick={() => compare.set([])}><X size={14} /></button>
    </div>
  );
}

function Shortcuts({ open, close }: { open: boolean; close: () => void }) {
  const rows: [string, string][] = [
    ["⌘K / Ctrl+K / /", "打开搜索面板"],
    ["g 然后 h", "跳到总览（p 动态、r 榜单、d 折扣、l 游戏库、x 选游台、c 对比、s 收藏）"],
    ["?", "显示这个快捷键说明"],
    ["Esc", "关闭弹窗 / 抽屉"],
    ["↑ ↓ Enter", "在搜索结果中移动与打开"],
    ["Shift + 点击", "在新标签页打开游戏"],
  ];
  return (
    <Modal open={open} onClose={close} title="键盘快捷键" footer={<button className="btn" onClick={close}>知道了</button>}>
      <dl className="space-y-2">
        {rows.map(([k, v]) => (
          <div key={k} className="flex flex-wrap items-baseline gap-2 border-b border-line pb-1.5 last:border-0">
            <dt className="min-w-28 font-mono text-[12px] text-accent">{k}</dt>
            <dd className="min-w-0 flex-1 text-[12.5px] text-mute">{v}</dd>
          </div>
        ))}
      </dl>
    </Modal>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const data = useData();
  const route = useRoute();
  const [palette, setPalette] = useState(false);
  const [bell, setBell] = useState(false);
  const [menu, setMenu] = useState(false);
  const [help, setHelp] = useState(false);
  const [top, setTop] = useState(false);
  const [changes, setChanges] = useState<Changes | null>(null);
  const [online, setOnline] = useState(typeof navigator === "undefined" ? true : navigator.onLine);
  const notes = useNotes();
  const seen = seenNotes.use();
  const unread = notes.filter((n) => !seen.includes(n.key)).length;
  const now = useNow(60000);

  useEffect(() => { void loadChanges().then(setChanges); }, []);
  useEffect(() => {
    window.scrollTo(0, 0);
    setMenu(false);
  }, [route.path]);
  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    addEventListener("online", up);
    addEventListener("offline", down);
    return () => { removeEventListener("online", up); removeEventListener("offline", down); };
  }, []);
  useEffect(() => {
    let g = 0;
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing = !!t && (/INPUT|TEXTAREA|SELECT/.test(t.tagName) || t.isContentEditable);
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPalette((v) => !v); return; }
      if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "/") { e.preventDefault(); setPalette(true); }
      else if (e.key === "?") { e.preventDefault(); setHelp(true); }
      else if (e.key === "g") g = Date.now();
      else if (Date.now() - g < 900) {
        const hit = NAV.flatMap((x) => x.items).find((x) => x[3] === e.key);
        if (hit) go("/" + hit[0]);
        g = 0;
      }
    };
    const scroll = () => setTop(scrollY > 720);
    addEventListener("keydown", key);
    addEventListener("scroll", scroll, { passive: true });
    return () => { removeEventListener("keydown", key); removeEventListener("scroll", scroll); };
  }, []);
  // 浏览器提醒：同一条只弹一次
  useEffect(() => {
    if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
    const fresh = notes.filter((n) => !seen.includes(n.key)).slice(0, 2);
    if (!fresh.length) return;
    fresh.forEach((n) => {
      try {
        new Notification(`${n.g.name} · ${n.title}`, { body: n.detail, tag: n.key });
      } catch {
        /* Safari 等必须用 ServiceWorker 的环境直接跳过 */
      }
    });
    seenNotes.set((x) => [...x, ...fresh.map((n) => n.key)].slice(-400));
  }, [notes]);

  const ThemeIcon = theme === "dark" ? Moon : theme === "light" ? Sun : Monitor;
  const cur = route.parts[0] ?? "";
  return (
    <div className="min-h-screen lg:pl-[214px]">
      <aside className="fixed bottom-0 left-0 top-0 z-20 hidden w-[214px] flex-col border-r border-line bg-surface/60 backdrop-blur lg:flex">
        <div className="px-3 py-2"><Logo /></div>
        <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto px-2 pb-3"><Nav notes={unread} changes={changes} /></div>
        <div className="border-t border-line px-3.5 py-2 text-[11px] leading-4 text-faint">
          {data.status === "loading" && data.games.length === 0 ? "正在读取数据…" : (
            <>
              <div className="flex items-center gap-1.5">
                <i className={cn("h-1.5 w-1.5 rounded-full", data.status === "ready" ? "bg-good" : "bg-gold")} />
                {data.status === "ready" ? "目录已就绪" : "离线样本"}
                <span className="ml-auto">{num(data.meta.total)} 款</span>
              </div>
              <div className="mt-0.5">更新于 {ago(data.meta.updatedAt)}</div>
              {data.meta.details ? <div>含详情 {num(data.meta.details)} 款</div> : null}
            </>
          )}
        </div>
      </aside>

      <header className="sticky top-0 z-30 border-b border-line bg-bg/90 backdrop-blur-xl">
        <div className="mx-auto flex h-[54px] max-w-[1480px] items-center gap-2 px-2.5 lg:px-5">
          <button className="icon-btn lg:!hidden" aria-label="菜单" onClick={() => setMenu(true)}><Menu size={18} /></button>
          <div className="lg:hidden"><Logo compact /></div>
          <QuickSearch />
          <div className="ml-auto flex items-center gap-0.5">
            <CatalogChip />
            {changes && (
              <a href="#/pulse" className="hidden items-center gap-1.5 rounded-md px-1.5 py-1 text-[12px] text-mute transition-colors hover:text-accent md:inline-flex" title="最近一次爬取的变化">
                <i className="live-dot" />
                {ago(changes.to)}更新
              </a>
            )}
            <button
              className="icon-btn"
              aria-label="切换主题"
              title={`主题：${theme === "dark" ? "深色" : theme === "light" ? "浅色" : "跟随系统"}`}
              onClick={() => settings.set((x) => ({ ...x, theme: x.theme === "system" ? "light" : x.theme === "light" ? "dark" : "system" }))}
            >
              <ThemeIcon size={15} />
            </button>
            <button className="icon-btn relative" aria-label={`通知，${unread} 条未读`} onClick={() => setBell(true)}>
              <Bell size={15} />
              {unread > 0 && <span className="absolute right-1 top-1 grid h-3 min-w-3 place-items-center rounded-full bg-bad px-0.5 text-[8px] font-semibold text-white">{unread > 9 ? "9+" : unread}</span>}
            </button>
            <button className="icon-btn hidden sm:grid" aria-label="快捷键" title="快捷键（?）" onClick={() => setHelp(true)}><Keyboard size={15} /></button>
            <a className="icon-btn" aria-label="设置" title="设置" href="#/settings"><Settings size={15} /></a>
          </div>
        </div>
        {(data.status === "loading" || data.loadingAll) && <div className="loading-bar" />}
      </header>

      <LiveStrip changes={changes} />

      {!online && (
        <div className="bg-gold/15 px-3 py-1 text-center text-[12px] text-gold">当前处于离线状态：已加载的目录仍可浏览，实时数据与云端同步会稍后重试。</div>
      )}

      <main className="mx-auto w-full max-w-[1480px] space-y-2.5 px-2.5 pb-28 pt-2.5 lg:px-5 lg:pb-12">
        {cur === "" && <Onboarding onOpenHelp={() => setHelp(true)} />}
        {children}
        <footer className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line pt-3 pb-1 text-[11px] text-faint">
          <span>PlayPulse · 数据来自 Steam 公开接口</span>
          <span>目录 {num(data.meta.total)} 款 · 详情 {num(data.meta.details ?? 0)} 款</span>
          <a className="hover:text-accent" href="https://store.steampowered.com/" target="_blank" rel="noreferrer">Steam</a>
          <a className="hover:text-accent" href="#/help">数据说明与反馈</a>
          <span className="ml-auto">页面渲染于 {new Date(now).toLocaleTimeString("zh-CN", { hour12: false })}</span>
        </footer>
      </main>

      <nav className="fixed bottom-0 left-0 right-0 z-30 grid grid-cols-5 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
        {([["", "总览", Home], ["pulse", "动态", Radio], ["rank", "榜单", Flame], ["compare", "对比", Scale], ["shelf", "收藏", Bookmark]] as const).map(([p, l, Icon]) => (
          <a key={p} href={`#/${p}`} className={cn("flex flex-col items-center gap-0.5 py-1.5 text-[10px]", cur === p ? "text-accent" : "text-faint")}>
            <Icon size={17} strokeWidth={1.7} />{l}
          </a>
        ))}
      </nav>

      {menu && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="fade-in absolute inset-0 bg-black/40" onClick={() => setMenu(false)} />
          <div className="slide-in absolute bottom-0 left-0 top-0 w-64 overflow-y-auto border-r border-line bg-surface p-3">
            <div className="mb-3 flex items-center justify-between"><Logo /><button className="icon-btn" aria-label="关闭菜单" onClick={() => setMenu(false)}><X size={16} /></button></div>
            <Nav notes={unread} changes={changes} onPick={() => setMenu(false)} />
            <div className="mt-3 border-t border-line pt-2 text-[11px] text-faint">更新于 {ago(data.meta.updatedAt)} · {num(data.meta.total)} 款</div>
          </div>
        </div>
      )}

      {top && (
        <button className="icon-btn fixed bottom-[74px] right-3 z-30 !h-9 !w-9 border border-line !bg-surface shadow-pop lg:bottom-4" aria-label="回到顶部" onClick={() => scrollTo({ top: 0, behavior: "smooth" })}>
          <ArrowUp size={15} />
        </button>
      )}
      <CompareTray />
      <Toasts />
      <Notifications open={bell} onClose={() => setBell(false)} notes={notes} />
      {palette && <Palette close={() => setPalette(false)} openHelp={() => setHelp(true)} />}
      <Shortcuts open={help} close={() => setHelp(false)} />
    </div>
  );
}
