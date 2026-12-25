import { ArrowLeft, ArrowUpRight, Camera, Check, ExternalLink, Pencil, Share2, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { appHistory, live, useAsync } from "../lib/cloud";
import {
  DECK, F, LANG_NAMES, asset, completeHist, deckOf, loadAll, loadDetail, loadLivePlayers, pricePosition, priceVerdict, reviewTone, shotChain, similar,
  useData, type Game,
} from "../lib/data";
import { STATUS, STATUS_ORDER, compare, patchWatch, removeWatch, toggleCompare, toggleWatch, visit, watchlist, type Status } from "../lib/user";
import { ago, cn, dateOf, dateOfDay, go, num, setQuery, share, toast, today, useRoute, yuan } from "../lib/util";
import { HBars, LineChart, WeekHour } from "../components/charts";
import { Actions, GameImage, GameRow, Price, Rating } from "../components/games";
import { Badge, Empty, Section, Skeleton, Stat, Tabs } from "../components/ui";

type Tab = "overview" | "players" | "price" | "reviews" | "langs" | "news" | "ach";
const TABS: [Tab, string][] = [["overview", "概览"], ["players", "在线"], ["price", "价格"], ["reviews", "评测"], ["langs", "语言"], ["news", "动态"], ["ach", "成就"]];

function Shot({ path, alt, onClick }: { path: string; alt: string; onClick: () => void }) {
  const urls = useMemo(() => shotChain(path), [path]);
  const [i, setI] = useState(0);
  useEffect(() => setI(0), [urls]);
  return i < urls.length ? (
    <button className="group relative overflow-hidden rounded-md bg-raise" onClick={onClick} aria-label={`查看截图：${alt}`}>
      <img src={urls[i]} alt={alt} loading="lazy" decoding="async" onError={() => setI((x) => x + 1)} className="aspect-video w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" />
      <span className="absolute inset-0 grid place-items-center bg-black/0 text-white/0 transition-colors group-hover:bg-black/25 group-hover:text-white/90"><Camera size={18} /></span>
    </button>
  ) : (
    <div className="grid aspect-video place-items-center rounded-md bg-raise text-[11px] text-faint">截图暂不可用</div>
  );
}

function Lightbox({ shots, start, close }: { shots: string[]; start: number; close: () => void }) {
  const [i, setI] = useState(start);
  const [tryIdx, setTryIdx] = useState(0);
  const urls = useMemo(() => shotChain(shots[i] ?? ""), [shots, i]);
  useEffect(() => setTryIdx(0), [i]);
  const move = (d: number) => setI((x) => (x + d + shots.length) % shots.length);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      if (e.key === "ArrowLeft") move(-1);
      if (e.key === "ArrowRight") move(1);
    };
    addEventListener("keydown", k);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      removeEventListener("keydown", k);
      document.body.style.overflow = prev;
    };
  }, [shots.length]);
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center gap-2 bg-black/92 p-3" onClick={close}>
      <button className="icon-btn !text-white" aria-label="上一张" onClick={(e) => { e.stopPropagation(); move(-1); }}><ArrowLeft size={18} /></button>
      {tryIdx < urls.length ? (
        <img src={urls[tryIdx]} alt="" className="max-h-full min-w-0 max-w-full rounded-lg" onError={() => setTryIdx((n) => n + 1)} onClick={(e) => e.stopPropagation()} />
      ) : (
        <div className="rounded-lg bg-neutral-900 px-8 py-12 text-[13px] text-white/70">截图暂不可用</div>
      )}
      <button className="icon-btn !text-white" aria-label="下一张" onClick={(e) => { e.stopPropagation(); move(1); }}><ArrowUpRight size={18} className="rotate-45" /></button>
      <span className="absolute bottom-3 left-1/2 -translate-x-1/2 text-[11px] text-white/70">{i + 1} / {shots.length}</span>
      <button className="icon-btn absolute right-3 top-3 !text-white" aria-label="关闭" onClick={close}><X size={18} /></button>
    </div>
  );
}

