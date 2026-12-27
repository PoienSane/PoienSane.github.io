import { createClient, type Session, type SupabaseClient } from "@supabase/supabase-js";
import { useEffect, useState, useSyncExternalStore } from "react";
import { compare, saved, sets, watchlist, type SavedView, type Watch } from "./user";
import { settings, store, toast } from "./util";

// publishable key 可以公开；写权限由 RLS 控制。环境变量可覆盖。
const env = (import.meta as unknown as { env?: Record<string, string> }).env ?? {};
export const SUPABASE_URL = env.VITE_SUPABASE_URL || "https://uvtjqjupolxopneaeftd.supabase.co";
const KEY = env.VITE_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_mLD2VlvRwavz_ti5yEXCyA_pIcN5ZyP";

// 所有请求统一 10 秒超时：网络挂起时不要让页面骨架屏无限转圈
async function fetchWithTimeout(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10000);
  const onAbort = () => ctrl.abort();
  const upstream = init?.signal as AbortSignal | undefined;
  upstream?.addEventListener?.("abort", onAbort, { once: true });
  try {
    return await fetch(input, { ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
    upstream?.removeEventListener?.("abort", onAbort);
  }
}

/** 单个查询失败（网络/超时）时返回空数据，不影响同一批里的其它查询 */
async function quiet<T>(p: PromiseLike<T>): Promise<T> {
  try {
    return await p;
  } catch {
    return { data: null } as unknown as T;
  }
}

let client: SupabaseClient | null = null;
export function sb(): SupabaseClient {
  if (!client) {
    client = createClient(SUPABASE_URL, KEY, { auth: { flowType: "pkce" }, global: { fetch: fetchWithTimeout as typeof fetch } });
    client.auth.onAuthStateChange((_e, s) => {
      const fresh = !session && s;
      session = s;
      if (!s) syncReady = false;
      als.forEach((l) => l());
      if (fresh) setTimeout(() => void pull(), 0); // 避免在回调内直接调用 supabase
    });
    client.auth.getSession().then(({ data }) => {
      if (data.session && !session) {
        session = data.session;
        als.forEach((l) => l());
        setTimeout(() => void pull(), 0);
      }
    });
  }
  return client;
}

// ---------- 通用异步数据 hook，带内存缓存 ----------
const memo = new Map<string, unknown>();
export function useAsync<T>(key: string | null, fn: () => Promise<T>) {
  const [s, set] = useState<{ key: string | null; data?: T; loading: boolean; error?: string }>(() => ({
    key, data: key ? (memo.get(key) as T) : undefined, loading: !!key,
  }));
  useEffect(() => {
    let live = true;
    if (!key) {
      set({ key, loading: false });
      return;
    }
    if (memo.has(key)) {
      set({ key, data: memo.get(key) as T, loading: false });
      return;
    }
    set({ key, loading: true });
    fn()
      .then((d) => {
        if (d != null) {
          // 缓存设上限：一路点进几十款游戏后，详情/截图/历史会一直堆在内存里
          if (memo.size >= 400 && !memo.has(key)) {
            const old = memo.keys().next().value;
            if (old !== undefined) memo.delete(old);
          }
          memo.set(key, d);
        }
        if (live) set({ key, data: d, loading: false });
      })
      .catch((e: unknown) => live && set({ key, loading: false, error: e instanceof Error ? e.message : String(e) }));
    return () => {
      live = false;
    };
  }, [key]);
  return s.key === key ? s : { key, data: undefined, loading: true };
}
export const clearCache = (prefix?: string) => {
  if (!prefix) memo.clear();
  else [...memo.keys()].filter((k) => k.startsWith(prefix)).forEach((k) => memo.delete(k));
};

// ---------- 数据库状态 ----------
export interface DbStatus {
  state: "ready" | "missing" | "offline";
  db_mb?: number;
  tracked?: number;
  first_sample?: string;
  jobs?: { job: string; ran_at: string; ok: boolean; rows: number }[];
}
export async function dbStatus(): Promise<DbStatus> {
  try {
    const { data, error } = await sb().rpc("pp_status");
    if (!error) return { state: "ready", ...(data as object) };
    return { state: error.code === "PGRST202" || error.code === "42883" ? "missing" : "offline" };
  } catch {
    return { state: "offline" };
  }
}
export async function recentRuns() {
  try {
    const { data } = await sb().from("pp_runs").select("job,ran_at,ok,rows,error").order("ran_at", { ascending: false }).limit(120);
    return (data ?? []) as { job: string; ran_at: string; ok: boolean; rows: number; error: string | null }[];
  } catch {
    return [];
  }
}

/** 目录里还没有的游戏：直接找 Steam 商店接口要一份基础资料（浏览器直连，允许 CORS） */
export interface SteamApp {
  id: number;
  name: string;
  header: string;
  desc: string;
  long: string;
  dev: string[];
  pub: string[];
  genres: string[];
  release: string;
  comingSoon: boolean;
  free: boolean;
  price?: { cents: number; text: string; original: string; discount: number };
  shots: string[];
}

export async function steamApp(appid: number): Promise<SteamApp | null> {
  if (!Number.isFinite(appid) || appid <= 0) return null;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 6000);
    const r = await fetch(`https://store.steampowered.com/api/appdetails?appids=${appid}&l=schinese&cc=cn`, { signal: ctrl.signal });
    clearTimeout(timer);
    if (!r.ok) return null;
    const all = (await r.json()) as Record<string, { success?: boolean; data?: Record<string, unknown> }>;
    const d = all?.[String(appid)]?.data;
    if (!d) return null;
    const po = d.price_overview as { final?: number; final_formatted?: string; initial_formatted?: string; discount_percent?: number } | undefined;
    const rel = d.release_date as { date?: string; coming_soon?: boolean } | undefined;
    const names = (xs: unknown) => Array.isArray(xs) ? (xs as { description?: string; name?: string }[]).map((x) => x.description ?? x.name ?? "").filter(Boolean) : [];
    return {
      id: appid,
      name: String(d.name ?? `AppID ${appid}`),
      header: String(d.header_image ?? ""),
      desc: String(d.short_description ?? ""),
      long: String(d.about_the_game ?? d.detailed_description ?? ""),
      dev: names(d.developers),
      pub: names(d.publishers),
      genres: names(d.genres),
      release: rel?.date ?? "",
      comingSoon: !!rel?.coming_soon,
      free: !!d.is_free,
      price: po?.final != null ? { cents: po.final, text: po.final_formatted ?? "", original: po.initial_formatted ?? "", discount: po.discount_percent ?? 0 } : undefined,
      shots: Array.isArray(d.screenshots) ? (d.screenshots as { path_full?: string; path_thumbnail?: string }[]).map((x) => x.path_full ?? x.path_thumbnail ?? "").filter(Boolean).slice(0, 8) : [],
    };
  } catch {
    // appdetails 不通（CORS / 地区限制）时退回云端 pp_live，至少能给出简介与截图
    const info = await live<{ desc: string; dev: string[]; pub: string[]; shots: string[]; hero: string }>(appid, "item");
    if (!info || (!info.desc && !info.hero)) return null;
    return {
      id: appid, name: `AppID ${appid}`, header: info.hero ?? "", desc: info.desc ?? "", long: "",
      dev: info.dev ?? [], pub: info.pub ?? [], genres: [], release: "", comingSoon: false, free: false,
      shots: info.shots ?? [],
    };
  }
}

