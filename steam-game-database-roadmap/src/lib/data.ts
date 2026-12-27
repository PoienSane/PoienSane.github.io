import { useSyncExternalStore } from "react";
import seed from "../data/seed.json";
import { settings, today } from "./util";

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
  /** 拼音首字母（搜索用，惰性计算） */
  ini?: string;
  /** 发售年份（惰性计算并缓存：原来每次筛选都 new Date，20 万次很贵） */
  yr?: number;
}
export interface Meta {
  updatedAt: number;
  total: number;
  onSale: number;
  free: number;
  cn: number;
  /** 被 Steam 标记为成人内容（分级 3/4）的条目数，老数据可能没有 */
  adult?: number;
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

export const F = { win: 1, mac: 2, linux: 4, cnUI: 8, cnAudio: 16, free: 32, soon: 64, vr: 512, pad: 1024, adult: 2048 };
export const isAdult = (g: { flags: number }) => (g.flags & F.adult) !== 0;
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

/** 是否隐藏成人内容（设置项，默认显示）。byId 始终保留全量，只改变对外可见的 games 列表 */
let hideAdult = !settings.get().adult;
const visible = (g: Game) => !hideAdult || !(g.flags & F.adult);
/** 当前是否隐藏了成人内容（byId 里仍保留，供深链与收藏使用） */
export const adultHidden = () => hideAdult;
const seedMeta = (seed.meta as unknown as Meta) ?? null;
const seedRows = (seed.rows as unknown as Row[]) ?? [];
function build(meta: Meta, rows: Row[], status: DataState["status"]): DataState {
  const all = rows.map(toGame);
  return {
    meta, games: all.filter(visible), byId: new Map(all.map((g) => [g.id, g])), version: 1, status, loadedShards: 0, loadingAll: false, loadError: "",
  };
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
        const all = rows.map(toGame);
        // 重新初始化时把分片进度一起清掉，否则 retryInit 之后只会剩下 core 里的游戏
        doneShards.clear();
        allPromise = null;
        // byId 保存全量（含成人内容）：隐藏开关只影响列表，详情页 / 深链仍然能查到
        set({ meta, games: all.filter(visible), byId: new Map(all.map((g) => [g.id, g])), status: "ready", loadedShards: 0, loadError: "" });
        void loadArt();
        setTimeout(() => warmSearchIndex(), 600);
        setTimeout(() => void loadAll(), 30); // 默认加载全库，而不是只给核心子集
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
/** 已完整加载的分片编号：并行加载时用来累计进度与去重 */
const doneShards = new Set<number>();
/** 加载全库分片（长尾游戏）：并发 4 路，比逐个串行快得多 */
export function loadAll(): Promise<void> {
  if (allPromise) return allPromise;
  allPromise = (async () => {
    await initData();
    if (state.status !== "ready") {
      allPromise = null;
      return;
    }
    const total = state.meta.shards.length;
    const todo = Array.from({ length: total }, (_, i) => i).filter((i) => !doneShards.has(i));
    if (!todo.length) {
      set({ loadedShards: doneShards.size });
      return;
    }
    set({ loadingAll: true, loadError: "" });
    let idx = 0;
    let failed = false;
    const worker = async () => {
      while (idx < todo.length) {
        const i = todo[idx++];
        try {
          const rows = await fetchJSON<Row[]>(`${base}shard-${i}.json${vq()}`, { timeout: 30000, noCache: false });
          const add: Game[] = [];
          for (const r of rows) {
            const g = toGame(r);
            if (!state.byId.has(g.id)) add.push(g);
          }
          add.forEach((g) => state.byId.set(g.id, g));
          doneShards.add(i);
          set({ games: state.games.concat(add.filter((g) => visible(g))), loadedShards: doneShards.size });
        } catch (e) {
          failed = true;
          set({ loadError: e instanceof Error ? e.message : String(e) });
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(4, todo.length) }, worker));
    set({ loadingAll: false });
    warmSearchIndex();
    if (failed) allPromise = null; // 允许重试失败的分片
  })();
  return allPromise;
}

export const allLoaded = () => state.loadedShards >= state.meta.shards.length;

export function setAdultVisible(show: boolean) {
  hideAdult = !show;
  set({ games: [...state.byId.values()].filter(visible) });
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

// ---------- 全库详情分桶（collector/details-all.mjs 生成） ----------
/** 读取可能经过 gzip 的 JSON：有些静态服务器会自动解压，所以按文件头判断 */
async function fetchGz<T>(url: string): Promise<T> {
  const r = await fetch(url, { cache: "no-cache", signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const buf = new Uint8Array(await r.arrayBuffer());
  if (buf[0] === 0x1f && buf[1] === 0x8b) {
    const stream = new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"));
    return (await new Response(stream).json()) as T;
  }
  return JSON.parse(new TextDecoder().decode(buf)) as T;
}
type Raw = [string, string[], string[], string[], number[], number[], string];
const buckets = new Map<number, Promise<Record<string, Raw>>>();
export interface Info {
  desc: string;
  dev: string[];
  pub: string[];
  shots: string[];
  /** [语言, 界面, 配音, 字幕] */
  langs: [number, number, number, number][];
  tags: number[];
  hero: string;
}
export async function loadInfo(id: number): Promise<Info | null> {
  const b = id % 1024;
  if (!buckets.has(b)) buckets.set(b, fetchGz<Record<string, Raw>>(`${base}dx/${b}.json.gz`).catch(() => ({})));
  const r = (await buckets.get(b)!)[String(id)];
  if (!r) return null;
  const [desc, dev, pub, shots, langs, tags, hero] = r;
  return {
    desc, dev, pub, tags, hero,
    shots: shots.map((f) => `steam/apps/${id}/${f}`),
    langs: langs.map((v) => [v >> 3, v & 1, (v >> 1) & 1, (v >> 2) & 1]),
  };
}
let devPromise: Promise<Record<string, number[]>> | null = null;
export const loadDevs = () => (devPromise ??= fetchGz<Record<string, number[]>>(`${base}dev.json.gz`).catch(() => ({})));

/** 非默认路径的封面：id → [横版 capsule, 竖版封面（"-" 表示没有）] */
export let art: Record<string, [string, string]> = {};
async function loadArt() {
  try {
    art = await fetchGz<typeof art>(`${base}art.json.gz`);
    set({});
  } catch {
    /* 没有该文件时走默认路径 */
  }
}

export const LANG_NAMES = [
  "英语", "德语", "法语", "意大利语", "韩语", "西班牙语", "简体中文", "繁体中文", "俄语", "泰语", "日语", "葡萄牙语", "波兰语",
  "丹麦语", "荷兰语", "芬兰语", "挪威语", "瑞典语", "匈牙利语", "捷克语", "罗马尼亚语", "土耳其语", "葡萄牙语（巴西）", "保加利亚语",
  "希腊语", "阿拉伯语", "乌克兰语", "西班牙语（拉美）", "越南语", "印尼语",
];

/** 依次尝试各数据源读取一个附加文件；都没有时返回 null（功能降级而不是报错） */
export async function loadExtra<T>(file: string): Promise<T | null> {
  await initData();
  for (const b of [...new Set([base, ...BASES])]) {
    try {
      return file.endsWith(".gz") ? await fetchGz<T>(b + file) : await fetchJSON<T>(b + file, { timeout: 15000 });
    } catch {
      /* 下一个 */
    }
  }
  return null;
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
function assetCandidates(id: number, file: string) {
  if (/^https?:\/\//i.test(file)) {
    const match = file.match(/\/store_item_assets\/steam\/apps\/\d+\/(.+)$/);
    const urls = [file, file.replace("shared.akamai.steamstatic.com", "shared.fastly.steamstatic.com")];
    if (match) urls.push(`${CDN[2](id)}/${match[1]}`);
    return [...new Set(urls)];
  }
  const path = file.replace(/^\/?(?:store_item_assets\/)?steam\/apps\/[0-9]+\//, "").replace(/^\/+/, "");
  return CDN.map((base) => `${base(id)}/${path}`);
}
export const asset = (id: number, file: string) => assetCandidates(id, file)[0];
export function imageChain(g: { id: number; header: string }, kind: "wide" | "portrait" | "hero" | "thumb" = "wide", preferred?: string) {
  const x = art[g.id];
  const dir = g.header?.includes("/") ? g.header.split("/")[0] + "/" : "";
  const header = g.header || "header.jpg";
  const files: string[] = [];
  if (preferred) files.push(preferred);
  if (kind === "portrait" && x?.[1] !== "-") files.push(x?.[1] || "library_600x900.jpg");
  if (kind === "hero") files.push("library_hero.jpg", "page_bg_raw.jpg");
  if (kind === "thumb") files.push(`${dir}capsule_231x87.jpg`, header);
  else files.push(x?.[0] || `${dir}capsule_616x353.jpg`, header);
  files.push("header.jpg");
  return [...new Set(files.flatMap((file) => assetCandidates(g.id, file)))];
}
/** 截图链：先试 600×338 缩略图（正确保留 Steam 的 ?t= 查询串），再试原图与 CDN 镜像。 */
export const shotChain = (s: string, small = true) => {
  const path = s.replace(/^https?:\/\/[^/]+\//i, "").replace(/^\/?(?:store_item_assets\/)?/, "");
  const direct = /^https?:\/\//i.test(s);
  const appPath = path.match(/^steam\/apps\/(\d+)\/(.+)$/);
  const variants = (url: string) => small ? [url.replace(/\.jpg(?=[?#]|$)/i, ".600x338.jpg"), url] : [url];
  if (direct) {
    const urls = [s, s.replace("shared.akamai.steamstatic.com", "shared.fastly.steamstatic.com")];
    if (appPath) urls.push(`https://cdn.cloudflare.steamstatic.com/steam/apps/${appPath[1]}/${appPath[2]}`);
    return [...new Set(urls.flatMap(variants))];
  }
  const urls = ["shared.akamai.steamstatic.com", "shared.fastly.steamstatic.com"].map((host) => `https://${host}/store_item_assets/${path}`);
  if (appPath) urls.push(`https://cdn.cloudflare.steamstatic.com/steam/apps/${appPath[1]}/${appPath[2]}`);
  return [...new Set(urls.flatMap(variants))];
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

/** 标签在整个目录里的出现次数（IDF 用）；按数据版本缓存，避免每次进详情都全表扫一遍 */
let dfCache: { version: number; map: Map<number, number> } = { version: -1, map: new Map() };
export function tagFrequency() {
  if (dfCache.version === state.version) return dfCache.map;
  const map = new Map<number, number>();
  for (const g of state.games) for (const t of g.tags) map.set(t, (map.get(t) ?? 0) + 1);
  dfCache = { version: state.version, map };
  return map;
}

// ---------- 口径 ----------
export const isNew = (g: Game, days = 30) => g.day > today() - days && g.day <= today() && !(g.flags & F.soon);
export const reviewTone = (pct: number) => (pct < 0 ? "none" : pct >= 95 ? "好评如潮" : pct >= 80 ? "特别好评" : pct >= 70 ? "多半好评" : pct >= 40 ? "褒贬不一" : "差评如潮");
export const reviewColor = (pct: number) => (pct < 0 ? "var(--faint)" : pct >= 80 ? "var(--up)" : pct >= 65 ? "var(--warn)" : "var(--down)");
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

export function yearOf(g: Game) {
  if (g.yr === undefined) g.yr = g.day ? new Date(g.day * 86400000).getUTCFullYear() : 0;
  return g.yr;
}

// ---------- 搜索索引预热：中文名拼音首字母在空闲时段算好，首次输入不再卡顿 ----------
let warming = false;
export function warmSearchIndex() {
  if (warming) return;
  const todo = state.games.filter((g) => g.ini === undefined && g.count > 2000 && /[\u4e00-\u9fff]/.test(g.name));
  if (!todo.length) return;
  let i = 0;
  const idle: (cb: () => void) => void = (globalThis as { requestIdleCallback?: (cb: () => void) => void }).requestIdleCallback ?? ((cb) => setTimeout(cb, 24));
  const tick = () => {
    const end = Math.min(todo.length, i + 1200);
    for (; i < end; i++) todo[i].ini = initials(todo[i].name);
    if (i < todo.length) idle(tick); else warming = false;
  };
  warming = true;
  idle(tick);
}

// ---------- 新游雷达：把云端刚抓到的新游戏并入目录（GitHub 每日全量之外的增量） ----------
export interface NewRow {
  appid: number; name: string; release: number; soon: boolean; price: number; original: number; discount: number;
  header: string; pct: number; total: number; tags: number[]; flags: number; first_seen: string;
}
export function mergeDelta(rows: Row[]) {
  const add: Game[] = [];
  let changed = false;
  for (const r of rows) {
    const next = toGame(r);
    const old = state.byId.get(next.id);
    if (!old) { state.byId.set(next.id, next); add.push(next); continue; }
    if (old.price === next.price && old.discount === next.discount && old.count >= next.count) continue;
    Object.assign(old, {
      price: next.price, original: next.original, discount: next.discount, discountEnd: next.discountEnd, flags: next.flags,
      pct: next.pct >= 0 ? next.pct : old.pct, count: Math.max(old.count, next.count),
    });
    old.wilson = wilson(old.pct, old.count);
    old.value = valueScore(old.wilson, old.price, old.discount);
    changed = true;
  }
  if (add.length || changed) set({ games: state.games.concat(add.filter(visible)) });
}
export function mergeNew(rows: NewRow[]) {
  const add: Game[] = [];
  let changed = false;
  for (const r of rows) {
    const day = r.release ? Math.floor(r.release / 86400) : 0;
    const old = state.byId.get(r.appid);
    if (!old) {
      const g = toGame([r.appid, r.name, day, r.pct, r.total, r.price, r.original, r.discount, 0, r.tags ?? [], r.flags, r.header, -1, 0, -1, ""]);
      state.byId.set(g.id, g);
      add.push(g);
    } else if (old.count < r.total || old.price !== r.price) {
      Object.assign(old, { price: r.price, original: r.original, discount: r.discount, pct: r.pct >= 0 ? r.pct : old.pct, count: Math.max(old.count, r.total), flags: (old.flags & ~F.soon) | (r.flags & F.soon), wilson: wilson(r.pct >= 0 ? r.pct : old.pct, Math.max(old.count, r.total)) });
      changed = true;
    }
  }
  if (add.length || changed) set({ games: state.games.concat(add.filter(visible)) });
}