function NotePanel({ g }: { g: Game }) {
  const list = watchlist.use();
  const w = list.find((x) => x.id === g.id);
  const [note, setNote] = useState(w?.note ?? "");
  const [target, setTarget] = useState(w?.target != null ? String(w.target / 100) : "");
  const [edit, setEdit] = useState(false);
  useEffect(() => {
    setNote(w?.note ?? "");
    setTarget(w?.target != null ? String(w.target / 100) : "");
  }, [w?.id, w?.note, w?.target]);
  if (!w) {
    return (
      <Section title="我的记录" dense>
        <p className="text-[11.5px] leading-[1.6] text-mute">收藏后可以设置目标价与笔记，到达目标价或打折时会在通知里提醒。</p>
        <button className="btn btn-primary mt-2 !h-8" onClick={() => toggleWatch(g.id, g.price)}>加入收藏夹</button>
      </Section>
    );
  }
  const dirty = note !== (w.note ?? "") || target !== (w.target != null ? String(w.target / 100) : "");
  return (
    <Section
      title="我的记录"
      dense
      extra={
        <>
          <button className="btn-ghost !h-7" onClick={() => setEdit(!edit)}><Pencil size={11} />{edit ? "收起" : "编辑"}</button>
          <button className="btn-ghost !h-7 hover:!text-bad" onClick={() => removeWatch(g.id)}><Trash2 size={11} />移除</button>
        </>
      }
    >
      <div className="flex flex-wrap items-center gap-1.5">
        {STATUS_ORDER.map((s) => (
          <button
            key={s}
            className={cn("chip !h-7", (w.status ?? "wish") === s && "!border-accent/50 !text-accent")}
            data-on={(w.status ?? "wish") === s}
            onClick={() => patchWatch(g.id, { status: s as Status })}
          >
            {STATUS[s]}
          </button>
        ))}
      </div>
      <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-[11.5px]">
        <div><dt className="text-faint">收藏时价格</dt><dd>{yuan(w.price)}</dd></div>
        <div><dt className="text-faint">加入时间</dt><dd>{dateOf(w.at / 1000)}</dd></div>
        <div><dt className="text-faint">目标价</dt><dd>{w.target != null ? yuan(w.target) : "未设置"}</dd></div>
        <div><dt className="text-faint">当前</dt><dd>{yuan(g.price)}{w.target != null && g.price >= 0 && g.price <= w.target ? <span className="ml-1 text-good">已到价</span> : null}</dd></div>
      </dl>
      {edit ? (
        <div className="mt-2 space-y-1.5">
          <label className="flex items-center gap-2 text-[11.5px] text-mute">
            目标价（元）
            <input className="input !h-7 !w-24 !text-xs" inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value.replace(/[^\d.]/g, ""))} placeholder="例如 49" />
            {g.price > 0 && <button className="btn-ghost !h-7" onClick={() => setTarget(String(Math.floor((g.price * 0.8) / 100)))}>设为止前 8 折</button>}
          </label>
          <textarea className="input !h-20 !py-1.5 !text-xs" placeholder="为什么想玩？进度？备忘…" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
          <div className="flex items-center gap-1.5">
            <button
              className="btn btn-primary !h-7 !px-2 !text-[11px]"
              disabled={!dirty}
              onClick={() => {
                const t = target.trim() ? Math.round(Number(target) * 100) : undefined;
                patchWatch(g.id, { target: Number.isFinite(t) && (t ?? 0) >= 0 ? t : undefined, note: note.trim() || undefined });
                toast("已保存");
                setEdit(false);
              }}
            >
              <Check size={11} />保存
            </button>
            <span className="text-[10.5px] text-faint">笔记只保存在本机（登录后会同步到云端）</span>
          </div>
        </div>
      ) : (
        w.note && <p className="mt-2 whitespace-pre-wrap rounded-md bg-raise/60 p-2 text-[11.5px] leading-[1.6] text-mute">{w.note}</p>
      )}
      {w.snap && (
        <p className="mt-1.5 text-[10.5px] text-faint">
          上次查看（{ago(w.snap.at / 1000)}）：价格 {yuan(w.snap.price)} · 在线 {num(w.snap.players)} · 评测 {num(w.snap.count)}
        </p>
      )}
    </Section>
  );
}