export async function live<T>(appid: number, kind: string): Promise<T | null> {
  try {
    const { data, error } = await sb().rpc("pp_live", { p_appid: appid, p_kind: kind });
    return error ? null : (data as T);
  } catch {
    return null;
  }
}

const sec = (s: string) => Math.floor(new Date(s).getTime() / 1000);

export async function appHistory(appid: number) {
  const since = new Date(Date.now() - 30 * 86400000).toISOString();
  const [raw, daily, price, review, hours] = await Promise.all([
    quiet(sb().from("pp_player_counts").select("ts,players").eq("appid", appid).gte("ts", since).order("ts", { ascending: false }).limit(1000)),
    quiet(sb().from("pp_player_daily").select("day,avg_players,peak").eq("appid", appid).order("day", { ascending: false }).limit(1000)),
    quiet(sb().from("pp_price_history").select("ts,price,original,discount").eq("appid", appid).order("ts").limit(500)),
    quiet(sb().from("pp_review_daily").select("day,total,pct,cn_pct").eq("appid", appid).order("day").limit(400)),
    quiet(sb().rpc("pp_weekhour", { p_appid: appid })),
  ]);
  return {
    players: despike((raw.data ?? []).map((r) => [sec(r.ts), r.players] as [number, number]).reverse()),
    daily: (daily.data ?? []).map((r) => [sec(r.day), r.avg_players, r.peak] as [number, number, number]).reverse(),
    price: (price.data ?? []).map((r) => [sec(r.ts), r.price, r.discount] as [number, number, number]),
    review: (review.data ?? []).map((r) => [sec(r.day), r.pct, r.total, r.cn_pct] as [number, number, number, number]).reverse(),
    weekhour: (hours.data ?? []) as { dow: number; hour: number; players: number }[],
  };
}

