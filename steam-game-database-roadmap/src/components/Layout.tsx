import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { cn } from "../utils/cn";
import { ago, compare, go, num, settings, share, toasts, toggleCompare, useRoute } from "../lib/app";
import { loadAll, search, similar, useData, type Game } from "../lib/data";
import { sb } from "../lib/supabase";
import { Actions, GameImage, Price, Rating, TagList } from "./ui";
import { ICheck, IClose, ICommand, ICompare, IDiscover, IHome, IInsight, ILibrary, IMoon, IRank, IRight, ISearch, ISettings, IStatus, ISun, ITag, IUser, IWatch, IShare } from "./icons";

const NAV: [string, string, typeof IHome][] = [["", "首页", IHome], ["rank", "榜单", IRank], ["deals", "折扣", ITag], ["discover", "发现", IDiscover], ["library", "全库", ILibrary], ["compare", "对比", ICompare], ["insights", "洞察", IInsight]];

function useTheme() {
  const s = settings.use();
  const [sys, setSys] = useState(() => matchMedia("(prefers-color-scheme: dark)").matches);
  useEffect(() => {
    const q = matchMedia("(prefers-color-scheme: dark)");
    const f = () => setSys(q.matches);
    q.addEventListener("change", f);
    return () => q.removeEventListener("change", f);
  }, []);
  const dark = s.theme === "system" ? sys : s.theme === "dark";
  useEffect(() => { document.documentElement.dataset.theme = dark ? "dark" : "light"; }, [dark]);
  return { dark, toggle: () => settings.set({ ...s, theme: dark ? "light" : "dark" }) };
}

function LiveBar() {
  const { meta, status } = useData();
  const [online, setOnline] = useState<{ online: number; ingame: number } | null>(null);
  useEffect(() => {
    const ch = sb.channel("site").on("postgres_changes", { event: "INSERT", schema: "public", table: "pp_site_stats" }, (p) => setOnline(p.new as { online: number; ingame: number })).subscribe();
    sb.from("pp_site_stats").select("online,ingame,ts").order("ts", { ascending: false }).limit(1).then(({ data }) => {
      if (data?.[0] && Date.parse(data[0].ts) / 1000 > meta.updatedAt) setOnline(data[0]);
    });
    return () => void sb.removeChannel(ch);
  }, []);
  const items = [["Steam 在线", num(online?.online ?? meta.site.online)], ["游戏中", num(online?.ingame ?? meta.site.ingame)], ["收录游戏", num(meta.total)], ["折扣中", num(meta.onSale)]];
  return (
    <div className="border-b border-line text-xs">
      <div className="no-scrollbar mx-auto flex h-8 max-w-[1440px] items-center gap-4 overflow-x-auto whitespace-nowrap px-4">
        <span className="flex items-center gap-1.5 text-mute"><i className="live-dot" />{status === "fallback" ? "离线样本" : "数据"}</span>
        {items.map(([l, v]) => <span key={l} className="text-mute">{l} <b className="text-fg">{v}</b></span>)}
        <a href="#/status" className="ml-auto text-faint hover:text-fg">目录更新于 {ago(meta.updatedAt)}</a>
      </div>
    </div>
  );
}

function Palette({ close }: { close: () => void }) {
  const data = useData();
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const items = useMemo(() => {
    const games = search(q, 9).map((g) => ({ group: "游戏", label: g.name, to: `/game/${g.id}`, g: g as Game | undefined }));
    const pages = [...NAV, ["me", "我的关注", IWatch] as const, ["status", "数据状态", IStatus] as const, ["setup", "部署与 Supabase 设置", ISettings] as const]
      .filter(([, l]) => !q || l.includes(q)).map(([p, l]) => ({ group: "页面", label: l, to: `/${p}`, g: undefined }));
    const tags = q ? Object.entries(data.meta.tags).filter(([, n]) => n.toLowerCase().includes(q.toLowerCase())).slice(0, 5).map(([id, n]) => ({ group: "标签", label: n, to: `/library?tag=${id}`, g: undefined })) : [];
    return [...games, ...tags, ...pages];
  }, [q, data.version]);
  useEffect(() => { void loadAll(); }, []);
  useEffect(() => setSel(0), [q]);
  const pick = (to: string) => { close(); go(to); };
  return (
    <div className="fixed inset-0 z-50 bg-black/50 p-4 pt-[10vh] backdrop-blur-sm" onClick={close}>
      <div className="card fade mx-auto max-w-xl overflow-hidden shadow-2xl" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="搜索">
        <div className="flex items-center gap-2 border-b border-line px-4">
          <ISearch className="text-mute" />
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="游戏名、拼音首字母、AppID、商店链接、标签" className="h-12 flex-1 bg-transparent outline-none"
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") { e.preventDefault(); setSel(Math.min(sel + 1, items.length - 1)); }
              if (e.key === "ArrowUp") { e.preventDefault(); setSel(Math.max(sel - 1, 0)); }
              if (e.key === "Enter" && items[sel]) pick(items[sel].to);
              if (e.key === "Escape") close();
            }} />
          <kbd className="text-xs text-faint">Esc</kbd>
        </div>
        <div className="max-h-[60vh] overflow-y-auto p-2">
          {data.loadingAll && <div className="px-2 py-1 text-xs text-faint">正在载入全库（{data.games.length.toLocaleString()} 款）…</div>}
          {items.map((it, i) => (
            <div key={it.group + it.to}>
              {items[i - 1]?.group !== it.group && <div className="px-2 pb-1 pt-2 text-xs text-faint">{it.group}</div>}
              <button className={cn("flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left", sel === i && "bg-raise")} onMouseEnter={() => setSel(i)} onClick={() => pick(it.to)}>
                {it.g && <GameImage g={it.g} className="h-8 w-16" />}
                <span className="min-w-0 flex-1 truncate">{it.label}</span>
                {it.g && <Price g={it.g} className="text-xs" />}
              </button>
            </div>
          ))}
          {!items.length && <div className="p-6 text-center text-mute">没有匹配结果</div>}
        </div>
      </div>
    </div>
  );
}