export default function Detail() {
  const route = useRoute();
  const id = Number(route.parts[1]);
  const data = useData();
  const g = data.byId.get(id);
  useEffect(() => {
    if (!g && data.status === "ready") void loadAll();
    window.scrollTo(0, 0);
  }, [id, data.status]);
  if (!id || Number.isNaN(id)) {
    return <div className="card"><Empty title="链接里的 AppID 无效" action={<button className="btn btn-primary" onClick={() => go("/library")}>去游戏库</button>} /></div>;
  }
  if (!g) {
    if (data.status === "loading" || data.loadingAll || data.loadedShards < data.meta.shards.length) {
      return (
        <>
          <Skeleton h={168} />
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-5">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} h={56} />)}</div>
          <Skeleton h={280} />
        </>
      );
    }
    return (
      <div className="card">
        <Empty
          title="没有找到这款游戏"
          hint={`AppID ${id} 不在目录中（可能是新上架、DLC、被过滤的内容，或目录还没更新）。`}
          action={
            <>
              <a className="btn btn-primary" href={`https://store.steampowered.com/app/${id}`} target="_blank" rel="noreferrer">在 Steam 查看<ExternalLink size={12} /></a>
              <button className="btn" onClick={() => go("/library")}>返回游戏库</button>
            </>
          }
        />
      </div>
    );
  }
  return <Body g={g} />;
}

