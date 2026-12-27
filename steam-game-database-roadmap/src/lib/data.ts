import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import seed from "../data/seed.json";
import { today } from "./util";

export interface Game {
  id: number;
  name: string;
  lower: string;
  day: number;
  pct: number;
  count: number;
  price: number;
  original: number;
  discount: number;
  discountEnd: number;
  tags: number[];
  flags: number;
  header: string;
  cnPct: number;
  cnCount: number;
  players: number;
  icon: string;
  wilson: number;
  value: number;
  ini?: string;
}
export interface Meta {
  updatedAt: number;
  total: number;
  onSale: number;
  free: number;
  cn: number;
  coreCount: number;
  shards: number[];
  details?: number;
  richDetails?: number;
  tags: Record<string, string>;
  concurrent: [number, number, number][];
  mostPlayed: [number, number, number, number][];
  site: { online: number; ingame: number; series: [number, number][] };
  calendar: Record<string, number>;
  yearly: Record<string, number>;
  trends: Record<string, number[]>;
}
export interface Detail {
  desc: string;
  dev: string[];
  pub: string[];
  shots: string[];
  hero: string;
  langs: [number, number, number, number][];
  hist?: [number, number, number][];
  news?: [number, string, string][];
  ach?: number[];
}

export const F = { win: 1, mac: 2, linux: 4, cnUI: 8, cnAudio: 16, free: 32, soon: 64, vr: 512, pad: 1024 };
export const DECK = ["未知", "不支持", "可运行", "已验证"];
export const deckOf = (g: { flags: number }) => (g.flags >> 7) & 3;

/** 好评率的 Wilson 95% 下界，修正小样本偏高 */
export function wilson(pct: number, n: number) {
  if (pct < 0 || !n) return 0;
  const p = pct / 100;
  const z = 1.96;
  const z2 = z * z;
  return (p + z2 / (2 * n) - z * Math.sqrt((p * (1 - p) + z2 / (4 * n)) / n)) / (1 + z2 / n);
}
/** 入手分：口碑 60% + 折扣力度 25% + 价格门槛 15% */
function valueScore(w: number, price: number, disc: number) {
  const cheap = price < 0 ? 0 : Math.max(0, 1 - price / 30000);
  return Math.round((w * 0.6 + (disc / 100) * 0.25 + cheap * 0.15) * 100);
}

type Row = (string | number | number[])[];
function toGame(r: Row): Game {
  const [id, name, day, pct, count, price, original, discount, discountEnd, tags, flags, header, cnPct, cnCount, players, icon] = r as [
    number, string, number, number, number, number, number, number, number, number[], number, string, number, number, number, string,
  ];
  const w = wilson(pct, count);
  return {
    id, name, lower: name.toLowerCase(), day, pct, count, price, original, discount, discountEnd,
    tags: tags || [], flags, header: header || "", cnPct, cnCount, players, icon: icon || "", wilson: w,
    value: valueScore(w, price, discount),
  };
}

// ---------- 加载 ----------
const LOCAL = "data/";
const REMOTE = "https://poiensane.github.io/playpulse/data/";
const env = (import.meta as unknown as { env?: Record<string, string> }).env ?? {};
const BASES = [env.VITE_DATA_BASE || LOCAL, REMOTE].filter(Boolean);
let base = BASES[0];

