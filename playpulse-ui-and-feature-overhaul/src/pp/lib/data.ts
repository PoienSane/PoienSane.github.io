"use client";
import { useSyncExternalStore } from "react";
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
export const deckOf = (g: Game) => (g.flags >> 7) & 3; // 0 未知 1 不支持 2 可玩 3 已验证
export const DECK = ["未知", "不支持", "可运行", "已验证"];

/** 好评率的 Wilson 95% 下界，修正小样本偏高 */
export function wilson(pct: number, n: number) {
  if (pct < 0 || !n) return 0;
  const p = pct / 100, z = 1.96, z2 = z * z;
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
  return { id, name, lower: name.toLowerCase(), day, pct, count, price, original, discount, discountEnd, tags, flags, header, cnPct, cnCount, players, icon, wilson: w, value: valueScore(w, price, discount) };
}

// ---------- 加载 ----------
const REMOTE = "https://poiensane.github.io/playpulse/data/";
const BASES = [process.env.NEXT_PUBLIC_DATA_BASE || "data/", REMOTE];
let base = BASES[0];

async function fetchJSON<T>(url: string): Promise<T> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json() as Promise<T>;
}

export interface DataState {
  meta: Meta;
  games: Game[];
  byId: Map<number, Game>;
  version: number;
  status: "loading" | "ready" | "error";
  loadedShards: number;
  loadingAll: boolean;
}
const emptyMeta: Meta = {
  updatedAt: 0, total: 0, onSale: 0, free: 0, cn: 0, coreCount: 0, shards: [], tags: {}, concurrent: [], mostPlayed: [],
  site: { online: 0, ingame: 0, series: [] }, calendar: {}, yearly: {}, trends: {},
};
let state: DataState = { meta: emptyMeta, games: [], byId: new Map(), version: 0, status: "loading", loadedShards: 0, loadingAll: false };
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
    set({ status: "loading" });
    for (const b of BASES) {
      try {
        const [meta, rows] = await Promise.all([fetchJSON<Meta>(b + "meta.json"), fetchJSON<Row[]>(b + "core.json")]);
        base = b;
        const games = rows.map(toGame);
        set({ meta, games, byId: new Map(games.map((g) => [g.id, g])), status: "ready" });
        return;
      } catch {
        /* 尝试下一个数据源 */
      }
    }
    started = null;
    set({ status: "error" });
  })();
  return started;
}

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
    set({ loadingAll: true });
    try {
      for (let i = state.loadedShards; i < state.meta.shards.length; i++) {
        const rows = await fetchJSON<Row[]>(`${base}shard-${i}.json`);
        const add = rows.map(toGame).filter((g) => !state.byId.has(g.id));
        add.forEach((g) => state.byId.set(g.id, g));
        set({ games: state.games.concat(add), loadedShards: i + 1 });
      }
    } catch {
      allPromise = null;
    }
    set({ loadingAll: false });
  })();
  return allPromise;
}

export const loadStaticDetail = (id: number) => fetchJSON<Detail>(`${base}d/${id}.json`).catch(() => null);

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
  changesPromise ??= (async () => {
    // 本次部署自带的增量优先，其次是线上站点
    for (const b of BASES) {
      try {
        return await fetchJSON<Changes>(b + "changes.json");
      } catch {
        /* 下一个 */
      }
    }
    return null;
  })();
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
export function imageChain(g: { id: number; header: string }, kind: "wide" | "hero" = "wide") {
  const dir = g.header?.includes("/") ? g.header.split("/")[0] + "/" : "";
  const files: string[] = [];
  if (kind === "hero") files.push("library_hero.jpg");
  if (g.header) files.push(g.header);
  files.push("header.jpg", "capsule_616x353.jpg", `${dir}capsule_231x87.jpg`, "capsule_231x87.jpg");
  return [...new Set(files.flatMap((file) => CDN.map((b) => `${b(g.id)}/${file}`)))];
}
export const shotChain = (s: string) => {
  if (s.startsWith("http")) return [...new Set([s, s.replace("shared.akamai.steamstatic.com", "shared.fastly.steamstatic.com")])];
  return ["shared.akamai.steamstatic.com", "shared.fastly.steamstatic.com"].map((host) => `https://${host}/store_item_assets/${s}`);
};

// ---------- 搜索（支持拼音首字母） ----------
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
// 目录只有中文名时，常见英文名也能搜到
const ALIAS: [string, string][] = [
  ["艾尔登法环", "elden ring"], ["黑神话", "black myth wukong"], ["赛博朋克", "cyberpunk 2077"], ["巫师", "witcher"], ["怪物猎人", "monster hunter"],
  ["博德之门", "baldurs gate"], ["双人成行", "it takes two"], ["只狼", "sekiro"], ["荒野大镖客", "red dead redemption"], ["星露谷", "stardew valley"],
  ["泰拉瑞亚", "terraria"], ["空洞骑士", "hollow knight silksong"], ["哈迪斯", "hades"], ["天际线", "cities skylines"], ["文明", "civilization"],
  ["侠盗猎车", "gta grand theft auto"], ["生化危机", "resident evil biohazard"], ["黑暗之魂", "dark souls"], ["地平线", "forza horizon"], ["最后生还者", "the last of us"],
  ["霍格沃茨", "hogwarts legacy"], ["底特律", "detroit become human"], ["消逝的光芒", "dying light"], ["求生之路", "left 4 dead"], ["传送门", "portal"],
  ["半衰期", "half-life"], ["欧洲卡车", "euro truck"], ["饥荒", "dont starve"], ["幻兽帕鲁", "palworld"], ["彩虹六号", "rainbow six"],
  ["无人深空", "no mans sky"], ["漫威蜘蛛侠", "marvel spider-man"], ["战神", "god of war"], ["刺客信条", "assassins creed"], ["只只大冒险", "pico park"],
];
const aliasOf = (name: string) => ALIAS.filter(([zh]) => name.includes(zh)).map(([, en]) => en).join(" ");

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
    else if (s.length >= 3 && g.count > 500 && /[\u4e00-\u9fff]/.test(g.name) && aliasOf(g.name).includes(s)) score = 35;
    else if (latin && g.count > 2000 && /[\u4e00-\u9fff]/.test(g.name) && (g.ini ??= initials(g.name)).startsWith(s)) score = 30;
    if (score) scored.push([score + Math.log10(g.count + 1) * 6, g]);
  }
  return scored.sort((a, b) => b[0] - a[0]).slice(0, limit).map((x) => x[1]);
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

// ---------- 排行口径 ----------
export const isNew = (g: Game, days = 30) => g.day > today() - days && g.day <= today() && !(g.flags & F.soon);

export function median(a: number[]) {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
