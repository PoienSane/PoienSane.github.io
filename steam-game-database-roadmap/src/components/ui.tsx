import { ChevronLeft, ChevronRight, GitCompareArrows, Heart } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEventHandler, type ReactNode } from "react";
import { F, art, imageChain, isAdult, isNew, loadInfo, shotChain, useData, type Game, type Info } from "../lib/data";
import { compare, toggleCompare, toggleWatch, watchlist } from "../lib/user";
import { atRecordLow, useRecords } from "../lib/extra";
import { cn, countdown, dateOfDay, go, num, settings, today, yuan } from "../lib/util";

export const toneOf = (p: number) => (p < 0 ? "var(--faint)" : p >= 80 ? "var(--up)" : p >= 70 ? "#b9cc4d" : p >= 40 ? "var(--warn)" : "var(--down)");
export const toneName = (p: number, n: number) =>
  p < 0 || !n ? "暂无评测" : n < 10 ? "评测不足" : p >= 95 && n >= 500 ? "好评如潮" : p >= 80 ? (n >= 50 ? "特别好评" : "好评") : p >= 70 ? "多半好评" : p >= 40 ? "褒贬不一" : n >= 500 ? "差评如潮" : "多半差评";

/** 按备用链依次尝试图片；竖版位置拿到横图时改为完整显示并垫模糊底 */
export function Img({ g, kind = "wide", className, alt, eager, preferred }: { g: { id: number; header: string; name?: string }; kind?: "wide" | "portrait" | "hero" | "thumb"; className?: string; alt?: string; eager?: boolean; preferred?: string }) {
  useData(); // art 索引加载完成后重新取链
  const urls = useMemo(() => imageChain(g, kind, preferred), [g.id, g.header, kind, art, preferred]);
  const [i, setI] = useState(0);
  const [flat, setFlat] = useState(false);
  useEffect(() => { setI(0); setFlat(false); }, [urls[0]]);
  if (!settings.get().art || i >= urls.length)
    return <div className={cn("grid place-items-center overflow-hidden bg-raise p-1 text-center text-[12.5px] text-faint", className)}>{kind === "hero" ? "" : (g.name ?? "无封面")}</div>;
  const img = (
    <img src={urls[i]} alt={alt ?? g.name ?? ""} loading={eager ? "eager" : "lazy"} fetchPriority={eager ? "high" : "auto"} decoding="async" onError={() => setI((x) => x + 1)}
      onLoad={(e) => kind === "portrait" && setFlat(e.currentTarget.naturalWidth > e.currentTarget.naturalHeight)}
      className={flat ? "relative h-auto w-full" : cn("object-cover", className)} />
  );
  if (!flat) return img;
  return (
    <div className={cn("relative flex items-center overflow-hidden bg-raise", className)}>
      <img src={urls[i]} alt="" className="absolute inset-0 h-full w-full scale-125 object-cover opacity-60 blur-xl" />
      {img}
    </div>
  );
}

/** Screenshot with sequential Steam CDN fallback; keeps the selected frame stable while retries happen. */
export function Shot({ src, alt, className, small = true, eager, onClick }: { src: string; alt: string; className?: string; small?: boolean; eager?: boolean; onClick?: MouseEventHandler<HTMLImageElement> }) {
  const urls = useMemo(() => shotChain(src, small), [src, small]);
  const [i, setI] = useState(0);
  useEffect(() => setI(0), [urls[0]]);
  if (i >= urls.length) return <div className={cn("grid place-items-center bg-raise px-2 text-center text-[12px] text-faint", className)} role={alt ? "img" : undefined} aria-label={alt ? `${alt}：截图暂不可用` : undefined} aria-hidden={alt ? undefined : true}>截图暂不可用</div>;
  return <img src={urls[i]} alt={alt} loading={eager ? "eager" : "lazy"} fetchPriority={eager ? "high" : "auto"} decoding="async" onError={() => setI((x) => x + 1)} onClick={onClick} className={className} />;
}

export const open = (id: number) => go(`/game/${id}`);