export function Preview({ g, close }: { g: Game; close: () => void }) {
  const sim = useMemo(() => similar(g, 4), [g.id]);
  return (
    <div className="fixed inset-0 z-40 bg-black/40" onClick={close}>
      <aside className="slide absolute inset-y-0 right-0 w-full max-w-md overflow-y-auto border-l border-line bg-surface p-4" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={g.name}>
        <div className="mb-3 flex items-center justify-between"><b className="truncate">{g.name}</b><button className="icon-btn" onClick={close} aria-label="关闭"><IClose /></button></div>
        <GameImage g={g} className="aspect-[460/215] w-full" />
        <div className="mt-3 flex items-center justify-between"><Rating pct={g.pct} count={g.count} /><Price g={g} /></div>
        <div className="mt-2"><TagList g={g} n={5} /></div>
        <div className="my-3 grid grid-cols-3 divide-x divide-line rounded-lg border border-line text-center">
          {[["当前在线", num(g.players)], ["中文区好评", g.cnPct < 0 ? "—" : g.cnPct + "%"], ["入手分", String(g.value)]].map(([l, v]) => <div key={l} className="p-2"><div className="text-xs text-mute">{l}</div><b>{v}</b></div>)}
        </div>
        <div className="flex items-center gap-2">
          <button className="btn btn-primary flex-1" onClick={() => { close(); go(`/game/${g.id}`); }}>查看完整详情 <IRight /></button>
          <Actions g={g} />
        </div>
        <div className="mb-2 mt-5 text-xs text-mute">相似游戏</div>
        {sim.map((s) => (
          <button key={s.g.id} className="flex w-full items-center gap-3 rounded-lg p-1.5 text-left hover:bg-raise" onClick={() => { close(); go(`/game/${s.g.id}`); }}>
            <GameImage g={s.g} className="h-10 w-20" /><span className="min-w-0 flex-1"><span className="block truncate">{s.g.name}</span><Rating pct={s.g.pct} count={s.g.count} /></span>
          </button>
        ))}
      </aside>
    </div>
  );
}

