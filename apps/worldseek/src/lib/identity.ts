import { getToken, setToken } from "./token";
import { rawApiFetch } from "./api-core";
export { getToken, setToken } from "./token";

let pendingIdentity: Promise<string> | null = null;

export function ensureIdentity(): Promise<string> {
  // A persisted token is already an identity. Avoid a POST on every page load:
  // besides being wasteful, that can create a second anonymous player when the
  // previous token expired or was restored on another device.
  const existing = getToken();
  if (existing) return Promise.resolve(existing);

  // React StrictMode and several pages can request identity in the same render.
  // Reuse the in-flight request to avoid creating duplicate anonymous players.
  if (pendingIdentity) return pendingIdentity;
  pendingIdentity = (async () => {
    const response = await rawApiFetch("/api/me", { method: "POST", body: JSON.stringify({}) });
    const data = await response.json() as { token?: string; error?: string };
    if (!response.ok || !data.token) {
      // A network/server failure must not erase a usable recovery token or
      // turn a transient outage into a brand-new anonymous identity.
      throw new Error(data.error ?? "无法创建匿名身份");
    }
    setToken(data.token);
    return data.token;
  })().finally(() => { pendingIdentity = null; });
  return pendingIdentity;
}
