import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { board, search, similar, useData, tagsOf } from "../lib/data";
import { ago, dateTime, num } from "../lib/format";
import { navigate, useRoute } from "../lib/router";
import { useStore } from "../lib/store";
import { Spark } from "./charts";
import { IBookmark, IClose, ICommand, ICompare, IData, IDiscover, IHome, IInsight, IMoon, ISearch, ISun, ITag, ITrophy, IUser } from "./icons";
import { Actions, Btn, Chip, GameImage, IconBtn, PriceTag, cx } from "./ui";

const NAV = [
  { to: "/", key: "h", label: "首页", icon: IHome },
  { to: "/rankings", key: "r", label: "榜单", icon: ITrophy },
  { to: "/deals", key: "d", label: "折扣", icon: ITag },
  { to: "/discover", key: "f", label: "发现", icon: IDiscover },
  { to: "/compare", key: "c", label: "对比", icon: ICompare },
  { to: "/insights", key: "i", label: "洞察", icon: IInsight },
  { to: "/me", key: "m", label: "我的", icon: IUser },
];

function Palette({ onClose }: { onClose: () => void }) {
  const { games, cat } = useData();
  const s = useStore();
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const items = useMemo(() => {
    const found = q ? search(games, q, 8) : board(games, "online").slice(0, 5);
    const lq = q.trim().toLowerCase();
    const tags = lq ? Object.entries(cat.tags).filter(([, n]) => n.toLowerCase().includes(lq)).slice(0, 4) : [];
    const pages = [...NAV.map((n) => ({ label: n.label, hint: "G " + n.key.toUpperCase(), run: () => navigate(n.to) })), { label: "数据状态", hint: "G S", run: () => navigate("/status") }];
    const actions = [
      { label: "切换深浅主题", hint: "T", run: () => s.setPrefs({ theme: s.prefs.theme === "dark" ? "light" : "dark" }) },
      { label: "手气不错：随机一款高分游戏", hint: "", run: () => { const l = games.filter((g) => g.m.worth >= 70); if (l.length) navigate(`/game/${l[Math.floor(Math.random() * l.length)].id}`); } },
    ];
    return [
      ...found.map((g) => ({ group: q ? "游戏" : "热门游戏", label: g.n, hint: g.ccu ? num(g.ccu) + " 在线" : "", g, run: () => navigate(`/game/${g.id}`) })),
      ...tags.map(([id, n]) => ({ group: "标签", label: n, hint: "筛选", g: undefined, run: () => navigate(`/discover?tags=${id}`) })),
      ...pages.filter((p) => !lq || p.label.includes(lq)).map((p) => ({ group: "页面", g: undefined, ...p })),
      ...actions.filter((p) => !lq || p.label.includes(lq)).map((p) => ({ group: "操作", g: undefined, ...p })),
    ];
  }, [q, games, cat, s]);
  useEffect(() => setSel(0), [q]);
  useEffect(() => { listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" }); }, [sel]);
  const run = (i: number) => { items[i]?.run(); onClose(); };
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 p-4 pt-[10vh] backdrop-blur-sm" onClick={onClose}>
      <div role="dialog" aria-label="命令面板" className="fade-up w-full max-w-xl overflow-hidden rounded-xl border border-line bg-surface shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 border-b border-line px-4">
          <span className="text-faint"><ISearch size={16} /></span>
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="中文名、英文名、拼音首字母或 AppID" aria-label="搜索"
            className="w-full bg-transparent py-3 outline-none"
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") { e.preventDefault(); setSel((v) => Math.min(items.length - 1, v + 1)); }
              if (e.key === "ArrowUp") { e.preventDefault(); setSel((v) => Math.max(0, v - 1)); }
              if (e.key === "Enter" && !e.nativeEvent.isComposing) run(sel);
              if (e.key === "Escape") onClose();
            }} />
          <IconBtn label="关闭" onClick={onClose}><IClose size={16} /></IconBtn>
        </div>
        <div ref={listRef} className="max-h-[60vh] overflow-y-auto p-2">
          {items.map((it, i) => (
            <div key={it.group + it.label + i}>
              {it.group !== items[i - 1]?.group && <div className="px-2 pb-1 pt-2 text-xs text-faint">{it.group}</div>}
              <button type="button" aria-selected={i === sel} onMouseMove={() => setSel(i)} onClick={() => run(i)}
                className={cx("flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left", i === sel && "bg-surface2")}>
                {it.g && <GameImage g={it.g} className="h-7 w-[60px] rounded" />}
                <span className="min-w-0 flex-1 truncate">{it.label}</span>
                <span className="text-xs text-faint">{it.hint}</span>
              </button>
            </div>
          ))}
          {!items.length && <p className="p-6 text-center text-sm text-sub">没有找到。可在「我的」页面请求追踪新游戏。</p>}
        </div>
      </div>
    </div>
  );
}