function Body({ g }: { g: Game }) {
  const route = useRoute();
  const data = useData();
  const tab = (route.q.get("tab") as Tab) || "overview";
  const watch = watchlist.use().find((w) => w.id === g.id);
  const inCmp = compare.use().includes(g.id);
  useEffect(() => { visit(g.id); }, [g.id]);

  const det = useAsync(`detail-${g.id}`, () => loadDetail(g.id));
  const hist = useAsync(`hist-${g.id}`, () => appHistory(g.id));
  const now = useAsync(`now-${g.id}`, async () => (await live<{ players: number; ts: number }>(g.id, "players")) ?? (await loadLivePlayers(g.id)));
  const [shot, setShot] = useState<number | null>(null);

  const d = det.data?.detail;
  const h = hist.data;
  const players = now.data?.players ?? g.players;
  const pts = h?.players ?? [];
  const merged = now.data && (!pts.length || now.data.ts > pts[pts.length - 1][0]) ? [...pts, [now.data.ts, now.data.players] as [number, number]] : pts;
  const rank = data.meta.concurrent.find((r) => r[0] === g.id);
  const peak24 = Math.max(rank?.[2] ?? -1, ...merged.filter((p) => p[0] > Date.now() / 1000 - 86400).map((p) => p[1]), players);
  const peakAll = Math.max(peak24, ...(h?.daily.map((x) => x[2]) ?? []), ...merged.map((p) => p[1]));
  const prices = useMemo(() => h?.price ?? [], [h]);
  const minPrice = prices.length ? Math.min(...prices.map((p) => p[1])) : null;
  const maxPrice = prices.length ? Math.max(...prices.map((p) => p[1]), g.original) : null;
  const pos = pricePosition(g.price, prices, g.original);
  const verdict = priceVerdict(g, pos);
  const trend = completeHist(d?.hist).slice(-36);
  const rate = trend.map((r) => [r[0], r[1] + r[2] ? (r[1] / (r[1] + r[2])) * 100 : 0] as [number, number]).filter((p) => p[1] > 0);
  const recent3 = (d?.hist ?? []).slice(-3).reduce((a, r) => [a[0] + r[1], a[1] + r[2]], [0, 0]);
  const recentPct = recent3[0] + recent3[1] >= 10 ? Math.round((recent3[0] / (recent3[0] + recent3[1])) * 100) : null;
  const sim = useMemo(() => similar(g, 8), [g.id, data.games.length]);
  const hero = d?.hero ? (d.hero.startsWith("http") ? d.hero : asset(g.id, d.hero)) : "";
  const tags = g.tags.map((t) => [t, data.meta.tags[t]] as const).filter((x) => x[1]);
  const devLine = [d?.dev?.join("、"), d?.pub?.length ? `发行 ${d.pub.join("、")}` : ""].filter(Boolean).join(" · ");
  const langs = d?.langs ?? [];
  const cnLang = langs.find((l) => l[0] === 6);
  const shots = d?.shots ?? [];
  const news = d?.news ?? [];
  const ach = d?.ach ?? [];

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn-ghost !h-7" onClick={() => (history.length > 1 ? history.back() : go("/library"))}><ArrowLeft size={13} />返回</button>
        <span className="text-[11px] text-faint">AppID {g.id}</span>
        <div className="ml-auto flex items-center gap-1">
          <button className="btn !h-7 !px-2 !text-[11.5px]" onClick={() => void share({ title: g.name })}><Share2 size={12} />分享</button>
          <a className="btn !h-7 !px-2 !text-[11.5px]" href={`https://store.steampowered.com/app/${g.id}`} target="_blank" rel="noreferrer">Steam<ExternalLink size={11} /></a>
        </div>
      </div>

      <div className="card relative overflow-hidden">
        {hero && <div className="absolute inset-0 scale-110 bg-cover bg-center opacity-[0.13] blur-xl" style={{ backgroundImage: `url("${hero}")` }} aria-hidden />}
        <div className="relative grid gap-3 p-3 md:grid-cols-[264px_minmax(0,1fr)] lg:grid-cols-[320px_minmax(0,1fr)_264px]">
          <GameImage g={g} kind="hero" className="aspect-[460/215] w-full self-start" />
          <div className="min-w-0">
            <h1 className="text-[20px] font-semibold leading-tight tracking-tight">{g.name}</h1>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px]">
              <span title={`Wilson 修正后 ${(g.wilson * 100).toFixed(1)}%`}><Rating pct={g.pct} count={g.count} /></span>
              <span className="text-mute">{reviewTone(g.pct)}</span>
              {recentPct != null && <span className={cn("text-[11px]", recentPct >= g.pct ? "text-good" : "text-bad")}>近三月 {recentPct}%</span>}
              <span className="text-mute">·</span>
              <span className="text-mute">发售 {g.day > today() ? "即将" : dateOfDay(g.day)}</span>
              {devLine && <span className="truncate text-mute">· {devLine}</span>}
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-1">
              {tags.slice(0, 8).map(([t, n]) => (
                <a key={t} href={`#/library?tag=${t}`} className="chip">{n}</a>
              ))}
              {d?.langs?.length ? <Badge tone={cnLang ? "good" : "mute"}>{cnLang ? "简中" : "无简中"}</Badge> : null}
              {g.flags & F.cnAudio ? <Badge tone="good">中文配音</Badge> : null}
              {g.flags & F.free ? <Badge tone="accent">免费</Badge> : null}
              {deckOf(g) >= 2 ? <Badge tone="accent">Deck {DECK[deckOf(g)]}</Badge> : null}
            </div>
            <p className="mt-1.5 line-clamp-2 text-[11.5px] leading-[1.6] text-mute">{d?.desc || (det.loading ? "正在读取简介…" : "暂无简介，可以在 Steam 页面查看详细说明。")}</p>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <span className="btn !h-8 !cursor-default !bg-raise/60"><Price g={g} /></span>
              <button className={cn("btn !h-8", watch && "!border-accent/50 !text-accent")} onClick={() => toggleWatch(g.id, g.price)}>{watch ? "已在收藏夹" : "加入收藏夹"}</button>
              <button className={cn("btn !h-8", inCmp && "!border-accent/50 !text-accent")} onClick={() => toggleCompare(g.id)}>{inCmp ? "移出对比" : "加入对比"}</button>
            </div>
          </div>
          <div className="min-w-0 space-y-1.5 rounded-lg bg-raise/50 p-2.5">
            <div className="text-[11px] font-medium text-mute">价格判断</div>
            <div className={cn("text-[12.5px] font-medium", verdict.tone === "ok" ? "text-good" : verdict.tone === "warn" ? "text-gold" : "")}>{verdict.text}</div>
            {minPrice != null && maxPrice != null && maxPrice > minPrice && (
              <div>
                <div className="mt-1 flex justify-between text-[10.5px] text-faint"><span>记录最低 {yuan(minPrice)}</span><span>最高 {yuan(maxPrice)}</span></div>
                <span className="mt-1 block h-1.5 rounded-full bg-line-strong/40">
                  <span className="relative block h-full">
                    {pos != null && <i className="absolute top-1/2 h-3 w-1 -translate-y-1/2 rounded-full bg-accent" style={{ left: `calc(${Math.min(100, Math.max(0, pos * 100))}% - 2px)` }} />}
                  </span>
                </span>
                <div className="mt-1 text-[10.5px] text-faint">{prices.length} 条价格记录 · 从 {ago(prices[0][0])} 开始</div>
              </div>
            )}
            {g.discount > 0 && g.discountEnd * 1000 > Date.now() && <div className="text-[10.5px] text-faint">本次折扣 {dateOf(g.discountEnd)} 结束</div>}
            <div className="flex items-center gap-1 pt-0.5">
              <Actions g={g} compact />
              <span className="text-[10.5px] text-faint">收藏 / 对比</span>
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-5">
        <Stat label="当前在线" value={num(players)} sub={peak24 > 0 ? `24 小时峰值 ${num(peak24)}` : "官方实时"} />
        <Stat label="好评率" value={g.pct >= 0 ? `${g.pct}%` : "—"} sub={`${num(g.count)} 条评测 · 修正 ${(g.wilson * 100).toFixed(1)}%`} />
        <Stat label="中文评测" value={g.cnCount > 0 ? `${g.cnPct}%` : "—"} sub={g.cnCount > 0 ? `${num(g.cnCount)} 条中文评测` : "暂无中文评测"} />
        <Stat label="历史峰值在线" value={peakAll > 0 ? num(peakAll) : "—"} sub={h?.daily.length ? `${h.daily.length} 天云端记录` : "需要连接数据库"} />
        <Stat label="入手分" value={String(g.value)} sub={`折扣 ${g.discount}% · ${yuan(g.price)}`} tone={g.value >= 70 ? "good" : undefined} />
      </div>

      <Tabs items={TABS} value={tab} onChange={(v) => setQuery({ tab: v === "overview" ? null : v })} />

      {tab === "overview" && (
        <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_300px]">
          <div className="space-y-3">
            <Section title="游戏简介" dense info="静态详情优先；缺失时会在打开页面时向 Steam 商店接口实时读取。">
              {det.loading ? <Skeleton h={64} /> : d?.desc ? <p className="whitespace-pre-wrap text-[12px] leading-[1.7] text-mute">{d.desc}</p> : (
                <Empty compact title="暂无简介" hint="可以到 Steam 页面查看官方介绍。" action={<a className="btn" href={`https://store.steampowered.com/app/${g.id}`} target="_blank" rel="noreferrer">打开 Steam</a>} />
              )}
              {det.data?.live && <p className="mt-2 text-[10.5px] text-faint">本页部分内容来自 Steam 实时接口，未写入本地数据文件。</p>}
            </Section>
            <Section title="截图" sub={shots.length ? `${shots.length} 张 · 点击放大，支持 ← → 切换` : undefined} dense>
              {det.loading ? <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} h={90} />)}</div> : shots.length ? (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {shots.map((s, i) => <Shot key={s} path={s} alt={`${g.name} 截图 ${i + 1}`} onClick={() => setShot(i)} />)}
                </div>
              ) : (
                <Empty compact title="暂无截图" hint="长尾游戏的截图需要实时接口，可能被网络拦截。" />
              )}
            </Section>
            <Section title="相似游戏" sub="按标签重合度、口碑与价格带推荐" dense>
              {sim.length ? (
                <div className="grid gap-x-3 sm:grid-cols-2">
                  {sim.map((s) => (
                    <GameRow
                      key={s.g.id}
                      g={s.g}
                      sub={`${s.common.map((t) => data.meta.tags[t]).filter(Boolean).slice(0, 3).join(" · ")}${s.near ? " · 价位接近" : ""}`}
                      right={<span className="flex items-center gap-1.5"><Rating pct={s.g.pct} count={s.g.count} showCount={false} /><span className="w-12 text-right">{yuan(s.g.price)}</span></span>}
                    />
                  ))}
                </div>
              ) : <Empty compact title="没有找到相似的收录游戏" hint="载入全库后相似推荐会更完整。" action={<button className="btn" onClick={() => void loadAll()}>载入全库</button>} />}
            </Section>
          </div>
          <div className="space-y-3">
            <NotePanel g={g} />
            <Section title="关键信息" dense>
              <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11.5px]">
                {([
                  ["发售日期", g.day ? dateOfDay(g.day) : "未定"],
                  ["开发商", d?.dev?.join("、") || "—"],
                  ["发行商", d?.pub?.join("、") || "—"],
                  ["Steam Deck", DECK[deckOf(g)]],
                  ["平台", [g.flags & F.win && "Win", g.flags & F.mac && "macOS", g.flags & F.linux && "Linux"].filter(Boolean).join(" / ") || "—"],
                  ["手柄", g.flags & F.pad ? "完整支持" : "未标注"],
                  ["VR", g.flags & F.vr ? "支持" : "未标注"],
                  ["简体中文", cnLang ? (cnLang[2] ? "界面 + 配音" : "支持界面") : "不支持"],
                ] as [string, string][]).map(([k, v]) => (
                  <div key={k} className="min-w-0"><dt className="text-[10.5px] text-faint">{k}</dt><dd className="truncate" title={v}>{v}</dd></div>
                ))}
              </dl>
            </Section>
            {news.length > 0 && (
              <Section title="最新公告" dense extra={<button className="text-[11px] text-mute hover:text-accent" onClick={() => setQuery({ tab: "news" })}>全部 {news.length}</button>}>
                <ul className="space-y-1">
                  {news.slice(0, 4).map(([at, title, url]) => (
                    <li key={url} className="min-w-0">
                      <a href={url} target="_blank" rel="noreferrer" className="block truncate text-[11.5px] hover:text-accent" title={title}>{title}</a>
                      <span className="text-[10px] text-faint">{dateOf(at)}</span>
                    </li>
                  ))}
                </ul>
              </Section>
            )}
          </div>
        </div>
      )}

      {tab === "players" && (
        <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_320px]">
          <Section title="在线人数（近 30 天）" info="需要 Supabase 采集：数据库每 30 分钟记录一次追踪游戏的在线人数。未连接时只显示当前值。" dense>
            {hist.loading ? <Skeleton h={220} /> : merged.length > 2 ? (
              <LineChart height={260} name={`players-${g.id}`} series={[{ name: "在线", data: merged }]} />
            ) : (
              <Empty
                title={now.data ? `当前 ${num(players)} 人在线` : "还没有云端历史"}
                hint="连接 Supabase 并等待几次采集后，这里会显示 30 天的在线曲线、每日峰值与工作日分布。"
                action={<a className="btn" href="#/status">查看数据状态</a>}
              />
            )}
          </Section>
          <div className="space-y-3">
            <Section title="工作日 × 小时" dense info="由数据库按星期与小时聚合，用于判断活跃时段。">
              {h?.weekhour?.length ? <WeekHour data={h.weekhour} /> : <Empty compact title="暂无分布数据" hint="需要至少一周的采集。" />}
            </Section>
            <Section title="每日峰值" dense>
              {h?.daily?.length ? (
                <HBars format={num} data={[...h.daily].slice(-10).reverse().map((x) => ({ label: dateOfDay(Math.floor(x[0] / 86400)), value: x[2] }))} />
              ) : <Empty compact title="暂无日汇总" />}
            </Section>
          </div>
        </div>
      )}

      {tab === "price" && (
        <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_320px]">
          <Section title="价格历史" info="只在价格变化时写入记录；数据从开始采集起累积，不做插值。" dense>
            {hist.loading ? <Skeleton h={220} /> : prices.length > 1 ? (
              <LineChart
                height={260}
                name={`price-${g.id}`}
                series={[{ name: "价格（元）", data: prices.map((p) => [p[0], p[1] / 100]) }]}
                format={(v) => `¥${v.toFixed(0)}`}
              />
            ) : (
              <Empty title="还没有足够的价格记录" hint="价格只在变化时写入，所以需要一段时间积累。当前价格与折扣来自本次爬取。" action={<a className="btn" href="#/status">数据状态</a>} />
            )}
          </Section>
          <div className="space-y-3">
            <Section title="当前价格" dense>
              <div className="flex items-baseline gap-2">
                <span className="text-[22px] font-semibold">{yuan(g.price)}</span>
                {g.discount > 0 && <span className="text-[11px] text-good">-{g.discount}% 原价 {yuan(g.original)}</span>}
              </div>
              <p className="mt-1 text-[11.5px] text-mute">{verdict.text}</p>
              <div className="mt-2 flex items-center gap-1.5">
                <button className={cn("btn !h-7 !px-2 !text-[11px]", watch && "!border-accent/50 !text-accent")} onClick={() => toggleWatch(g.id, g.price)}>{watch ? "已收藏" : "收藏并设目标价"}</button>
              </div>
              {watch && <p className="mt-1 text-[10.5px] text-faint">目标价在「我的记录」里设置；到价后会在通知中心提醒。</p>}
            </Section>
            <Section title="记录区间" dense>
              <dl className="grid grid-cols-2 gap-2 text-[11.5px]">
                <div><dt className="text-faint">最低</dt><dd>{minPrice != null ? yuan(minPrice) : "—"}</dd></div>
                <div><dt className="text-faint">最高</dt><dd>{maxPrice != null ? yuan(maxPrice) : "—"}</dd></div>
                <div><dt className="text-faint">记录条数</dt><dd>{prices.length}</dd></div>
                <div><dt className="text-faint">数据起点</dt><dd>{prices.length ? dateOf(prices[0][0]) : "—"}</dd></div>
              </dl>
            </Section>
          </div>
        </div>
      )}

      {tab === "reviews" && (
        <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_320px]">
          <Section title="好评率历史（近 36 个月）" info="来自 Steam 评价直方图；最后一根月柱若未结束会被移除，避免假性下跌。" dense>
            {det.loading ? <Skeleton h={220} /> : rate.length > 1 ? <LineChart height={256} name={`rate-${g.id}`} series={[{ name: "好评率 %", data: rate }]} /> : <Empty title="暂无评价历史" hint="部分长尾游戏没有公开的评价直方图。" />}
          </Section>
          <div className="space-y-3">
            <Section title="当前口碑" dense>
              <div className="flex items-baseline gap-2"><span className="text-[22px] font-semibold">{g.pct >= 0 ? `${g.pct}%` : "—"}</span><span className="text-[11px] text-mute">{reviewTone(g.pct)}</span></div>
              <p className="mt-1 text-[11.5px] text-mute">共 {num(g.count)} 条评测，Wilson 95% 下界 {(g.wilson * 100).toFixed(1)}%，用于排行时避免小样本虚高。</p>
              <div className="mt-2"><HBars format={num} data={[{ label: "全部评测", value: g.count }, { label: "中文评测", value: g.cnCount }]} /></div>
            </Section>
            <Section title="中文区" dense>
              {g.cnCount > 0 ? (
                <>
                  <div className="flex items-baseline gap-2"><span className="text-[20px] font-semibold">{g.cnPct}%</span><span className="text-[11px] text-mute">{num(g.cnCount)} 条中文评测</span></div>
                  <p className="mt-1 text-[11.5px] text-mute">{g.cnPct - g.pct >= 3 ? "中文玩家评价明显高于总体。" : g.cnPct - g.pct <= -3 ? "中文玩家评价低于总体，可能有本地化或联机问题。" : "与总体口碑接近。"}</p>
                </>
              ) : <p className="text-[11.5px] text-mute">还没有中文评测。</p>}
            </Section>
          </div>
        </div>
      )}

      {tab === "langs" && (
        <Section title="支持的语言" sub={langs.length ? `共 ${langs.length} 种 · 数据来自 Steam 商店接口` : undefined} dense>
          {det.loading ? <Skeleton h={140} /> : langs.length ? (
            <div className="grid gap-1 sm:grid-cols-2 lg:grid-cols-3">
              {[...langs].sort((a, b) => a[0] - b[0]).map(([idx, sup, audio, sub]) => (
                <div key={idx} className="flex items-center gap-2 rounded-md border border-line px-2 py-1 text-[11.5px]">
                  <span className="min-w-0 flex-1 truncate">{LANG_NAMES[idx] ?? `语言 ${idx}`}</span>
                  {audio ? <Badge tone="good">配音</Badge> : null}
                  {sub ? <Badge>字幕</Badge> : null}
                  {sup && !audio && !sub ? <Badge>界面</Badge> : null}
                </div>
              ))}
            </div>
          ) : <Empty compact title="暂无语言信息" hint="可以在 Steam 页面查看支持的语言列表。" />}
        </Section>
      )}

      {tab === "news" && (
        <Section title="官方公告与更新" sub={`${news.length} 条 · 来自 Steam 社区公告`} dense>
          {det.loading ? <Skeleton h={160} /> : news.length ? (
            <ul className="divide-y divide-line">
              {news.map(([at, title, url]) => (
                <li key={url} className="py-1.5">
                  <a href={url} target="_blank" rel="noreferrer" className="flex items-baseline gap-2 hover:text-accent">
                    <span className="min-w-0 flex-1 truncate text-[12px]">{title}</span>
                    <span className="shrink-0 text-[10.5px] text-faint">{dateOf(at)}</span>
                  </a>
                </li>
              ))}
            </ul>
          ) : <Empty compact title="暂无公告" hint="部分游戏不发布社区公告，或接口被拦截。" />}
        </Section>
      )}

      {tab === "ach" && (
        <Section title="全球成就完成率" sub={ach.length ? `${ach.length} 个成就 · 按完成率排序` : undefined} dense>
          {det.loading ? <Skeleton h={160} /> : ach.length ? (
            <>
              <div className="grid gap-1 sm:grid-cols-2">
                {ach.map((p, i) => (
                  <div key={i} className="flex items-center gap-2 text-[11.5px]">
                    <span className="w-4 text-right text-faint">{i + 1}</span>
                    <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-raise">
                      <span className="block h-full rounded-full bg-accent/70" style={{ width: `${Math.min(100, p)}%` }} />
                    </span>
                    <span className="w-10 text-right">{p}%</span>
                  </div>
                ))}
              </div>
              <p className="mt-2 text-[10.5px] text-faint">完成率来自 Steam 全球成就统计，不含成就名称（接口不返回本地化名称）。</p>
            </>
          ) : <Empty compact title="暂无成就数据" hint="没有成就的游戏，或接口被拦截。" />}
        </Section>
      )}

      {shot !== null && shots.length > 0 && <Lightbox shots={shots} start={shot} close={() => setShot(null)} />}
      <p className="text-[10.5px] text-faint">数据口径：价格为国区人民币；好评率与 Wilson 修正来自 Steam 评测；在线与历史来自 Steam 官方与本站 Supabase 采集。</p>
    </>
  );
}
