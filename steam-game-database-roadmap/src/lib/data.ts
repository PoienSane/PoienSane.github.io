import { useSyncExternalStore } from "react";
import seed from "../data/seed.json";

export interface Game {
  id: number; name: string; lower: string; day: number; pct: number; count: number;
  price: number; original: number; discount: number; discountEnd: number; tags: number[];
  flags: number; header: string; cnPct: number; cnCount: number; players: number; icon: string;
  wilson: number; value: number; ini?: string;
}
export interface Meta {
  updatedAt: number; total: number; onSale: number; free: number; cn: number; coreCount: number; shards: number[];
  tags: Record<string, string>;
  concurrent: [number, number, number][];
  mostPlayed: [number, number, number, number][];
  site: { online: number; ingame: number; series: [number, number][] };
  calendar: Record<string, number>;
  yearly: Record<string, number>;
  trends: Record<string, number[]>;
}
export interface Detail {
  desc: string; dev: string[]; pub: string[]; shots: string[]; hero: string;
  langs: [number, number, number, number][];
  hist?: [number, number, number][];
  news?: [number, string, string][];
  ach?: number[];
}

export const F = { win: 1, mac: 2, linux: 4, cnUI: 8, cnAudio: 16, free: 32, soon: 64, vr: 512, pad: 1024 };
export const deckOf = (g: Game) => (g.flags >> 7) & 3; // 0 未知 1 不支持 2 可玩 3 已验证
export const today = () => Math.floor(Date.now() / 86400000);

/** 好评率的 Wilson 95% 下界，修正小样本偏高 */
export function wilson(pct: number, n: number) {
  if (pct < 0 || !n) return 0;
  const p = pct / 100, z = 1.96, z2 = z * z;
  return (p + z2 / (2 * n) - z * Math.sqrt((p * (1 - p) + z2 / (4 * n)) / n)) / (1 + z2 / n);
}
/** 值得入手分：口碑 60% + 折扣力度 25% + 价格门槛 15% */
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

export interface DataState {
  meta: Meta;
  games: Game[];
  byId: Map<number, Game>;
  version: number;
  status: "loading" | "ready" | "fallback";
  loadedShards: number;
  loadingAll: boolean;
}

let state: DataState = build(seed.meta as unknown as Meta, seed.rows as unknown as Row[], "loading");
const listeners = new Set<() => void>();
function build(meta: Meta, rows: Row[], status: DataState["status"]): DataState {
  const games = rows.map(toGame);
  return { meta, games, byId: new Map(games.map((g) => [g.id, g])), version: 1, status, loadedShards: 0, loadingAll: false };
}
function set(patch: Partial<DataState>) {
  state = { ...state, ...patch, version: state.version + 1 };
  listeners.forEach((l) => l());
}
export const getData = () => state;
export const useData = () => useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), getData);

async function json<T>(path: string): Promise<T> {
  const r = await fetch(`data/${path}`);
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}

let started = false;
export async function initData() {
  if (started) return;
  started = true;
  try {
    const [meta, rows] = await Promise.all([json<Meta>("meta.json"), json<Row[]>("core.json")]);
    const next = build(meta, rows, "ready");
    set({ meta, games: next.games, byId: next.byId, status: "ready" });
  } catch {
    set({ status: "fallback" });
  }
}

let allPromise: Promise<void> | null = null;
/** 加载全库分片（长尾游戏） */
export function loadAll(): Promise<void> {
  if (allPromise) return allPromise;
  allPromise = (async () => {
    await initData();
    while (state.status === "loading") await new Promise((r) => setTimeout(r, 100));
    if (state.status !== "ready") return;
    set({ loadingAll: true });
    try {
      for (let i = state.loadedShards; i < state.meta.shards.length; i++) {
        const rows = await json<Row[]>(`shard-${i}.json`);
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

export const loadStaticDetail = (id: number) => json<Detail>(`d/${id}.json`).catch(() => null);

/** 去掉尚未结束的最后一个月，避免曲线末端假性下跌 */
export function completeHist(h: [number, number, number][] = []) {
  if (h.length < 3) return h;
  const [a, b] = h.slice(-2);
  return b[0] - a[0] > 86400 * 25 && Date.now() / 1000 - b[0] < 86400 * 31 ? h.slice(0, -1) : h;
}

// ---------- 图片 ----------
const CDN = ["https://shared.akamai.steamstatic.com/store_item_assets/steam/apps", "https://cdn.cloudflare.steamstatic.com/steam/apps"];
export const asset = (id: number, file: string) => `${CDN[0]}/${id}/${file}`;
export function imageChain(g: Pick<Game, "id" | "header">, kind: "wide" | "portrait" | "hero" = "wide") {
  const dir = g.header?.includes("/") ? g.header.split("/")[0] + "/" : "";
  const list: string[] = [];
  if (kind === "portrait") list.push(asset(g.id, "library_600x900.jpg"));
  if (kind === "hero") list.push(asset(g.id, "library_hero.jpg"));
  if (g.header) list.push(asset(g.id, g.header));
  list.push(asset(g.id, "header.jpg"), `${CDN[1]}/${g.id}/header.jpg`, asset(g.id, `${dir}capsule_231x87.jpg`), asset(g.id, "capsule_231x87.jpg"));
  return [...new Set(list)];
}
export const iconUrl = (g: Game) => (g.icon ? `https://shared.akamai.steamstatic.com/community_assets/images/apps/${g.id}/${g.icon}.jpg` : "");

// ---------- 搜索（支持拼音首字母） ----------
const BOUND = "阿八嚓哒妸发旮哈讥咔垃痳拏噢妑七呥扨它穵夕丫帀";
const LET = "abcdefghjklmnopqrstwxyz";
const collator = new Intl.Collator("zh-CN-u-co-pinyin");
function initials(s: string) {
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
