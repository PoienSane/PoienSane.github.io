import type { Session } from "@supabase/supabase-js";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { prefsRef } from "./format";
import { supabase } from "./supabase";

export interface Watch { id: number; at: number; target?: number; seenPrice?: number }
export interface Saved { kind: "compare" | "filter"; name: string; to: string; at: number }
export interface Prefs { theme: "dark" | "light"; density: "compact" | "cozy"; units: "cn" | "en" }
interface UserData { watch: Watch[]; saved: Saved[]; prefs: Prefs; updated: number }
interface Toast { id: number; text: string; undo?: () => void }

interface Store extends UserData {
  isWatched: (id: number) => boolean;
  toggleWatch: (id: number, price?: number) => void;
  setTarget: (id: number, cents?: number) => void;
  save: (s: Omit<Saved, "at">) => void;
  unsave: (at: number) => void;
  setPrefs: (p: Partial<Prefs>) => void;
  compare: number[];
  toggleCompare: (id: number) => void;
  setCompare: (ids: number[]) => void;
  toast: (text: string, undo?: () => void) => void;
  toasts: Toast[];
  session: Session | null;
  preview: number | null;
  setPreview: (id: number | null) => void;
  clearAll: () => void;
  syncState: string;
}

const Ctx = createContext<Store>(null as unknown as Store);
export const useStore = () => useContext(Ctx);
const KEY = "playpulse:v1";

function initial(): UserData {
  const def: UserData = {
    watch: [], saved: [], updated: 0,
    prefs: { theme: matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark", density: "cozy", units: "cn" },
  };
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || "null");
    return s ? { ...def, ...s, prefs: { ...def.prefs, ...s.prefs } } : def;
  } catch {
    return def;
  }
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<UserData>(initial);
  const [compare, setCompare] = useState<number[]>([]);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [session, setSession] = useState<Session | null>(null);
  const [preview, setPreview] = useState<number | null>(null);
  const [syncState, setSync] = useState("仅保存在本机");
  const pulled = useRef<string | null>(null);

  prefsRef.units = data.prefs.units;

  const toast = useCallback((text: string, undo?: () => void) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-2), { id, text, undo }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3200);
  }, []);

  const mutate = useCallback((fn: (d: UserData) => Partial<UserData>) => setData((d) => ({ ...d, ...fn(d), updated: Date.now() })), []);

  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(data));
    document.documentElement.dataset.theme = data.prefs.theme;
  }, [data]);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: l } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => l.subscription.unsubscribe();
  }, []);

  // 登录后：拉取云端并与本机合并
  const uid = session?.user.id;
  useEffect(() => {
    if (!uid) {
      pulled.current = null;
      setSync("仅保存在本机");
      return;
    }
    supabase.from("user_data").select("data").eq("user_id", uid).maybeSingle().then(({ data: row, error }) => {
      if (error) return setSync("云端同步未启用（请先执行 SQL）");
      const cloud = row?.data as UserData | undefined;
      if (cloud) {
        setData((local) => {
          const newer = cloud.updated > local.updated ? cloud : local;
          const older = newer === cloud ? local : cloud;
          const merge = <T,>(a: T[], b: T[], k: (x: T) => number) => [...a, ...b.filter((x) => !a.some((y) => k(y) === k(x)))];
          return { ...newer, watch: merge(newer.watch, older.watch, (w) => w.id), saved: merge(newer.saved, older.saved, (s) => s.at) };
        });
        toast("已合并云端关注与偏好");
      }
      pulled.current = uid;
      setSync("已开启云端同步");
      setData((d) => ({ ...d, updated: Date.now() }));
    });
  }, [uid, toast]);

  useEffect(() => {
    if (!uid || pulled.current !== uid) return;
    const t = setTimeout(async () => {
      const { error } = await supabase.from("user_data").upsert({ user_id: uid, data, updated_at: new Date().toISOString() });
      setSync(error ? "同步失败" : "已同步到云端");
    }, 800);
    return () => clearTimeout(t);
  }, [data, uid]);

  const toggleCompare = useCallback((id: number) => {
    setCompare((c) => {
      if (c.includes(id)) return c.filter((x) => x !== id);
      if (c.length >= 4) {
        toast("最多对比 4 款游戏");
        return c;
      }
      return [...c, id];
    });
  }, [toast]);

  const value = useMemo<Store>(() => ({
    ...data, compare, toasts, session, preview, setPreview, toast, toggleCompare, setCompare, syncState,
    isWatched: (id) => data.watch.some((w) => w.id === id),
    toggleWatch: (id, price) => {
      const has = data.watch.find((w) => w.id === id);
      mutate((d) => ({ watch: has ? d.watch.filter((w) => w.id !== id) : [...d.watch, { id, at: Date.now(), seenPrice: price }] }));
      toast(has ? "已取消关注" : "已关注", () => mutate((d) => ({ watch: has ? [...d.watch, has] : d.watch.filter((w) => w.id !== id) })));
    },
    setTarget: (id, cents) => mutate((d) => ({ watch: d.watch.map((w) => (w.id === id ? { ...w, target: cents } : w)) })),
    save: (s) => {
      mutate((d) => ({ saved: [{ ...s, at: Date.now() }, ...d.saved].slice(0, 30) }));
      toast("方案已保存，可在「我的」查看");
    },
    unsave: (at) => mutate((d) => ({ saved: d.saved.filter((x) => x.at !== at) })),
    setPrefs: (p) => mutate((d) => ({ prefs: { ...d.prefs, ...p } })),
    clearAll: () => mutate(() => ({ watch: [], saved: [] })),
  }), [data, compare, toasts, session, preview, toast, toggleCompare, syncState, mutate]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
