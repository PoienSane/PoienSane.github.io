import { supabaseConfigured } from "./config";
import { apiUrl, rawApiFetch } from "./api-core";
import { getToken } from "./token";
import { ensureIdentity } from "./identity";
export { apiUrl } from "./api-core";
export { supabaseHeaders } from "./api-headers";

export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const method = (init.method ?? "GET").toUpperCase();
  const pathname = path.split("?")[0].replace(/\/$/, "");
  const needsIdentity = pathname === "/api/me" || pathname === "/api/atlas" || pathname === "/api/report" || pathname === "/api/leaderboard" || pathname === "/api/game" || pathname.startsWith("/api/game/");
  // Pages often mount at the same time as App's identity initializer. Wait for
  // that single coalesced request before reading a player's private export.
  // Identity creation uses rawApiFetch directly, so this cannot recurse.
  if (needsIdentity && method !== "DELETE" && !(pathname === "/api/me" && method === "POST") && !getToken()) {
    try { await ensureIdentity(); } catch { /* let the request return its normal auth error */ }
  }
  return rawApiFetch(path, init);
}

export function panoUrl(path: string, params: Record<string, string | number | undefined>): string {
  if (!supabaseConfigured) {
    const q = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) if (value !== undefined) q.set(key, String(value));
    return `${import.meta.env?.BASE_URL ?? "/"}demo-pano.jpg?${q.toString()}`;
  }
  return apiUrl(path, { ...params, token: getToken() ?? undefined });
}
