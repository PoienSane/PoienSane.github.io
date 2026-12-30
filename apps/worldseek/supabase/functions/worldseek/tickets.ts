export type Ticket = { g: string; u: number; r: number; o: number; exp: number; sig?: string };
const encoder = new TextEncoder();
const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
const unb64 = (text: string) => Uint8Array.from(atob(text.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0));
const secret = () => Deno.env.get("DAILY_SECRET") || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
async function key() {
  const value = secret();
  if (!value) return null;
  return crypto.subtle.importKey("raw", encoder.encode(value), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}
export async function issueTicket(gameId: string, playerId: number, round: number, pos: number): Promise<string> {
  const k = await key(); if (!k) return "";
  const payload: Ticket = { g: gameId, u: playerId, r: round, o: pos, exp: Date.now() + 12 * 3600_000 };
  const body = b64(encoder.encode(JSON.stringify(payload)));
  const sig = b64(new Uint8Array(await crypto.subtle.sign("HMAC", k, encoder.encode(body))));
  return `${body}.${sig}`;
}
export type AdminTicket = { a: "admin"; l: number; exp: number };
async function adminKey() {
  const value = Deno.env.get("ADMIN_KEY") || Deno.env.get("DAILY_SECRET") || "";
  if (!value) return null;
  return crypto.subtle.importKey("raw", encoder.encode(value), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}
export async function issueAdminTicket(locationId: number): Promise<string> {
  const k = await adminKey(); if (!k || !locationId) return "";
  const payload: AdminTicket = { a: "admin", l: locationId, exp: Date.now() + 8 * 3600_000 };
  const body = b64(encoder.encode(JSON.stringify(payload)));
  const sig = b64(new Uint8Array(await crypto.subtle.sign("HMAC", k, encoder.encode(body))));
  return `${body}.${sig}`;
}
export async function verifyAdminTicket(token: string | null): Promise<AdminTicket | null> {
  if (!token) return null;
  const [body, sig] = token.split("."), k = await adminKey(); if (!k || !body || !sig) return null;
  try {
    if (!await crypto.subtle.verify("HMAC", k, unb64(sig), encoder.encode(body))) return null;
    const p = JSON.parse(new TextDecoder().decode(unb64(body))) as AdminTicket;
    return p.a === "admin" && Number.isFinite(p.l) && p.exp >= Date.now() ? p : null;
  } catch { return null; }
}

export async function verifyTicket(token: string | null): Promise<Ticket | null> {
  if (!token) return null;
  const [body, sig] = token.split(".");
  const k = await key(); if (!k || !body || !sig) return null;
  try {
    const valid = await crypto.subtle.verify("HMAC", k, unb64(sig), encoder.encode(body));
    if (!valid) return null;
    const payload = JSON.parse(new TextDecoder().decode(unb64(body))) as Ticket;
    if (!payload.g || !Number.isFinite(payload.u) || !Number.isFinite(payload.r) || !Number.isFinite(payload.o) || payload.exp < Date.now()) return null;
    return payload;
  } catch { return null; }
}