function Preview() {
  const s = useStore();
  const { byId, cat, games } = useData();
  const g = s.preview != null ? byId.get(s.preview) : null;
  if (!g) return null;
  const close = () => s.setPreview(null);
  return (
    <div className="fixed inset-0 z-40 bg-black/40" onClick={close}>
      <aside role="dialog" aria-label={g.n + " 预览"} className="slide-in absolute right-0 top-0 h-full w-full max-w-sm overflow-y-auto border-l border-line bg-surface p-4" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between"><b className="truncate">{g.n}</b><IconBtn label="关闭" onClick={close}><IClose size={16} /></IconBtn></div>
        <GameImage g={g} kind="header" className="aspect-[460/215] w-full rounded-lg" />
        <div className="mt-3 flex items-center justify-between"><PriceTag g={g} /><Actions g={g} /></div>
        <p className="mt-2 text-xs leading-relaxed text-sub">{g.desc}</p>
        <div className="mt-2 flex flex-wrap gap-1">{tagsOf(cat, g, 6).map((t) => <Chip key={t}>{t}</Chip>)}</div>
        <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
          {[["当前在线", num(g.ccu)], ["好评率", g.m.rate != null ? Math.round(g.m.rate * 100) + "%" : "—"], ["入手分", g.m.worth]].map(([k, v]) => (
            <div key={k} className="rounded-lg bg-surface2 py-2"><dt className="text-xs text-faint">{k}</dt><dd className="text-lg font-semibold">{v}</dd></div>
          ))}
        </dl>
        {g.dy && g.dy.length > 1 && <div className="mt-4"><div className="mb-1 text-xs text-faint">近 30 天每日评价数</div><Spark data={g.dy.map((d) => d[1] + d[2])} w={340} h={56} /></div>}
        <div className="mt-4 text-xs text-faint">相似游戏</div>
        {similar(games, g, 3).map((x) => (
          <button key={x.g.id} type="button" onClick={() => s.setPreview(x.g.id)} className="flex w-full items-center gap-2 rounded-lg py-1.5 text-left hover:bg-surface2">
            <GameImage g={x.g} className="h-7 w-[60px] rounded" /><span className="min-w-0 flex-1 truncate">{x.g.n}</span>
          </button>
        ))}
        <div className="mt-4"><Btn primary className="w-full" onClick={() => { close(); navigate(`/game/${g.id}`); }}>查看完整详情</Btn></div>
      </aside>
    </div>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const route = useRoute();
  const s = useStore();
  const { cat, games, byId, source, live } = useData();
  const [palette, setPalette] = useState(false);
  const [help, setHelp] = useState(false);
  const gPressed = useRef(0);
  const current = "/" + (route.parts[0] ?? "");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPalette((v) => !v); return; }
      if (e.key === "Escape") { setPalette(false); setHelp(false); s.setPreview(null); return; }
      if (e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).closest("input, textarea, select")) return;
      const k = e.key.toLowerCase();
      if (k === "/") { e.preventDefault(); setPalette(true); }
      else if (k === "?") setHelp(true);
      else if (Date.now() - gPressed.current < 1000) {
        const n = NAV.find((x) => x.key === k);
        if (n) navigate(n.to);
        if (k === "s") navigate("/status");
        gPressed.current = 0;
      } else if (k === "g") gPressed.current = Date.now();
      else if (k === "t") s.setPrefs({ theme: s.prefs.theme === "dark" ? "light" : "dark" });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [s]);

  const online = live ?? cat.site[cat.site.length - 1]?.[1];
  const dayAgo = cat.site.find((p) => p[0] >= (cat.site[cat.site.length - 1]?.[0] ?? 0) - 86400)?.[1];
  const playing = games.reduce((a, g) => a + (g.ccu ?? 0), 0);
  const onSale = games.filter((g) => g.pr && g.pr[2] > 0).length;
  const fresh = games.filter((g) => g.m.days != null && g.m.days <= 30).length;
  const stale = Date.now() / 1000 - cat.at > 3 * 3600;

  return (
    <div className="min-h-screen pb-20 md:pb-0">
      <header className="sticky top-0 z-30 border-b border-line bg-bg/85 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-[1440px] items-center gap-4 px-4">
          <a href="#/" className="flex items-center gap-2 font-semibold">
            <svg width="22" height="22" viewBox="0 0 22 22" fill="none" aria-hidden><rect x="1" y="1" width="20" height="20" rx="6" stroke="var(--accent)" strokeWidth="1.5" /><path d="M5 13l3-4 3 6 2.5-8L17 11" stroke="var(--accent)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
            PlayPulse
          </a>
          <nav className="hidden gap-1 md:flex">
            {NAV.slice(1, 6).map((n) => (
              <a key={n.to} href={"#" + n.to} aria-current={current === n.to ? "page" : undefined}
                className={cx("rounded-lg px-3 py-1.5", current === n.to ? "bg-surface2 font-semibold" : "text-sub hover:text-ink")}>{n.label}</a>
            ))}
          </nav>
          <button type="button" onClick={() => setPalette(true)} className="ml-auto flex min-w-0 items-center gap-2 rounded-lg border border-line bg-surface px-3 py-1.5 text-faint hover:text-sub sm:w-72">
            <ISearch size={16} /><span className="hidden flex-1 truncate text-left sm:block">搜索游戏、标签…</span>
            <span className="hidden items-center gap-0.5 text-xs sm:flex"><ICommand size={14} />K</span>
          </button>
          <div className="flex">
            <IconBtn label="切换主题 (T)" onClick={() => s.setPrefs({ theme: s.prefs.theme === "dark" ? "light" : "dark" })}>{s.prefs.theme === "dark" ? <ISun size={16} /> : <IMoon size={16} />}</IconBtn>
            <IconBtn label="数据状态" onClick={() => navigate("/status")} active={current === "/status"}><IData size={16} /></IconBtn>
            <IconBtn label="我的关注" onClick={() => navigate("/me")} active={current === "/me"} className="hidden md:inline-grid"><IBookmark size={16} /></IconBtn>
          </div>
        </div>
        <div className="border-t border-line">
          <div className="scrollbar-none mx-auto flex max-w-[1440px] items-center gap-4 overflow-x-auto whitespace-nowrap px-4 py-1.5 text-xs text-sub">
            <span className="flex items-center gap-1.5"><i className={stale ? "size-1.5 rounded-full bg-gold" : "live-dot"} />{source === "cloud" ? "云端数据" : "内置快照"}</span>
            <span>Steam 在线 <b className="text-ink">{num(online)}</b> {dayAgo && online ? <span className={online >= dayAgo ? "text-up" : "text-down"}>{online >= dayAgo ? "▴" : "▾"}{Math.abs((online / dayAgo - 1) * 100).toFixed(1)}%</span> : null}</span>
            <span>追踪游戏在玩 <b className="text-ink">{num(playing)}</b></span>
            <span>30 天内新游 <b className="text-ink">{fresh}</b></span>
            <span>折扣中 <b className="text-ink">{onSale}</b></span>
            <span className="ml-auto" title={dateTime(cat.at)}>更新于 {ago(cat.at)}</span>
          </div>
        </div>
      </header>

      <main key={current + (route.parts[1] ?? "")} className="fade-up mx-auto max-w-[1440px] space-y-4 px-4 py-4">{children}</main>

      <footer className="mx-auto max-w-[1440px] px-4 pb-24 pt-6 text-xs text-faint md:pb-8">
        <div className="flex flex-wrap justify-between gap-2 border-t border-line pt-4">
          <span>数据来自 Steam 公开接口、SteamSpy（估算）与 exchangerate-api.com 汇率。本站与 Valve 无关联，价格以 Steam 为准。</span>
          <span><a href="#/status" className="hover:text-ink">数据状态</a> · <button type="button" onClick={() => setHelp(true)} className="hover:text-ink">快捷键 ?</button></span>
        </div>
      </footer>

      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-6 border-t border-line bg-surface md:hidden">
        {NAV.filter((n) => n.to !== "/compare").map((n) => (
          <a key={n.to} href={"#" + n.to} className={cx("flex flex-col items-center gap-0.5 py-2 text-[11px]", current === n.to ? "text-accent" : "text-faint")}><n.icon size={16} />{n.label}</a>
        ))}
      </nav>

      {s.compare.length > 0 && current !== "/compare" && (
        <div className="fade-up fixed bottom-16 left-1/2 z-30 flex w-max max-w-[95vw] -translate-x-1/2 items-center gap-2 rounded-xl border border-line bg-surface p-2 shadow-2xl md:bottom-4">
          {s.compare.map((id) => { const g = byId.get(id); return g ? (
            <button key={id} type="button" title={"移除 " + g.n} onClick={() => s.toggleCompare(id)} className="shrink-0"><GameImage g={g} className="h-9 w-12 rounded sm:w-20" /></button>
          ) : null; })}
          <Btn primary disabled={s.compare.length < 2} onClick={() => navigate(`/compare?ids=${s.compare.join(",")}`)} className="whitespace-nowrap">对比 {s.compare.length}/4</Btn>
          <IconBtn label="清空" onClick={() => s.setCompare([])}><IClose size={16} /></IconBtn>
        </div>
      )}

      <div className="pointer-events-none fixed bottom-32 right-4 z-50 flex flex-col items-end gap-2 md:bottom-4" aria-live="polite">
        {s.toasts.map((t) => (
          <div key={t.id} className="fade-up pointer-events-auto flex items-center gap-3 rounded-lg border border-line bg-surface px-4 py-2 shadow-xl">
            {t.text}{t.undo && <button type="button" className="font-semibold text-accent" onClick={t.undo}>撤销</button>}
          </div>
        ))}
      </div>

      <Preview />
      {palette && <Palette onClose={() => setPalette(false)} />}
      {help && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4" onClick={() => setHelp(false)}>
          <div className="w-72 rounded-xl border border-line bg-surface p-4" onClick={(e) => e.stopPropagation()}>
            <div className="mb-2 flex items-center justify-between"><b>快捷键</b><IconBtn label="关闭" onClick={() => setHelp(false)}><IClose size={16} /></IconBtn></div>
            {[["Ctrl / ⌘ K", "命令面板"], ["/", "搜索"], ["T", "切换主题"], ["G 然后 H/R/D/F/C/I/M/S", "跳转页面"], ["Esc", "关闭弹层"]].map(([k, v]) => (
              <div key={k} className="flex justify-between border-b border-line py-1.5 text-xs last:border-0"><kbd className="text-sub">{k}</kbd><span>{v}</span></div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