export function Price({ g, big }: { g: Game; big?: boolean }) {
  if (g.flags & F.soon) return <span className="whitespace-nowrap text-mute">即将推出</span>;
  return (
    <span className={cn("inline-flex items-center gap-1 whitespace-nowrap", big && "text-[22px]")}>
      {g.discount > 0 && <span className={cn("num rounded-[3px] bg-[var(--off)] px-1 font-bold leading-[1.35] text-[var(--off-ink)]", big ? "text-[16px]" : "text-[12.5px]")}>-{g.discount}%</span>}
      {g.discount > 0 && g.original > 0 && <s className="num text-[0.86em] text-faint">{yuan(g.original)}</s>}
      <b className="num">{g.price < 0 ? <span className="font-normal text-faint">国区无售</span> : yuan(g.price)}</b>
    </span>
  );
}
export function Score({ g, label }: { g: Game; label?: boolean }) {
  if (g.pct < 0 || !g.count) return <span className="whitespace-nowrap text-faint">暂无评测</span>;
  return (
    <span className="whitespace-nowrap" title={`${toneName(g.pct, g.count)} · ${num(g.count)} 条评测`}>
      <b className="num" style={{ color: toneOf(g.pct) }}>{g.pct}%</b>
      <span className="ml-1 text-[12.5px] text-faint">{label ? `${toneName(g.pct, g.count)} · ` : ""}{num(g.count)}</span>
    </span>
  );
}

export function Actions({ g, text }: { g: Game; text?: boolean }) {
  const w = watchlist.use().some((x) => x.id === g.id);
  const c = compare.use().includes(g.id);
  return (
    <span className="inline-flex gap-1">
      <button className={cn("btn btn-sm", w && "btn-on")} aria-pressed={w} title={w ? "移出收藏" : "收藏"} aria-label="收藏" onClick={(e) => { e.stopPropagation(); e.preventDefault(); toggleWatch(g.id, g.price); }}>
        <Heart size={14} fill={w ? "currentColor" : "none"} />{text && (w ? "已收藏" : "收藏")}
      </button>
      <button className={cn("btn btn-sm", c && "btn-on")} aria-pressed={c} title={c ? "移出对比" : "加入对比"} aria-label="对比" onClick={(e) => { e.stopPropagation(); e.preventDefault(); toggleCompare(g.id); }}>
        <GitCompareArrows size={14} />{text && (c ? "对比中" : "对比")}
      </button>
    </span>
  );
}

/** 悬停预览：轮播实机截图 */
function useHover(g: Game) {
  const [on, setOn] = useState(false);
  const [info, setInfo] = useState<Info | null>(null);
  const [i, setI] = useState(0);
  const t = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(t.current), []);
  useEffect(() => {
    if (!on || !info || info.shots.length < 2) return;
    const s = setInterval(() => setI((x) => (x + 1) % Math.min(5, info.shots.length)), 900);
    return () => clearInterval(s);
  }, [on, info]);
  return {
    shot: on && info?.shots.length ? info.shots[i % info.shots.length] : "",
    n: on && info ? Math.min(5, info.shots.length) : 0, i,
    handlers: {
      onMouseEnter: () => { t.current = setTimeout(() => { setOn(true); void loadInfo(g.id).then(setInfo); }, 250); },
      onMouseLeave: () => { clearTimeout(t.current); setOn(false); setI(0); },
    },
  };
}

