import { createClient, type Session } from "@supabase/supabase-js";
import { useEffect, useState, useSyncExternalStore } from "react";
import { toast, watchlist, type Watch } from "./app";

// publishable key 可公开；写权限由 RLS 限制
const URL_ = "https://uvtjqjupolxopneaeftd.supabase.co";
const KEY = "sb_publishable_mLD2VlvRwavz_ti5yEXCyA_pIcN5ZyP";
export const sb = createClient(URL_, KEY, { auth: { flowType: "pkce" } });

// ---------- 数据库是否已初始化 ----------
export interface DbStatus {
  state: "checking" | "ready" | "missing" | "offline";
  db_mb?: number; tracked?: number; first_sample?: string;
  jobs?: { job: string; ran_at: string; ok: boolean; rows: number }[];
}
let db: DbStatus = { state: "checking" };
const ls = new Set<() => void>();
let asked = false;
export async function checkDb() {
  asked = true;
  const { data, error } = await sb.rpc("pp_status");
  if (!error) db = { state: "ready", ...(data as object) };
  else db = { state: error.code === "PGRST202" || error.code === "42883" ? "missing" : "offline" };
  ls.forEach((l) => l());
}
export function useDb() {
  if (!asked) void checkDb();
  return useSyncExternalStore((l) => (ls.add(l), () => ls.delete(l)), () => db);
}

/** 通用异步数据 hook，带内存缓存 */
const memo = new Map<string, unknown>();
export function useAsync<T>(key: string | null, fn: () => Promise<T>) {
  const [s, set] = useState<{ key: string | null; data?: T; loading: boolean }>({ key, data: key ? (memo.get(key) as T) : undefined, loading: true });
  useEffect(() => {
    let live = true;
    if (!key) { set({ key, loading: false }); return; }
    if (memo.has(key)) { set({ key, data: memo.get(key) as T, loading: false }); return; }
    set({ key, loading: true });
    fn()
      .then((d) => { if (d != null) memo.set(key, d); if (live) set({ key, data: d, loading: false }); })
      .catch(() => live && set({ key, loading: false }));
    return () => { live = false; };
  }, [key]);
  return s.key === key ? s : { key, data: undefined, loading: true };
}

export async function live<T>(appid: number, kind: string): Promise<T | null> {
  const { data, error } = await sb.rpc("pp_live", { p_appid: appid, p_kind: kind });
  return error ? null : (data as T);
}

export async function appHistory(appid: number) {
  const since = new Date(Date.now() - 30 * 86400000).toISOString();
  const [raw, daily, price, review, hours] = await Promise.all([
    sb.from("pp_player_counts").select("ts,players").eq("appid", appid).gte("ts", since).order("ts", { ascending: false }).limit(1000),
    sb.from("pp_player_daily").select("day,avg_players,peak").eq("appid", appid).order("day", { ascending: false }).limit(1000),
    sb.from("pp_price_history").select("ts,price,original,discount").eq("appid", appid).order("ts").limit(500),
    sb.from("pp_review_daily").select("day,total,pct,cn_pct").eq("appid", appid).order("day").limit(400),
    sb.rpc("pp_weekhour", { p_appid: appid }),
  ]);
  const t = (s: string) => Math.floor(new Date(s).getTime() / 1000);
  return {
    players: (raw.data ?? []).map((r) => [t(r.ts), r.players] as [number, number]).reverse(),
    daily: (daily.data ?? []).map((r) => [t(r.day), r.avg_players, r.peak] as [number, number, number]).reverse(),
    price: (price.data ?? []).map((r) => [t(r.ts), r.price, r.discount] as [number, number, number]),
    review: (review.data ?? []).map((r) => [t(r.day), r.pct, r.total, r.cn_pct] as [number, number, number, number]),
    weekhour: (hours.data ?? []) as { dow: number; hour: number; players: number }[],
  };
}

export async function siteHistory() {
  const { data } = await sb.from("pp_site_stats").select("ts,online,ingame").order("ts", { ascending: false }).limit(1000);
  return (data ?? []).map((r) => [Math.floor(new Date(r.ts).getTime() / 1000), r.online] as [number, number]).reverse();
}

// ---------- 登录与云同步 ----------
let session: Session | null = null;
const als = new Set<() => void>();
export const useSession = () => useSyncExternalStore((l) => (als.add(l), () => als.delete(l)), () => session);

let syncing = false;
let synced: number[] = [];
async function pull() {
  const { data, error } = await sb.from("pp_watchlist").select("appid,target_price,created_at");
  if (error) return toast("云端同步失败：请先执行 01_schema.sql");
  const map = new Map<number, Watch>(watchlist.get().map((w) => [w.id, w]));
  for (const r of data) map.set(r.appid, { id: r.appid, target: r.target_price ?? undefined, at: Date.parse(r.created_at), price: map.get(r.appid)?.price ?? -1 });
  synced = data.map((r) => r.appid);
  syncing = true;
  watchlist.set([...map.values()]);
}
async function push() {
  if (!session || !syncing) return;
  const list = watchlist.get();
  const ids = new Set(list.map((w) => w.id));
  const gone = synced.filter((id) => !ids.has(id));
  synced = [...ids];
  if (gone.length) await sb.from("pp_watchlist").delete().in("appid", gone);
  if (list.length) await sb.from("pp_watchlist").upsert(list.map((w) => ({ user_id: session!.user.id, appid: w.id, target_price: w.target ?? null })), { onConflict: "user_id,appid" });
}
watchlist.subscribe(() => void push());
sb.auth.onAuthStateChange((_e, s) => {
  const fresh = !session && s;
  session = s;
  if (!s) syncing = false;
  als.forEach((l) => l());
  if (fresh) setTimeout(() => void pull(), 0); // 避免在回调内直接调用 supabase
});
const redirectTo = () => location.origin + location.pathname;
export const signInGitHub = () => sb.auth.signInWithOAuth({ provider: "github", options: { redirectTo: redirectTo() } });
export const signInEmail = (email: string) => sb.auth.signInWithOtp({ email, options: { emailRedirectTo: redirectTo() } });
export const signOut = () => sb.auth.signOut();