export function Layout({ children }: { children: ReactNode }) {
  const route = useRoute();
  const data = useData();
  const { dark, toggle } = useTheme();
  const [palette, setPalette] = useState(false);
  const [help, setHelp] = useState(false);
  const cmp = compare.use();
  const t = toasts.use();
  const current = route.parts[0] ?? "";
  const gKey = useRef(0);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const typing = /INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName);
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPalette((p) => !p); return; }
      if (e.key === "Escape") { setPalette(false); setHelp(false); }
      if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "/") { e.preventDefault(); setPalette(true); }
      else if (e.key === "?") setHelp((h) => !h);
      else if (e.key === "g") gKey.current = Date.now();
      else if (Date.now() - gKey.current < 1000) {
        const to = ({ h: "", r: "rank", d: "deals", f: "discover", l: "library", c: "compare", i: "insights", m: "me" } as Record<string, string>)[e.key];
        if (to !== undefined) go("/" + to);
      }
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, []);

  useEffect(() => {
    const g = current === "game" ? data.byId.get(Number(route.parts[1])) : null;
    const label = g?.name ?? NAV.find((n) => n[0] === current)?.[1];
    document.title = label && current ? `${label} · PlayPulse` : "PlayPulse · Steam 游戏数据站";
  }, [route.path, data.version]);

  return (
    <div className="min-h-screen pb-16 md:pb-0">
      <header className="sticky top-0 z-30 border-b border-line bg-bg/85 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-[1440px] items-center gap-3 px-4">
          <a href="#/" className="flex items-center gap-2 text-base font-semibold">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M2 12h4l3-8 6 16 3-8h4" /></svg>
            PlayPulse
          </a>
          <a href="../" className="hidden shrink-0 text-xs text-faint hover:text-accent xl:block" title="返回 PoienSane 首页">PoienSane 首页</a>
          <nav className="ml-4 hidden items-center gap-1 md:flex">
            {NAV.slice(1).map(([p, l]) => <a key={p} href={`#/${p}`} className={cn("rounded-lg px-2.5 py-1.5 text-sm", current === p ? "bg-raise font-semibold" : "text-mute hover:text-fg")}>{l}</a>)}
          </nav>
          <button className="ml-auto flex h-9 min-w-0 items-center gap-2 rounded-lg border border-line bg-surface px-3 text-sm text-faint hover:border-accent/50 lg:w-64" onClick={() => setPalette(true)}>
            <ISearch /><span className="hidden truncate sm:inline">搜索游戏…</span><span className="ml-auto hidden items-center gap-1 text-xs lg:flex"><ICommand size={14} />K</span>
          </button>
          <button className="icon-btn" onClick={toggle} title="切换主题" aria-label="切换主题">{dark ? <ISun /> : <IMoon />}</button>
          <a className="icon-btn" href="#/me" title="我的关注与设置" aria-label="我的"><IUser /></a>
          <a className="icon-btn !hidden sm:!inline-grid" href="#/status" title="数据状态" aria-label="数据状态"><IStatus /></a>
        </div>
      </header>
      <LiveBar />
      <main className={cn("fade mx-auto max-w-[1440px] space-y-4 p-3 sm:p-4", cmp.length && current !== "compare" && "pb-24")} key={current + (route.parts[1] ?? "")}>{children}</main>
      <footer className="mx-auto flex max-w-[1440px] flex-wrap gap-x-4 gap-y-1 px-4 py-8 text-xs text-faint">
        <span>数据来自 Steam 公开接口，本站与 Valve 无关联。价格为国区人民币，仅供参考，以 Steam 为准。</span>
        <a href="../" className="hover:text-fg">PoienSane 首页</a><a href="#/status" className="hover:text-fg">数据状态</a><a href="#/setup" className="hover:text-fg">部署与设置</a><button className="hover:text-fg" onClick={() => setHelp(true)}>快捷键 ?</button>
      </footer>

      {cmp.length > 0 && current !== "compare" && (
        <div className="slide fixed inset-x-3 bottom-16 z-30 mx-auto flex max-w-2xl items-center gap-2 rounded-xl border border-line bg-surface/95 p-2 shadow-2xl backdrop-blur md:bottom-4">
          <div className="flex min-w-0 flex-1 gap-2">
            {cmp.map((id) => { const g = data.byId.get(id); return g ? <button key={id} className="relative min-w-0" title={`移除 ${g.name}`} onClick={() => toggleCompare(id)}><GameImage g={g} className="h-9 w-[72px] max-w-full" /></button> : null; })}
          </div>
          <span className="hidden text-xs text-mute sm:block">{cmp.length}/4</span>
          <button className="btn btn-primary" onClick={() => go(`/compare?ids=${cmp.join(",")}`)}>开始对比</button>
          <button className="icon-btn" onClick={() => compare.set([])} aria-label="清空对比"><IClose /></button>
        </div>
      )}

      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-surface md:hidden">
        {([["", "首页", IHome], ["rank", "榜单", IRank], ["deals", "折扣", ITag], ["discover", "发现", IDiscover], ["library", "全库", ILibrary]] as const).map(([p, l, Icon]) => (
          <a key={p} href={`#/${p}`} className={cn("flex flex-col items-center gap-1 py-2 text-[11px]", current === p ? "text-accent" : "text-mute")}><Icon />{l}</a>
        ))}
      </nav>

      <div className="fixed right-3 top-16 z-50 space-y-2" aria-live="polite">
        {t.map((x) => (
          <div key={x.id} className="slide flex items-center gap-3 rounded-lg border border-line bg-surface px-3 py-2 text-sm shadow-xl">
            <ICheck className="text-up" />{x.text}
            {x.undo && <button className="text-accent" onClick={() => { x.undo!(); toasts.set((a) => a.filter((y) => y.id !== x.id)); }}>撤销</button>}
          </div>
        ))}
      </div>

      {palette && <Palette close={() => setPalette(false)} />}
      {help && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4" onClick={() => setHelp(false)}>
          <div className="card w-full max-w-sm p-5" role="dialog" aria-label="快捷键">
            <b>键盘快捷键</b>
            {[["Ctrl / ⌘ + K", "命令面板"], ["/", "搜索"], ["g h", "首页"], ["g r", "榜单"], ["g d", "折扣"], ["g f", "发现"], ["g l", "全库"], ["g c", "对比"], ["g i", "洞察"], ["g m", "我的"]].map(([k, v]) => (
              <div key={k} className="mt-2 flex justify-between text-sm"><span className="text-mute">{v}</span><kbd className="rounded border border-line px-1.5 text-xs">{k}</kbd></div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function ShareButton() {
  const [done, setDone] = useState(false);
  return (
    <button className="btn" onClick={() => { void share(); setDone(true); setTimeout(() => setDone(false), 1500); }}>{done ? <ICheck /> : <IShare />}分享</button>
  );
}