/** 进入视口后才读取简介 */
function useDesc(id: number, enabled: boolean) {
  const ref = useRef<HTMLAnchorElement>(null);
  const [desc, setDesc] = useState<string | null>(null);
  useEffect(() => {
    setDesc(null);
    if (!enabled || !ref.current) return;
    const io = new IntersectionObserver((e) => {
      if (!e[0].isIntersecting) return;
      io.disconnect();
      void loadInfo(id).then((x) => setDesc(x?.desc ?? ""));
    }, { rootMargin: "300px" });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [id, enabled]);
  return [ref, desc] as const;
}

/** 主力游戏卡：横版封面 + 名称 + 简介/标签 + 好评与价格 */
export function Card({ g, desc, note, rank }: { g: Game; desc?: boolean; note?: ReactNode; rank?: number }) {
  const h = useHover(g);
  const data = useData();
  const [ref, text] = useDesc(g.id, !!desc);
  const records = useRecords();
  return (
    <a ref={ref} href={`#/game/${g.id}`} className="card group" {...h.handlers}>
      <div className="relative aspect-[616/353] overflow-hidden bg-raise">
        <Img g={g} className="h-full w-full" />
        {h.shot && <Shot src={h.shot} alt="" className="absolute inset-0 h-full w-full object-cover" />}
        {h.n > 1 && <div className="absolute inset-x-2 bottom-1 flex gap-1">{Array.from({ length: h.n }, (_, k) => <i key={k} className="h-[3px] flex-1 rounded-full" style={{ background: k === h.i ? "#fff" : "#ffffff55" }} />)}</div>}
        {rank != null && <span className="num absolute left-0 top-0 rounded-br-md bg-black/80 px-2 text-[13px] font-bold text-white">{rank}</span>}
        {atRecordLow(g, records) && <span className="badge-low absolute bottom-1.5 left-1.5 shadow">史低</span>}
        <div className="absolute right-1 top-1 flex gap-1">
          {isNew(g, 21) && <span className="rounded-[3px] bg-accent px-1 text-[12px] font-bold text-[var(--accent-ink)]">新</span>}
          {isAdult(g) && <span className="rounded-[3px] bg-[#c0392b] px-1 text-[11.5px] font-bold text-white" title="Steam 标记为成人内容">18+</span>}
        </div>
        <div className="absolute bottom-1.5 right-1.5 opacity-0 transition group-hover:opacity-100 group-focus-within:opacity-100 max-sm:hidden"><Actions g={g} /></div>
      </div>
      <div className="flex flex-1 flex-col gap-1 px-2 py-1.5">
        <div className="truncate text-[14px] font-semibold" title={g.name}>{g.name}</div>
        {desc && <p className="clamp2 m-0 min-h-[2.8em] text-[12.5px] leading-[1.4] text-mute">{text === null ? " " : text || "暂无简介"}</p>}
        {note ? <div className="truncate text-[12.5px] text-mute">{note}</div>
          : settings.get().showTags
            ? <div className="flex h-[22px] gap-1 overflow-hidden">{g.tags.slice(0, 3).map((t) => data.meta.tags[t] && <span key={t} className="tag">{data.meta.tags[t]}</span>)}</div>
            : <div className="h-[22px]" />}
        <div className="mt-auto flex flex-wrap items-center justify-between gap-x-2"><Score g={g} /><Price g={g} /></div>
      </div>
    </a>
  );
}
export const Grid = ({ games, desc, note, rank }: { games: Game[]; desc?: boolean; rank?: boolean; note?: (g: Game) => ReactNode }) => (
  <div className="wides">{games.map((g, i) => <Card key={g.id} g={g} desc={desc} note={note?.(g)} rank={rank ? i + 1 : undefined} />)}</div>
);

/** 紧凑行：缩略图 + 名称（不会被右侧内容挤掉） */
export function Line({ g, rank, right, sub }: { g: Game; rank?: number; right?: ReactNode; sub?: ReactNode }) {
  return (
    <a href={`#/game/${g.id}`} className="row grid items-center gap-2 px-1.5 py-1" style={{ gridTemplateColumns: `${rank != null ? "20px " : ""}var(--thumb) minmax(0,1fr) auto` }}>
      {rank != null && <span className={cn("num text-center", rank <= 3 ? "font-bold text-accent" : "text-faint")}>{rank}</span>}
      <Img g={g} className="h-[43px] w-full rounded" />
      <div className="min-w-0">
        <div className="truncate text-[13.5px] font-medium" title={g.name}>{g.name}</div>
        <div className="flex gap-2 overflow-hidden text-[12.5px]">{sub ?? <><Score g={g} /><Price g={g} /></>}</div>
      </div>
      <div className="text-right">{right}</div>
    </a>
  );
}

export function Panel({ title, extra, children, className, id }: { title?: ReactNode; extra?: ReactNode; children: ReactNode; className?: string; id?: string }) {
  return (
    <section id={id} className={cn("panel flex scroll-mt-28 flex-col p-3", className)}>
      {(title || extra) && (
        <header className="mb-2 flex min-h-[26px] flex-wrap items-center justify-between gap-2">
          <h2 className="panel-title">{title}</h2>
          <div className="flex flex-wrap items-center gap-1.5 text-[12.5px] text-mute">{extra}</div>
        </header>
      )}
      {children}
    </section>
  );
}
export function Head({ title, more, children }: { title: ReactNode; more?: string; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-2 pt-1.5">
      <h2 className="m-0 text-[17px] font-bold leading-tight">{title}</h2>
      {children}
      {more && <a className="ml-auto text-[13px] text-mute hover:text-accent" href={`#${more}`}>查看全部 →</a>}
    </div>
  );
}

export function Seg<T extends string | number>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="no-bar inline-flex max-w-full overflow-x-auto rounded-md border border-line bg-bg p-0.5">
      {options.map(([v, label]) => (
        <button key={v} onClick={() => onChange(v)} aria-pressed={value === v}
          className={cn("h-[26px] whitespace-nowrap rounded border-0 px-2 text-[12.5px]", value === v ? "bg-accent font-semibold text-[var(--accent-ink)]" : "bg-transparent text-mute hover:text-fg")}>{label}</button>
      ))}
    </div>
  );
}

export function Kpi({ label, value, sub, color, chart }: { label: ReactNode; value: ReactNode; sub?: ReactNode; color?: string; chart?: ReactNode }) {
  return (
    <div className="panel kpi flex min-w-0 items-start gap-2 px-3 py-2" style={color ? ({ "--kpi": color } as CSSProperties) : undefined}>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[12.5px] text-mute">{label}</div>
        <div className="num truncate text-[21px] font-bold leading-[1.35]" style={{ color }}>{value}</div>
        {sub && <div className="truncate text-[12.5px] text-faint">{sub}</div>}
      </div>
      {chart && <div className="shrink-0 self-center max-2xl:hidden">{chart}</div>}
    </div>
  );
}