export async function siteHistory() {
  const [recent, long] = await Promise.all([
    quiet(sb().from("pp_site_stats").select("ts,online,ingame").order("ts", { ascending: false }).limit(1000)),
    // pp_site_daily 由 03 号 SQL 创建；未执行时返回错误，忽略即可
    quiet(sb().from("pp_site_daily").select("day,online_peak").order("day").limit(1000)),
  ]);
  const rows = (recent.data ?? []).map((r) => [sec(r.ts), r.online, r.ingame] as [number, number, number]).reverse();
  return {
    online: rows.map((r) => [r[0], r[1]] as [number, number]),
    ingame: rows.map((r) => [r[0], r[2]] as [number, number]),
    daily: ((long.data ?? []) as { day: string; online_peak: number }[]).map((r) => [sec(r.day), r.online_peak] as [number, number]),
  };
}

// ---------- 云端增量：在线异动 / 价格变化 / 评测增长 ----------
export interface Mover {
  id: number;
  now: number;
  base: number;
  peak: number;
  delta: number;
  ratio: number;
  series: [number, number][];
}
export async function movers(hours: number): Promise<{ list: Mover[]; from: number; to: number; samples: number }> {
  const since = new Date(Date.now() - hours * 3600000).toISOString();
  const rows: { appid: number; ts: string; players: number }[] = [];
  for (let page = 0; page < 20; page++) {
    const { data, error } = await sb()
      .from("pp_player_counts")
      .select("appid,ts,players")
      .gte("ts", since)
      .order("ts", { ascending: false })
      .order("appid")
      .range(page * 1000, page * 1000 + 999);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if (data.length < 1000) break;
  }
  const map = new Map<number, [number, number][]>();
  let from = Infinity;
  let to = 0;
  for (let i = rows.length - 1; i >= 0; i--) {
    const r = rows[i];
    const t = sec(r.ts);
    from = Math.min(from, t);
    to = Math.max(to, t);
    let a = map.get(r.appid);
    if (!a) map.set(r.appid, (a = []));
    a.push([t, r.players]);
  }
  const list: Mover[] = [];
  for (const [id, series] of map) {
    if (series.length < 2) continue;
    const base = series[0][1];
    const now = series[series.length - 1][1];
    list.push({ id, now, base, peak: Math.max(...series.map((p) => p[1])), delta: now - base, ratio: base > 0 ? (now - base) / base : 0, series });
  }
  return { list, from: from === Infinity ? 0 : from, to, samples: rows.length };
}

export async function priceMoves() {
  const { data, error } = await sb().from("pp_price_history").select("appid,ts,price,original,discount").order("ts", { ascending: false }).limit(1000);
  if (error) throw new Error(error.message);
  const rows = data ?? [];
  const by = new Map<number, typeof rows>();
  rows.forEach((r) => by.set(r.appid, [...(by.get(r.appid) ?? []), r]));
  return [...by.entries()]
    .filter(([, l]) => l.length > 1)
    .map(([id, l]) => ({ id, ts: sec(l[0].ts), now: l[0].price as number, prev: l[1].price as number, discount: l[0].discount as number }));
}

export async function reviewMoves() {
  const since = new Date(Date.now() - 14 * 86400000).toISOString().slice(0, 10);
  const { data, error } = await sb().from("pp_review_daily").select("appid,day,total,pct").gte("day", since).order("day").limit(1000);
  if (error) throw new Error(error.message);
  const rows = data ?? [];
  const by = new Map<number, typeof rows>();
  rows.forEach((r) => by.set(r.appid, [...(by.get(r.appid) ?? []), r]));
  return [...by.entries()]
    .filter(([, l]) => l.length > 1)
    .map(([id, l]) => ({ id, days: l.length, added: l[l.length - 1].total - l[0].total, pct: l[l.length - 1].pct as number, dp: l[l.length - 1].pct - l[0].pct }))
    .sort((a, b) => b.added - a.added);
}

