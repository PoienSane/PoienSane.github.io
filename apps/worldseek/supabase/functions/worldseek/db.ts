import { createClient } from "npm:@supabase/supabase-js@2";

const url = Deno.env.get("SUPABASE_URL") ?? "";
const legacyServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
function injectedServiceKey(): string {
  try {
    const raw = Deno.env.get("SUPABASE_SECRET_KEYS");
    if (!raw) return "";
    const keys = JSON.parse(raw) as Record<string, unknown>;
    return typeof keys.default === "string" ? keys.default : "";
  } catch { return ""; }
}
// Legacy keys are JWTs and work with the SDK's default Authorization header.
// New opaque secret keys must use apikey only; the custom fetch below removes
// the SDK's Bearer header without exposing or logging the key.
const serviceKey = legacyServiceKey || injectedServiceKey();
const opaqueServiceKey = !legacyServiceKey && serviceKey.startsWith("sb_secret_");

if (!url || !serviceKey) {
  // Keep module evaluation side-effect free so /health can explain missing
  // configuration instead of crashing the whole function.
}

export const db = url && serviceKey
  ? createClient(url, serviceKey, {
      db: { schema: "worldseek" },
      auth: { persistSession: false, autoRefreshToken: false },
      global: opaqueServiceKey ? {
        fetch: (input, init) => {
          const headers = new Headers(init?.headers);
          headers.delete("Authorization");
          return fetch(input, { ...init, headers });
        },
      } : undefined,
    })
  : null;

export function requireDb() {
  if (!db) throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be configured on the server");
  return db;
}

export type Player = { id: number; token: string; name: string; theta: number; answered: number; created_at: string };
export type Loc = {
  id: number; file: string; pool: string; lat: number; lon: number; cc: string; country: string; continent: string;
  province: string; county: string; license: string; author: string; captured: string; width: number;
  prev: [string, number, number][]; next: [string, number, number][]; difficulty: number; plays: number;
  sum_score: number; sum_time: number; status: string; reviewed_at: string | null;
};
export type RoundState = { loc: number; startedAt?: number; hints: number; steps: number; pos: number };
export type Game = {
  id: string; player_id: number; kind: string; mode_id: string; rules: Record<string, unknown>; rounds: RoundState[];
  d_km: number; engine: string; total: number; lives: number; done: boolean; day: string | null; created_at: string;
};
export type Guess = {
  game_id: string; round: number; player_id: number; location_id: number; lat: number | null; lon: number | null;
  distance: number; score: number; expected: number; time_ms: number; detail: Record<string, unknown>; created_at: string;
};

export async function rows<T>(query: PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data ?? [];
}
export async function one<T>(query: PromiseLike<{ data: T | T[] | null; error: { message: string } | null }>): Promise<T | null> {
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return Array.isArray(data) ? data[0] ?? null : data;
}
