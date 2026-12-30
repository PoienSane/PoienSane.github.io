import { functionUrl, supabaseAnonKey, supabaseConfigured } from "./config";
import { getToken } from "./token";
import { localFetch } from "./local-api";
import { supabaseHeaders } from "./api-headers";

const ROUTES: Record<string, string> = {
  "/api/me": "me", "/api/pano": "pano", "/api/report": "report", "/api/sim": "sim",
  "/api/admin": "admin", "/api/atlas": "atlas", "/api/game": "game", "/api/health": "health", "/api/bank": "bank", "/api/leaderboard": "leaderboard",
};

/** Map the original Next route names to Supabase Edge Functions. */
export function apiUrl(path: string, extra: Record<string, string | number | undefined> = {}): string {
  const url = new URL(path, "https://worldseek.local");
  const clean = url.pathname.replace(/\/$/, "");
  if (!supabaseConfigured) {
    for (const [key, value] of Object.entries(extra)) if (value !== undefined && value !== "") url.searchParams.set(key, String(value));
    return `${url.pathname}${url.search}`;
  }
  if (!ROUTES[clean] && !clean.startsWith("/api/game/")) throw new Error(`Unknown API route: ${path}`);
  const params: Record<string, string | number | undefined> = { ...extra, route: clean };
  for (const [key, value] of url.searchParams) params[key] = value;
  if (clean.startsWith("/api/game/")) params.id = clean.slice("/api/game/".length);
  // A single dispatcher keeps routing, HMAC verification and authoritative
  // scoring in one deployable Supabase Edge Function.
  return functionUrl("worldseek", params);
}

/** Low-level transport. Identity creation uses this directly to avoid a cycle. */
export async function rawApiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  // Offline preview is explicitly a demo adapter. It never replaces the
  // authoritative server path in a configured deployment.
  if (!supabaseConfigured) return localFetch(path, init);
  const headers = supabaseHeaders(init, supabaseAnonKey);
  const token = getToken();
  if (token && !headers.has("x-ws-token")) headers.set("x-ws-token", token);
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  return fetch(apiUrl(path), { ...init, headers });
}