async function fetchJSON<T>(url: string, opts?: { timeout?: number; noCache?: boolean }): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts?.timeout ?? 15000);
  try {
    const r = await fetch(url, { signal: ctrl.signal, ...(opts?.noCache === false ? {} : { cache: "no-cache" as RequestCache }) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return (await r.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}
/** 分片/详情按数据版本加查询参数：同一版数据可长期走浏览器缓存，换版自动失效 */
const vq = () => (state.meta.updatedAt ? `?v=${state.meta.updatedAt}` : "");

export interface DataState {
  meta: Meta;
  games: Game[];
  byId: Map<number, Game>;
  version: number;
  /** loading：首次请求中；ready：远端目录；fallback：远端失败，用内置样本 */
  status: "loading" | "ready" | "fallback";
  loadedShards: number;
  loadingAll: boolean;
  loadError: string;
}

const seedMeta = (seed.meta as unknown as Meta) ?? null;
const seedRows = (seed.rows as unknown as Row[]) ?? [];
function build(meta: Meta, rows: Row[], status: DataState["status"]): DataState {
  const games = rows.map(toGame);
  return { meta, games, byId: new Map(games.map((g) => [g.id, g])), version: 1, status, loadedShards: 0, loadingAll: false, loadError: "" };
}
const initial: DataState = seedMeta && seedRows.length
  ? build({ ...seedMeta, shards: [] }, seedRows, "loading")
  : {
      meta: {
        updatedAt: 0, total: 0, onSale: 0, free: 0, cn: 0, coreCount: 0, shards: [], tags: {}, concurrent: [], mostPlayed: [],
        site: { online: 0, ingame: 0, series: [] }, calendar: {}, yearly: {}, trends: {},
      },
      games: [], byId: new Map(), version: 0, status: "loading", loadedShards: 0, loadingAll: false, loadError: "",
    };
let state: DataState = initial;
const listeners = new Set<() => void>();
function set(patch: Partial<DataState>) {
  state = { ...state, ...patch, version: state.version + 1 };
  listeners.forEach((l) => l());
}
export const getData = () => state;
const sub = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
export const useData = () => useSyncExternalStore(sub, getData, getData);

let started: Promise<void> | null = null;
export function initData(): Promise<void> {
  if (started) return started;
  started = (async () => {
    set({ status: "loading", loadError: "" });
    for (const b of BASES) {
      try {
        const meta = await fetchJSON<Meta>(b + "meta.json", { timeout: 12000 });
        const rows = await fetchJSON<Row[]>(b + `core.json?v=${meta.updatedAt || ""}`, { timeout: 20000, noCache: false });
        base = b;
        const games = rows.map(toGame);
        set({ meta, games, byId: new Map(games.map((g) => [g.id, g])), status: "ready", loadedShards: 0, loadError: "" });
        return;
      } catch (e) {
        set({ loadError: e instanceof Error ? e.message : String(e) });
      }
    }
    started = null;
    // 远端也失败时保留内置样本，页面仍然可用
    set({ status: "fallback" });
  })();
  return started;
}
export const retryInit = () => {
  started = null;
  return initData();
};

let allPromise: Promise<void> | null = null;
/** 加载全库分片（长尾游戏） */
export function loadAll(): Promise<void> {
  if (allPromise) return allPromise;
  allPromise = (async () => {
    await initData();
    if (state.status !== "ready") {
      allPromise = null;
      return;
    }
    if (state.loadedShards >= state.meta.shards.length) return;
    set({ loadingAll: true });
    try {
      const from = state.loadedShards;
      // 先并行下载全部分片（顺序仍按编号应用，进度计数不变）
      const pending: Promise<Row[]>[] = [];
      for (let i = from; i < state.meta.shards.length; i++) pending.push(fetchJSON<Row[]>(`${base}shard-${i}.json${vq()}`, { timeout: 30000, noCache: false }));
      for (let k = 0; k < pending.length; k++) {
        const rows = await pending[k];
        const add: Game[] = [];
        for (const r of rows) {
          const g = toGame(r);
          if (!state.byId.has(g.id)) add.push(g);
        }
        add.forEach((g) => state.byId.set(g.id, g));
        set({ games: state.games.concat(add), loadedShards: from + k + 1 });
      }
    } catch (e) {
      set({ loadError: e instanceof Error ? e.message : String(e) });
      allPromise = null;
    }
    set({ loadingAll: false });
  })();
  return allPromise;
}
export const allLoaded = () => state.loadedShards >= state.meta.shards.length;

/** 目录覆盖情况：页面用来显示「已载入 x / 19.5 万」 */
export const coverage = () => ({
  loaded: state.games.length,
  total: state.meta.total,
  shards: state.loadedShards,
  shardTotal: state.meta.shards.length,
  complete: state.loadedShards >= state.meta.shards.length,
  loading: state.loadingAll,
});

/**
 * 空闲时后台把长尾分片全部载入，让所有页面的数量、筛选、搜索都覆盖 19.5 万款。
 * 省流量模式、慢速移动网络下不自动载入（页面里仍有「载入全库」按钮）。
 */
export function prefetchAll(): Promise<void> {
  if (allPromise) return allPromise;
  try {
    const conn = (navigator as unknown as { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    if (conn?.saveData) return Promise.resolve();
    if (matchMedia("(max-width: 767px)").matches && !/4g/.test(conn?.effectiveType ?? "4g")) return Promise.resolve();
  } catch {
    /* 老浏览器没有这些接口 */
  }
  return loadAll();
}

const detailCache = new Map<number, Promise<Detail | null>>();
export const loadStaticDetail = (id: number): Promise<Detail | null> => {
  let p = detailCache.get(id);
  if (!p) {
    p = fetchJSON<Detail>(`${base}d/${id}.json${vq()}`, { timeout: 12000, noCache: false }).catch(() => null);
    // 失败（多半是数据基址还没切到可用源）不缓存，下次重试还有机会
    void p.then((r) => {
      if (!r) detailCache.delete(id);
    });
    detailCache.set(id, p);
    if (detailCache.size > 300) {
      const oldest = detailCache.keys().next().value;
      if (oldest !== undefined) detailCache.delete(oldest);
    }
  }
  return p;
};

// ---------- 实时详情兜底：静态文件里没有的游戏，打开详情时直接向 Steam 商店接口取 ----------
// 商店接口公开可跨域读取；任一项失败都不影响其余项，整体失败时返回 null，由页面降级显示。
async function softJSON<T>(url: string): Promise<T | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const r = await fetch(url, { signal: ctrl.signal });
    return r.ok ? ((await r.json()) as T) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
// 与详情页 LANG 数组一一对应的语言名（Steam 商店页 supported_languages 里的英文名）
const LANG_BY_NAME: Record<string, number> = {
  English: 0, German: 1, French: 2, Italian: 3, Korean: 4, "Spanish - Spain": 5, "Simplified Chinese": 6, "Traditional Chinese": 7,
  Russian: 8, Thai: 9, Japanese: 10, Portuguese: 11, Polish: 12, Danish: 13, Dutch: 14, Finnish: 15, Norwegian: 16, Swedish: 17,
  Hungarian: 18, Czech: 19, Romanian: 20, Turkish: 21, "Portuguese - Brazil": 22, Bulgarian: 23, Greek: 24, Arabic: 25,
  Ukrainian: 26, "Spanish - Latin America": 27, Vietnamese: 28, Indonesian: 29,
};
export const LANG_NAMES = [
  "英语", "德语", "法语", "意大利语", "韩语", "西班牙语", "简体中文", "繁体中文", "俄语", "泰语", "日语", "葡萄牙语", "波兰语",
  "丹麦语", "荷兰语", "芬兰语", "挪威语", "瑞典语", "匈牙利语", "捷克语", "罗马尼亚语", "土耳其语", "葡萄牙语（巴西）", "保加利亚语",
  "希腊语", "阿拉伯语", "乌克兰语", "西班牙语（拉美）", "越南语", "印尼语",
];

export async function loadLiveDetail(id: number): Promise<Detail | null> {
  const [app, hist, news, ach] = await Promise.all([
    softJSON<Record<string, { success: boolean; data?: Record<string, unknown> }>>(`https://store.steampowered.com/api/appdetails?appids=${id}&cc=cn&l=schinese`),
    softJSON<{ results?: { rollups?: { date: number; recommendations_up: number; recommendations_down: number }[] } }>(`https://store.steampowered.com/appreviewhistogram/${id}?l=schinese`),
    softJSON<{ appnews?: { newsitems?: { date: number; title: string; url: string }[] } }>(`https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid=${id}&count=12&maxlength=180&feeds=steam_community_announcements`),
    softJSON<{ achievementpercentages?: { achievements?: { percent: string }[] } }>(`https://api.steampowered.com/ISteamUserStats/GetGlobalAchievementPercentagesForApp/v2/?gameid=${id}`),
  ]);
  const d = app?.[String(id)]?.data as Record<string, unknown> | undefined;
  const rollups: [number, number, number][] = (hist?.results?.rollups || []).map((r) => [r.date, r.recommendations_up, r.recommendations_down]);
  const newsList: [number, string, string][] = (news?.appnews?.newsitems || []).map((n) => [n.date, n.title, n.url]);
  const achList: number[] = (ach?.achievementpercentages?.achievements || []).map((a) => Math.round(Number(a.percent) * 10) / 10);
  if (!d) return rollups.length || newsList.length ? { desc: "", dev: [], pub: [], shots: [], langs: [], hero: "", hist: rollups, news: newsList, ach: achList } : null;
  const langs: Detail["langs"] = [];
  for (const part of String(d.supported_languages || "").split(",")) {
    const clean = part.replace(/<[^>]*>/g, "").trim();
    const idx = LANG_BY_NAME[clean];
    if (idx === undefined || langs.some((x) => x[0] === idx)) continue;
    langs.push([idx, 1, part.includes("<b>*</b>") ? 1 : 0, 0]); // 商店页带 * 表示完整配音；字幕信息接口不提供，记 0
  }
  const marker = "/store_item_assets/";
  const shots = ((d.screenshots || []) as { path_full?: string }[])
    .map((s) => {
      const full = s?.path_full;
      if (!full) return "";
      const at = full.indexOf(marker);
      return at >= 0 ? full.slice(at + marker.length) : full;
    })
    .filter(Boolean)
    .slice(0, 10);
  const dev = Array.isArray(d.developers) ? (d.developers as string[]).map(String) : [];
  const pub = Array.isArray(d.publishers) ? (d.publishers as string[]).map(String) : [];
  const hero = (d.assets as { library_hero?: string } | undefined)?.library_hero;
  return {
    desc: String(d.short_description || ""),
    dev, pub, shots, langs,
    hero: typeof hero === "string" ? hero : "",
    hist: rollups, news: newsList, ach: achList,
  };
}
export async function loadLivePlayers(id: number): Promise<{ players: number; ts: number } | null> {
  const j = await softJSON<{ response?: { result: number; player_count: number } }>(`https://api.steampowered.com/ISteamUserStats/GetNumberOfCurrentPlayers/v1/?appid=${id}`);
  return j?.response?.result === 1 ? { players: j.response.player_count, ts: Math.floor(Date.now() / 1000) } : null;
}
/** 静态详情优先，缺失的字段用 Steam 实时接口补齐 */
export async function loadDetail(id: number): Promise<{ detail: Detail | null; live: boolean }> {
  const s = await loadStaticDetail(id);
  if (s && s.desc && s.shots?.length && s.hist?.length) return { detail: s, live: false };
  const l = await loadLiveDetail(id);
  if (!s) return { detail: l, live: !!l };
  if (!l) return { detail: s, live: false };
  return {
    detail: {
      desc: s.desc || l.desc,
      dev: s.dev?.length ? s.dev : l.dev,
      pub: s.pub?.length ? s.pub : l.pub,
      shots: s.shots?.length ? s.shots : l.shots,
      langs: s.langs?.length ? s.langs : l.langs,
      hero: s.hero || l.hero,
      hist: s.hist?.length ? s.hist : l.hist,
      news: s.news?.length ? s.news : l.news,
      ach: s.ach?.length ? s.ach : l.ach,
    },
    live: true,
  };
}

// ---------- 实时在线序列（页面打开期间逐分钟累积，并保存在本机） ----------
const LIVE_KEY = "pp.live";
type LiveStore = Record<string, [number, number][]>;
function readLive(): LiveStore {
  try {
    return JSON.parse(localStorage.getItem(LIVE_KEY) || "{}") as LiveStore;
  } catch {
    return {};
  }
}
let liveStore: LiveStore | null = null;
function liveWrite(id: number, ts: number, players: number) {
  liveStore ??= readLive();
  const list = (liveStore[String(id)] ??= []);
  if (list.length && list[list.length - 1][0] >= ts) return;
  list.push([ts, players]);
  liveStore[String(id)] = list.slice(-240);
  try {
    localStorage.setItem(LIVE_KEY, JSON.stringify(liveStore));
  } catch {
    /* 存储满了就只保留内存 */
  }
}

/**
 * 榜单 / 详情用的实时在线：首次读取本机历史，随后每隔 ms 拉一次 Steam 官方人数，
 * 累积成一条会「长出来」的曲线。页面不可见时暂停。
 */
export function useLiveSeries(ids: number[], ms = 60000) {
  const key = ids.slice(0, 8).join(",");
  const [tick, setTick] = useState(0);
  const [at, setAt] = useState(0);
  const [err, setErr] = useState(0);
  const [series, setSeries] = useState<Record<number, [number, number][]>>(() => {
    liveStore ??= readLive();
    const out: Record<number, [number, number][]> = {};
    for (const id of ids.slice(0, 8)) out[id] = [...(liveStore[String(id)] ?? [])];
    return out;
  });
  const list = useMemo(() => key.split(",").filter(Boolean).map(Number), [key]);
  useEffect(() => {
    if (!list.length) return;
    let alive = true;
    // 没有本机样本时，先用最近一次采集到的在线人数打底，图表不会从空开始
    liveStore ??= readLive();
    const store = liveStore;
    const now = Math.floor(Date.now() / 1000);
    for (const id of list) {
      if (store[String(id)]?.length) continue;
      const g = getData()?.byId.get(id);
      if (g && g.players > 0) store[String(id)] = [[now, g.players]];
    }
    setSeries(Object.fromEntries(list.map((id) => [id, [...(store[String(id)] ?? [])]])));
    const pull = async () => {
      const res = await Promise.all(list.map(async (id) => [id, await loadLivePlayers(id)] as const));
      if (!alive) return;
      let ok = 0;
      const next: Record<number, [number, number][]> = {};
      for (const [id, r] of res) {
        if (r) {
          ok++;
          liveWrite(id, r.ts, r.players);
        }
        next[id] = [...(store[String(id)] ?? [])];
      }
      setSeries(next);
      setErr(ok ? 0 : (n) => n + 1);
      if (ok) setAt(Math.floor(Date.now() / 1000));
      setTick((t) => t + 1);
    };
    void pull();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void pull();
    }, ms);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [key, ms]);
  return { series, at, tick, err };
}

// ---------- 爬取增量 ----------
export interface ChangeItem {
  i: number;
  n: string;
  h: string;
  p: number;
  d: number;
  pc: number;
  c: number;
  /** 变化前 / 变化后 */
  a?: number;
  b?: number;
}
export type ChangeKind = "added" | "priceDown" | "priceUp" | "saleStart" | "saleEnd" | "released" | "playersUp" | "playersDown" | "reviewsUp" | "ratingUp" | "ratingDown";
export interface Changes {
  from: number;
  to: number;
  counts: Record<ChangeKind, number>;
  lists: Record<ChangeKind, ChangeItem[]>;
  totals: Record<"total" | "onSale" | "free" | "cn" | "online", [number, number]>;
  runs: { at: number; total: number; added: number; priceDown: number; priceUp: number; saleStart: number; saleEnd: number }[];
}
let changesPromise: Promise<Changes | null> | null = null;
export function loadChanges() {
  if (!changesPromise) {
    changesPromise = (async () => {
      // 本次部署自带的增量优先，其次是线上站点
      for (const b of BASES) {
        try {
          return await fetchJSON<Changes>(b + "changes.json", { timeout: 12000 });
        } catch {
          /* 下一个 */
        }
      }
      return null;
    })();
    // 两个源都失败时别把 null 永久缓存，否则此后断网恢复也看不到动态页数据
    void changesPromise.then((r) => {
      if (!r) changesPromise = null;
    });
  }
  return changesPromise;
}

/** 去掉尚未结束的最后一个月，避免曲线末端假性下跌 */
export function completeHist(h: [number, number, number][] = []) {
  if (h.length < 3) return h;
  const [a, b] = h.slice(-2);
  return b[0] - a[0] > 86400 * 25 && Date.now() / 1000 - b[0] < 86400 * 31 ? h.slice(0, -1) : h;
}

// ---------- 图片 ----------
const CDN = [
  (id: number) => `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${id}`,
  (id: number) => `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${id}`,
  (id: number) => `https://cdn.cloudflare.steamstatic.com/steam/apps/${id}`,
];
export const asset = (id: number, file: string) => `${CDN[0](id)}/${file}`;
export function imageChain(g: { id: number; header: string }, kind: "wide" | "portrait" | "hero" | "thumb" = "wide") {
  const dir = g.header?.includes("/") ? g.header.split("/")[0] + "/" : "";
  const files: string[] = [];
  if (kind === "portrait") files.push("library_600x900.jpg");
  if (kind === "hero") files.push("library_hero.jpg");
  if (g.header) files.push(g.header);
  if (kind === "thumb") files.push(`${dir}capsule_231x87.jpg`, "capsule_231x87.jpg", "capsule_616x353.jpg", "header.jpg");
  else files.push("capsule_616x353.jpg", "header.jpg", `${dir}capsule_231x87.jpg`, "capsule_231x87.jpg");
  // 同一资源按镜像顺序交错尝试，坏图立即换下一个镜像
  return [...new Set(files.flatMap((file) => CDN.map((b) => `${b(g.id)}/${file}`)))];
}
/** 截图：优先 600×338 缩略图，失败再回退原图与另一镜像 */
export const shotChain = (s: string) => {
  const hosts = ["shared.akamai.steamstatic.com", "shared.fastly.steamstatic.com"];
  if (s.startsWith("http")) {
    const small = s.replace(/\.jpg(?=[?#]|$)/, ".600x338.jpg");
    return [...new Set([small, s, s.replace("shared.akamai.steamstatic.com", "shared.fastly.steamstatic.com")])];
  }
  return hosts.flatMap((host) => {
    const full = `https://${host}/store_item_assets/${s}`;
    return [full.replace(/\.jpg(?=[?#]|$)/, ".600x338.jpg"), full];
  });
};
export const iconUrl = (g: { id: number; icon: string }) =>
  g.icon ? `https://shared.akamai.steamstatic.com/community_assets/images/apps/${g.id}/${g.icon}.jpg` : "";

// ---------- 搜索（支持拼音首字母与常见英文别名） ----------
const BOUND = "阿八嚓哒妸发旮哈讥咔垃痳拏噢妑七呥扨它穵夕丫帀";
const LET = "abcdefghjklmnopqrstwxyz";
let collator: Intl.Collator | null = null;
function initials(s: string) {
  collator ??= new Intl.Collator("zh-CN-u-co-pinyin");
  let out = "";
  for (const c of s) {
    if (c >= "\u4e00" && c <= "\u9fff") {
      let i = BOUND.length - 1;
      while (i >= 0 && collator.compare(c, BOUND[i]) < 0) i--;
      out += LET[i] ?? "";
    } else if (/[a-z0-9]/i.test(c)) out += c.toLowerCase();
  }
  return out;
}
// 目录里大量是中文名，常见英文名 / 系列名也能搜到
const ALIAS: [string, string][] = [
  ["艾尔登法环", "elden ring"], ["黑神话", "black myth wukong"], ["赛博朋克", "cyberpunk 2077"], ["巫师", "witcher"], ["怪物猎人", "monster hunter"],
  ["博德之门", "baldurs gate"], ["双人成行", "it takes two"], ["只狼", "sekiro"], ["荒野大镖客", "red dead redemption"], ["星露谷", "stardew valley"],
  ["泰拉瑞亚", "terraria"], ["空洞骑士", "hollow knight silksong"], ["哈迪斯", "hades"], ["天际线", "cities skylines"], ["文明", "civilization"],
  ["侠盗猎车", "gta grand theft auto"], ["生化危机", "resident evil biohazard"], ["黑暗之魂", "dark souls"], ["地平线", "forza horizon"], ["最后生还者", "the last of us"],
  ["霍格沃茨", "hogwarts legacy"], ["底特律", "detroit become human"], ["消逝的光芒", "dying light"], ["求生之路", "left 4 dead"], ["传送门", "portal"],
  ["半衰期", "half-life"], ["欧洲卡车", "euro truck"], ["饥荒", "dont starve"], ["幻兽帕鲁", "palworld"], ["彩虹六号", "rainbow six"],
  ["无人深空", "no mans sky"], ["蜘蛛侠", "spider-man"], ["战神", "god of war"], ["刺客信条", "assassins creed"], ["全面战争", "total war"],
  ["最终幻想", "final fantasy"], ["女神异闻录", "persona"], ["死亡搁浅", "death stranding"], ["光环", "halo"], ["极限竞速", "forza"],
  ["帝国时代", "age of empires"], ["红色警戒", "red alert"], ["星际争霸", "starcraft"], ["魔兽争霸", "warcraft"], ["暗黑破坏神", "diablo"],
];
const aliasCache = new Map<number, string>();
const aliasOf = (g: Game) => {
  let v = aliasCache.get(g.id);
  if (v === undefined) {
    v = ALIAS.filter(([zh]) => g.name.includes(zh)).map(([, en]) => en).join(" ");
    aliasCache.set(g.id, v);
  }
  return v;
};

export function search(q: string, limit = 12): Game[] {
  const s = q.trim().toLowerCase();
  if (!s) return [];
  const appid = /app\/(\d+)/.exec(s)?.[1] ?? (/^\d{2,}$/.test(s) ? s : "");
  const latin = /^[a-z]{2,8}$/.test(s);
  const scored: [number, Game][] = [];
  for (const g of state.games) {
    let score = 0;
    if (appid && g.id === +appid) score = 100;
    else if (g.lower === s) score = 90;
    else if (g.lower.startsWith(s)) score = 60;
    else if (g.lower.includes(s)) score = 40;
    else if (s.length >= 3 && g.count > 500 && /[\u4e00-\u9fff]/.test(g.name) && aliasOf(g).includes(s)) score = 35;
    else if (latin && g.count > 2000 && /[\u4e00-\u9fff]/.test(g.name) && (g.ini ??= initials(g.name)).startsWith(s)) score = 30;
    if (score) scored.push([score + Math.log10(g.count + 1) * 6, g]);
  }
  return scored.sort((a, b) => b[0] - a[0]).slice(0, limit).map((x) => x[1]);
}
/** 搜索但要求有评测数（避免冷门噪声） */
export function searchRanked(q: string, limit = 12) {
  return search(q, limit).filter((g) => g.count > 0);
}

/** 相似游戏：标签重合 + 口碑 + 价格带，附推荐理由 */
export function similar(g: Game, n = 8) {
  const mine = new Set(g.tags);
  return state.games
    .filter((x) => x.id !== g.id && x.count >= 100 && x.pct >= 70 && x.tags.some((t) => mine.has(t)))
    .map((x) => {
      const common = x.tags.filter((t) => mine.has(t));
      const near = g.price > 0 && x.price > 0 && Math.abs(x.price - g.price) < g.price * 0.4;
      return { g: x, common, near, s: common.length ** 2 * 3 + x.wilson * 8 + Math.log10(x.count) + (near ? 1 : 0) };
    })
    .sort((a, b) => b.s - a.s)
    .slice(0, n);
}

// ---------- 口径 ----------
export const isNew = (g: Game, days = 30) => g.day > today() - days && g.day <= today() && !(g.flags & F.soon);
export const reviewTone = (pct: number) => (pct < 0 ? "none" : pct >= 95 ? "好评如潮" : pct >= 80 ? "特别好评" : pct >= 70 ? "多半好评" : pct >= 40 ? "褒贬不一" : "差评如潮");
export const reviewColor = (pct: number) => (pct < 0 ? "var(--faint)" : pct >= 80 ? "var(--good)" : pct >= 65 ? "var(--c3)" : "var(--bad)");
export const tagNames = (g: Game, tags: Record<string, string>, n = 4) =>
  g.tags
    .slice(0, n)
    .map((t) => tags[t])
    .filter(Boolean);

/** 价格在历史区间中的位置：0 最低，1 最高；数据不足返回 null */
export function pricePosition(price: number, history: [number, number, number][], fallbackOriginal: number) {
  if (price < 0) return null;
  const list = history.map((h) => h[1]).filter((p) => p >= 0);
  if (fallbackOriginal > price) list.push(fallbackOriginal);
  if (list.length < 2) return null;
  const lo = Math.min(...list);
  const hi = Math.max(...list);
  if (hi <= lo) return null;
  return (price - lo) / (hi - lo);
}

export interface Verdict {
  text: string;
  tone: "ok" | "warn" | "mute";
}
export function priceVerdict(g: Game, pos: number | null): Verdict {
  if (g.flags & F.soon) return { text: "尚未发售，可先收藏等通知", tone: "mute" };
  if (g.flags & F.free) return { text: "免费游戏，直接开玩", tone: "ok" };
  if (g.price < 0) return { text: "国区暂不可购买", tone: "mute" };
  if (pos !== null) {
    if (pos <= 0.03) return { text: "本站记录的最低点，适合入手", tone: "ok" };
    if (pos <= 0.3) return { text: "价格处于低位", tone: "ok" };
    if (pos <= 0.65) return { text: "价格中等，可再等等", tone: "mute" };
    return { text: "接近历史高位，建议等待折扣", tone: "warn" };
  }
  if (g.discount >= 50) return { text: `半价以下（-${g.discount}%），力度较大`, tone: "ok" };
  if (g.discount > 0) return { text: `打折中（-${g.discount}%）`, tone: "mute" };
  return { text: "原价中，可关注等待折扣", tone: "mute" };
}

export const yearOf = (g: Game) => (g.day ? new Date(g.day * 86400000).getUTCFullYear() : 0);
