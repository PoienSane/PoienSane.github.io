import { db, requireDb, rows, one, type Game, type Guess, type Loc, type Player } from "./db.ts";
import { currentPlayer, deletePlayer, GameError, gameState, hint, history, loadGame, move, panoNode, panoUrl, requirePlayer, restorePlayer, rivals, srOf, startGame, submitGuess, today } from "./game.ts";
import { distanceM, ENGINE_VERSION, envSimilarity, hierarchyCredit } from "./shared/engine.ts";
import { confusable, envOf } from "./shared/knowledge.ts";
import { hierarchyInputs, locate, featuresForPlace, ADMIN } from "./geo.ts";
import { issueAdminTicket, verifyAdminTicket, verifyTicket } from "./tickets.ts";
import { masteryStars } from "./shared/stats.ts";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-ws-token, x-admin-key", "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS" };
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { ...cors, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
const bodyOf = async (req: Request) => {
  try { const value: unknown = await req.json(); return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {}; } catch { return {}; }
};
const adminGuard = (req: Request) => {
  const expected = Deno.env.get("ADMIN_KEY"); if (!expected) throw new GameError("尚未配置 ADMIN_KEY，审核台已关闭", 503);
  if (req.headers.get("x-admin-key") !== expected) throw new GameError("密钥错误", 403);
};
const playerBase = (p: Player) => ({ name: p.name, sr: srOf(p.theta), answered: p.answered });
const must = (result: { error: { message: string } | null }) => { if (result.error) throw new GameError(result.error.message, 500); };

// The offline adapter and the HTTP API share the same public DTO shape. Database
// rows use snake_case internally; exports use the camelCase fields consumed by
// Home, Campaign and Lab rather than leaking two incompatible formats.
const gameDto = (g: Game) => ({ id: g.id, playerId: g.player_id, kind: g.kind, modeId: g.mode_id, rules: g.rules, rounds: g.rounds, dKm: g.d_km, engine: g.engine, total: g.total, lives: g.lives, done: g.done, day: g.day, createdAt: g.created_at });
const guessDto = (g: Guess) => ({ gameId: g.game_id, round: g.round, playerId: g.player_id, locationId: g.location_id, lat: g.lat, lon: g.lon, distance: g.distance, score: g.score, expected: g.expected, timeMs: g.time_ms, detail: g.detail, createdAt: g.created_at });
const memoryDto = (m: Record<string, unknown>) => ({ playerId: m.player_id, region: m.region, stability: m.stability, reps: m.reps, hits: m.hits, last: m.last });

async function me(req: Request, url: URL, token: string | null) {
  if (req.method === "POST") {
    const body = await bodyOf(req);
    if (body.code) { const p = await restorePlayer(String(body.code)); return json({ ok: true, token: p.token, player: { ...playerBase(p), code: p.token } }); }
    const p = await requirePlayer(token), requestedName = body.name == null ? "" : String(body.name);
    if (requestedName) { const { setPlayerName } = await import("./game.ts"); await setPlayerName(p, requestedName); }
    return json({ ok: true, token: p.token, player: { ...playerBase(p), code: p.token } });
  }
  if (req.method === "DELETE") { const p = await currentPlayer(token); if (p) await deletePlayer(p); return json({ ok: true }); }
  const p = await currentPlayer(token); if (!p) return json({ player: null });
  if (url.searchParams.get("export")) {
    const [games, guesses, memory] = await Promise.all([
      rows(requireDb().from("games").select("*").eq("player_id", p.id).order("created_at", { ascending: false })),
      rows(requireDb().from("guesses").select("*").eq("player_id", p.id).order("created_at")),
      rows(requireDb().from("memory").select("*").eq("player_id", p.id)),
    ]);
    const exportedHistory = await history(p.id);
    return json({ player: { ...playerBase(p), code: p.token }, games: games.map(gameDto), guesses: guesses.map(guessDto), memory: memory.map(memoryDto), history: exportedHistory.map((h) => ({ ...h, g: guessDto(h.g) })) });
  }
  return json({ player: { ...playerBase(p), code: p.token } });
}

async function gameRoute(req: Request, url: URL, token: string | null) {
  const id = url.searchParams.get("id") || url.pathname.match(/\/api\/game\/([^/?]+)/)?.[1];
  if (req.method === "POST" && !id) { const p = await requirePlayer(token); return json({ id: await startGame(p, await bodyOf(req) as never), token: p.token }); }
  const player = await currentPlayer(token), game = await loadGame(player, id ?? "");
  if (req.method === "GET") return json({ ...await gameState(game, url.searchParams.get("start") === "1"), rivals: game.done ? await rivals(game) : [] });
  const body = await bodyOf(req);
  if (body.action === "move") { await move(game, Number(body.dir) || 0); return json(await gameState(game)); }
  if (body.action === "hint") return json({ hints: await hint(game) });
  if (body.action === "guess") { if (!player) throw new GameError("身份已失效", 401); await submitGuess(player, game, body as never); return json(await gameState(await loadGame(player, game.id))); }
  throw new GameError("未知操作");
}

const imageCache = new Map<string, ArrayBuffer>();
async function pano(req: Request, url: URL, token: string | null) {
  const q = url.searchParams; let file = "";
  if (q.get("admin")) {
    const ticket = await verifyAdminTicket(q.get("ticket"));
    if (!ticket || ticket.l !== Number(q.get("loc"))) throw new GameError("无权访问", 403);
    const l = await one<Loc>(requireDb().from("locations").select("*").eq("id", Number(q.get("loc"))).maybeSingle()); file = l?.file ?? "";
  } else {
    const ticket = await verifyTicket(q.get("ticket") || token);
    if (!ticket) throw new GameError("全景签名已过期，请刷新对局", 403);
    const player = await one<Player>(requireDb().from("players").select("*").eq("id", ticket.u).maybeSingle());
    const game = await loadGame(player, ticket.g), answered = (await rows(requireDb().from("guesses").select("round").eq("game_id", game.id))).length, r = ticket.r, rs = game.rounds[r];
    if (!rs || r > answered || rs.pos !== ticket.o) throw new GameError("尚未到这一轮或视角已改变", 403);
    const l = await one<Loc>(requireDb().from("locations").select("*").eq("id", rs.loc).maybeSingle()); file = l ? panoNode(l, rs.pos)[0] : "";
  }
  if (!file) throw new GameError("图片不存在", 404);
  const width = q.get("w") === "3840" ? 3840 : 1920, source = panoUrl(file, width), key = `${width}:${file}`;
  let body = imageCache.get(key);
  if (!body) {
    const parsed = new URL(source), allowed = (Deno.env.get("PANO_ALLOWED_HOSTS") || "commons.wikimedia.org,upload.wikimedia.org,thumb.wikimedia.org").split(",").map((h) => h.trim());
    if (!allowed.includes(parsed.hostname)) throw new GameError("图片源不在白名单", 502);
    const res = await fetch(source, { headers: { "User-Agent": "WorldSeek/2.0 (geography learning game)" }, signal: AbortSignal.timeout(20_000) });
    if (!res.ok) throw new GameError("图片源暂时不可用，请重试", 502); body = await res.arrayBuffer(); imageCache.set(key, body); if (imageCache.size > 60) imageCache.delete(imageCache.keys().next().value!);
  }
  return new Response(body, { headers: { ...cors, "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=600" } });
}

async function report(req: Request, token: string | null) {
  const p = await currentPlayer(token); if (!p) throw new GameError("无法举报", 401); const body = await bodyOf(req), id = Number(body.locationId);
  if (!Number.isInteger(id) || id <= 0) throw new GameError("题目编号无效");
  const seen = await one(requireDb().from("guesses").select("location_id").eq("player_id", p.id).eq("location_id", id).limit(1).maybeSingle()); if (!seen) throw new GameError("只能举报自己答过的题", 403);
  must(await requireDb().from("reports").upsert({ player_id: p.id, location_id: id, reason: String(body.reason ?? "其他").slice(0, 100) }, { onConflict: "player_id,location_id", ignoreDuplicates: true }));
  const reports = await rows(requireDb().from("reports").select("location_id").eq("location_id", id)); if (reports.length >= 3) must(await requireDb().from("locations").update({ status: "paused" }).eq("id", id));
  return json({ ok: true });
}
async function sim(url: URL) {
  const n = (k: string) => { const value = url.searchParams.get(k); return value === null || value.trim() === "" ? NaN : Number(value); }, t = { lat: n("tlat"), lon: n("tlon") }, g = { lat: n("glat"), lon: n("glon") };
  if (![t.lat, t.lon, g.lat, g.lon].every(Number.isFinite) || Math.abs(t.lat) > 90 || Math.abs(g.lat) > 90 || Math.abs(t.lon) > 180 || Math.abs(g.lon) > 180) throw new GameError("坐标无效");
  const tp = locate(t.lat, t.lon), gp = locate(g.lat, g.lon), h = tp.cc ? hierarchyCredit(hierarchyInputs({ ...t, place: tp }, { ...g, place: gp })) : { fraction: 0, levels: [] };
  const sim = tp.cc && gp.cc ? envSimilarity(envOf(tp.cc, tp.province, t.lat), envOf(gp.cc, gp.province, g.lat)) : { sim: 0, channels: [] };
  return json({ distance: distanceM(t, g), truth: tp, guess: gp, s2Fraction: h.fraction, levels: h.levels, envSim: sim.sim, channels: sim.channels, confusion: !!tp.cc && !!gp.cc && tp.province !== gp.province && confusable(tp.cc, tp.province, gp.cc, gp.province) });
}
async function admin(req: Request) {
  adminGuard(req);
  if (req.method === "POST") {
    const body = await bodyOf(req), status = String(body.status), id = Number(body.id);
    if (!["live", "rejected", "paused"].includes(status)) throw new GameError("状态无效");
    if (!Number.isInteger(id) || id <= 0) throw new GameError("题目编号无效");
    must(await requireDb().from("locations").update({ status, reviewed_at: new Date().toISOString() }).eq("id", id));
    return json({ ok: true });
  }
  const [locations, reports] = await Promise.all([rows<Loc>(requireDb().from("locations").select("*").is("reviewed_at", null).order("id").limit(100)), rows(requireDb().from("reports").select("location_id"))]);
  const counts = new Map<number, number>(); for (const r of reports) counts.set(r.location_id, (counts.get(r.location_id) ?? 0) + 1);
  const queue = locations.sort((a, b) => (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0)).slice(0, 30).map((l) => ({ ...l, reportCount: counts.get(l.id) ?? 0 }));
  const all = await rows<Loc>(requireDb().from("locations").select("pool,status,reviewed_at")); const stats = Object.values(all.reduce<Record<string, { pool: string; status: string; n: number; reviewed: number }>>((a, l) => { const k = `${l.pool}:${l.status}`; const v = a[k] ??= { pool: l.pool, status: l.status, n: 0, reviewed: 0 }; v.n++; if (l.reviewed_at) v.reviewed++; return a; }, {}));
  return json({ queue, stats, panoTicket: await issueAdminTicket(queue[0]?.id ?? 0) });
}
async function atlas(token: string | null) {
  const p = await currentPlayer(token); if (!p) return json({ type: "FeatureCollection", features: [], regions: [] });
  const rowsHistory = await history(p.id), groups = new Map<string, { cc: string; name: string; n: number; hits: number; a1: string }>();
  for (const r of rowsHistory) { const key = r.cc === "CN" ? `CN:${r.province}` : r.cc, gp = r.g.detail.guessPlace as { cc?: string; province?: string } | undefined, hit = gp?.cc === r.cc && (r.cc !== "CN" || gp.province === r.province), place = locate(r.lat, r.lon); const old = groups.get(key) ?? { cc: r.cc, name: r.cc === "CN" ? r.province : r.country, n: 0, hits: 0, a1: place.a1 }; old.n++; old.hits += hit ? 1 : 0; groups.set(key, old); }
  const regions = [...groups.values()].map((r) => ({ cc: r.cc, name: r.name, n: r.n, hits: r.hits, stars: masteryStars(r.hits, r.n) }));
  // World atlas entries represent a whole country; China entries represent a
  // province. Use the same geometry choice as the offline adapter instead of
  // accidentally showing only the first province visited in a country.
  const features = [...groups.values()].flatMap((r) => featuresForPlace({ cc: r.cc, a1: r.cc === "CN" ? r.a1 : "" }).map((f) => ({ ...f, properties: { ...f.properties, name: r.name, stars: masteryStars(r.hits, r.n), n: r.n, hits: r.hits } })));
  return json({ type: "FeatureCollection", features, regions });
}
async function bank() {
  const all = await rows<Loc>(requireDb().from("locations").select("pool,status,cc,province"));
  const live = all.filter((l) => l.status === "live"), world = live.filter((l) => l.pool === "world"), cn = live.filter((l) => l.pool === "cn");
  return json({ world: world.length, cn: cn.length, total: live.length, countries: new Set(world.map((l) => l.cc)).size, provinces: new Set(cn.map((l) => l.province)).size, mode: "supabase" });
}
async function leaderboard(token: string | null) {
  const players = await rows<Player>(requireDb().from("players").select("*").gt("answered", 9).order("theta", { ascending: false }).limit(20)), me = await currentPlayer(token);
  return json({ rows: players.map((p) => ({ id: p.id, name: p.name, v: String(srOf(p.theta)) })), me: me?.id });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const url = new URL(req.url), route = url.searchParams.get("route") || url.pathname, token = req.headers.get("x-ws-token") || url.searchParams.get("token");
  try {
    if (route === "/api/health") { if (!db) return json({ ok: false, error: "server environment is not configured" }, 503); await requireDb().from("meta").select("key").limit(1); return json({ ok: true, mode: "supabase", engine: ENGINE_VERSION }); }
    if (route === "/api/me") return await me(req, url, token);
    if (route === "/api/game" || route.startsWith("/api/game/")) return await gameRoute(req, url, token);
    if (route === "/api/pano") return await pano(req, url, token);
    if (route === "/api/report") return await report(req, token);
    if (route === "/api/sim") return await sim(url);
    if (route === "/api/admin") return await admin(req);
    if (route === "/api/atlas") return await atlas(token);
    if (route === "/api/bank") return await bank();
    if (route === "/api/leaderboard") return await leaderboard(token);
    return json({ error: "Unknown route" }, 404);
  } catch (e) {
    if (e instanceof GameError) return json({ error: e.message }, e.status);
    console.error(e); return json({ error: e instanceof Error ? e.message : "服务器开小差了，请稍后重试" }, 500);
  }
});