// ---------- 意见反馈（需要 03 号 SQL） ----------
export async function sendFeedback(kind: string, message: string, page: string) {
  try {
    const { error } = await sb().from("pp_feedback").insert({ kind, message, page });
    return error?.message ?? null;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

// ---------- 登录与云同步 ----------
let session: Session | null = null;
let syncReady = false;
const als = new Set<() => void>();
const subAuth = (l: () => void) => {
  sb();
  als.add(l);
  return () => void als.delete(l);
};
export const useSession = () => useSyncExternalStore(subAuth, () => session, () => null);
export const syncState = store<{ at: number; error: string; busy: boolean }>(null, { at: 0, error: "", busy: false });
export const currentSession = () => session;

let timer: ReturnType<typeof setTimeout> | undefined;
let synced: number[] = [];

async function pull(): Promise<boolean> {
  if (!session) return false;
  syncState.set((s) => ({ ...s, busy: true }));
  const [w, p] = await Promise.all([
    sb().from("pp_watchlist").select("appid,target_price,created_at"),
    sb().from("pp_prefs").select("data").maybeSingle(),
  ]);
  if (w.error) {
    syncState.set({ at: 0, error: w.error.message, busy: false });
    toast("云端同步失败，请检查数据库脚本是否已执行", undefined, "bad");
    return false;
  }
  const prefs = ((p.data?.data ?? {}) as {
    notes?: Record<string, Pick<Watch, "status" | "note">>;
    saved?: SavedView[];
    sets?: { name: string; ids: number[] }[];
    compare?: number[];
  }) ?? {};
  const map = new Map<number, Watch>(watchlist.get().map((x) => [x.id, x]));
  for (const r of w.data ?? []) {
    const local = map.get(r.appid);
    map.set(r.appid, {
      ...local,
      id: r.appid,
      target: r.target_price ?? local?.target,
      at: local?.at ?? Date.parse(r.created_at),
      price: local?.price ?? -1,
      status: local?.status ?? prefs.notes?.[r.appid]?.status,
      note: local?.note ?? prefs.notes?.[r.appid]?.note,
    });
  }
  synced = (w.data ?? []).map((r) => r.appid);
  const uniq = <T,>(list: T[], key: (x: T) => string) => [...new Map(list.map((x) => [key(x), x])).values()];
  saved.set(uniq([...(prefs.saved ?? []), ...saved.get()], (x) => x.name));
  sets.set(uniq([...(prefs.sets ?? []), ...sets.get()], (x) => x.name));
  if (!compare.get().length && prefs.compare) compare.set(prefs.compare);
  watchlist.set([...map.values()]);
  syncReady = true;
  syncState.set({ at: Math.floor(Date.now() / 1000), error: "", busy: false });
  await push();
  return true;
}

async function push() {
  if (!session || !syncReady) return;
  const list = watchlist.get();
  const ids = new Set(list.map((w) => w.id));
  const gone = synced.filter((id) => !ids.has(id));
  const prevSynced = synced;
  synced = [...ids];
  const uid = session.user.id;
  const errors: string[] = [];
  try {
    if (gone.length) {
      const { error } = await sb().from("pp_watchlist").delete().eq("user_id", uid).in("appid", gone);
      if (error) errors.push(error.message);
    }
    if (list.length) {
      const { error } = await sb()
        .from("pp_watchlist")
        .upsert(list.map((w) => ({ user_id: uid, appid: w.id, target_price: w.target ?? null })), { onConflict: "user_id,appid" });
      if (error) errors.push(error.message);
    }
    const notes = Object.fromEntries(list.filter((w) => w.status || w.note).map((w) => [w.id, { status: w.status, note: w.note }]));
    const { error } = await sb()
      .from("pp_prefs")
      .upsert({ user_id: uid, data: { notes, saved: saved.get(), sets: sets.get(), compare: compare.get(), theme: settings.get().theme }, updated_at: new Date().toISOString() });
    if (error) errors.push(error.message);
  } catch (e) {
    errors.push(e instanceof Error ? e.message : String(e));
  }
  if (errors.length) synced = prevSynced; // 失败时恢复，下次变更会重新比对补推
  syncState.set({ at: Math.floor(Date.now() / 1000), error: errors[0] ?? "", busy: false });
}

const schedule = () => {
  if (!session) return;
  syncState.set((s) => ({ ...s, busy: true }));
  clearTimeout(timer);
  timer = setTimeout(() => void push(), 900);
};
watchlist.subscribe(schedule);
saved.subscribe(schedule);
sets.subscribe(schedule);
compare.subscribe(schedule);

export async function wipeCloud() {
  if (!session) return;
  syncReady = false;
  await Promise.all([sb().from("pp_watchlist").delete().eq("user_id", session.user.id), sb().from("pp_prefs").delete().eq("user_id", session.user.id)]);
  synced = [];
  syncState.set({ at: 0, error: "", busy: false });
}
export const forceSync = async () => {
  if (!session) return toast("先登录才能同步", undefined, "warn");
  const ok = await pull();
  if (ok) toast("已与云端同步");
};

const redirectTo = () => location.origin + location.pathname;
export const signInGitHub = () => sb().auth.signInWithOAuth({ provider: "github", options: { redirectTo: redirectTo() } });
export const signInEmail = (email: string) => sb().auth.signInWithOtp({ email, options: { emailRedirectTo: redirectTo() } });
export const signOut = () => sb().auth.signOut();
export async function githubEnabled() {
  try {
    const r = await fetchWithTimeout(`${SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: KEY } });
    return !!((await r.json()) as { external?: { github?: boolean } })?.external?.github;
  } catch {
    return false;
  }
}

// ---------- 05 号 SQL：榜单聚合与新游雷达（未执行 SQL 时自动回退到旧查询） ----------
export interface BoardRow { id: number; now: number; peak: number; series: [number, number][] }
/**
 * 去掉孤立的异常采样：某个点相对前后两侧同时偏离超过三成，多半是采集瞬间 Steam 返回了残缺值。
 * 末尾点只有一侧邻居，用更严的阈值；小体量（<2000）本来就波动大，不处理。
 */
export function despike(series: [number, number][]) {
  if (series.length < 3) return series;
  const out: [number, number][] = [series[0]];
  for (let i = 1; i < series.length; i++) {
    const prev = out[out.length - 1][1];
    const v = series[i][1];
    const next = series[i + 1]?.[1];
    const big = prev > 2000;
    const lone = next != null && ((v < prev * 0.7 && v < next * 0.7) || (v > prev * 1.5 && v > next * 1.5));
    const tail = next == null && v < prev * 0.6;
    if (!(big && (lone || tail))) out.push(series[i]);
  }
  return out;
}

export async function board(hours: number, limit = 150): Promise<{ rows: BoardRow[]; at: number; source: "rpc" | "raw" }> {
  const { data, error } = await sb().rpc("pp_board", { p_hours: hours, p_limit: limit });
  if (!error && data?.rows?.length) {
    const rows = (data.rows as [number, number, number, [number, number][]][]).map(([id, now, peak, series]) => ({ id, now, peak, series: despike(series) }));
    return { rows, at: data.at as number, source: "rpc" };
  }
  const m = await movers(Math.min(hours, 72));
  return { rows: m.list.map((x) => ({ id: x.id, now: x.now, peak: x.peak, series: despike(x.series) })).sort((a, b) => b.now - a.now), at: m.to, source: "raw" };
}

// ---------- 06 号 SQL：全库持续爬取（未执行时返回 null，页面自行降级） ----------
export interface EventRow { id: number; ts: string; kind: "new" | "drop" | "released"; appid: number; name: string; header: string; old_value: number | null; new_value: number | null }
export async function events(): Promise<EventRow[] | null> {
  try {
    const { data, error } = await sb().from("pp_events").select("*").order("ts", { ascending: false }).limit(150);
    return error ? null : (data as EventRow[]);
  } catch {
    return null;
  }
}
/** 静态快照之后新增或调价的游戏，行格式与 core.json 一致 */
export async function delta(since: number): Promise<(string | number | number[])[][]> {
  try {
    const { data, error } = await sb().rpc("pp_delta", { p_since: since, p_limit: 8000 });
    return error || !Array.isArray(data) ? [] : data;
  } catch {
    return [];
  }
}

export async function newGames() {
  const { data, error } = await sb().from("pp_new_games").select("*").order("release", { ascending: false }).limit(1000);
  if (error) return null;
  return data as import("./data").NewRow[];
}