/** 数字变化时滚动过渡并闪色 */
export function Live({ value, fmt = num, className }: { value: number; fmt?: (n: number) => string; className?: string }) {
  const [shown, setShown] = useState(value);
  const [dir, setDir] = useState("");
  const prev = useRef(value);
  useEffect(() => {
    const from = prev.current;
    prev.current = value;
    if (from === value) return void setShown(value);
    setDir(value > from ? "flash-up" : "flash-down");
    const t0 = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      // 夹在起点与终点之间：rAF 时间戳与 performance.now() 不同源时也不会过冲成负数
      const k = Math.max(0, Math.min(1, (t - t0) / 700));
      setShown(Math.round(from + (value - from) * k));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    const c = setTimeout(() => setDir(""), 1600);
    return () => { cancelAnimationFrame(raf); clearTimeout(c); };
  }, [value]);
  return <span className={cn("num", dir, className)}>{fmt(Number.isFinite(shown) ? shown : value)}</span>;
}

export const Delta = ({ v }: { v: number }) => (
  <span className="num whitespace-nowrap text-[12.5px] font-bold" style={{ color: Math.abs(v) < 0.005 ? "var(--faint)" : v > 0 ? "var(--up)" : "var(--down)" }}>
    {Math.abs(v) < 0.005 ? "持平" : `${v > 0 ? "▲" : "▼"} ${Math.abs(v * 100).toFixed(Math.abs(v) < 0.1 ? 1 : 0)}%`}
  </span>
);

/** 横向滚动货架，带左右翻页 */
export function Rail({ children, min = 232 }: { children: ReactNode; min?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const move = (d: number) => ref.current?.scrollBy({ left: d * ref.current.clientWidth * 0.85, behavior: "smooth" });
  return (
    <div className="group/rail relative min-w-0">
      <div ref={ref} className="no-bar grid snap-x grid-flow-col gap-2.5 overflow-x-auto pt-0.5" style={{ gridAutoColumns: `${min}px` }}>{children}</div>
      {([-1, 1] as const).map((d) => (
        <button key={d} onClick={() => move(d)} aria-label={d < 0 ? "向左" : "向右"}
          className={cn("absolute top-[30%] z-10 hidden h-12 w-8 place-items-center rounded-md border border-line bg-bg/95 opacity-0 transition group-hover/rail:opacity-100 sm:grid", d < 0 ? "left-0" : "right-0")}>
          {d < 0 ? <ChevronLeft size={20} /> : <ChevronRight size={20} />}
        </button>
      ))}
    </div>
  );
}

/** 滚动到底自动加载 */
export function More({ total, shown, onMore }: { total: number; shown: number; onMore: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ref.current || shown >= total) return;
    const io = new IntersectionObserver((e) => e[0].isIntersecting && onMore(), { rootMargin: "600px" });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [shown, total]);
  return <div ref={ref} className="py-2 text-center text-[13px] text-faint">{shown < total ? <button className="btn btn-sm" onClick={onMore}>继续加载（{num(shown)} / {num(total)}）</button> : total ? `共 ${num(total)} 款，已全部显示` : "没有符合条件的游戏"}</div>;
}

export const Skel = ({ h }: { h: number }) => <div className="skel" style={{ height: h }} />;
export const Empty = ({ title, children }: { title: string; children?: ReactNode }) => (
  <div className="panel grid place-items-center gap-2 px-4 py-10 text-center"><b className="text-[16px]">{title}</b><div className="max-w-lg text-mute">{children}</div></div>
);
export const released = (g: Game) => !(g.flags & F.soon) && g.day > 0 && g.day <= today();
export const releaseText = (g: Game) => (g.flags & F.soon ? (g.day >= today() ? `${dateOfDay(g.day)} 发售` : "即将推出") : dateOfDay(g.day));
/** 别名：旧页面仍用 Cover / Wide */
export const Cover = Card;
export const Wide = Card;

/** 倒计时：只让自己每秒重渲染，避免整页 refresh */
export function Countdown({ end, prefix = "剩余", inline = false, className }: { end: number; prefix?: string; inline?: boolean; className?: string }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, []);
  const left = end - Date.now() / 1000;
  if (left <= 0) return null;
  const body = <>{prefix} <b className="num">{countdown(left)}</b></>;
  return inline ? <span className={cn("text-accent", className)}>{body}</span> : <div className={cn("text-[13px] text-accent", className)}>{body}</div>;
}
