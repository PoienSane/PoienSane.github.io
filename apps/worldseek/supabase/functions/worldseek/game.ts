import { db, requireDb, rows, one, type Game, type Guess, type Loc, type Player, type RoundState } from "./db.ts";
import { distanceM, ENGINE_VERSION, envSimilarity, hierarchyCredit, score, SCHEMES, type LevelInput } from "./shared/engine.ts";
import { cnFact, confusable, envOf, FACTS } from "./shared/knowledge.ts";
import { CAMPAIGN, CONTINENTS, MODES, sanitizeRules, survivalRadiusM, timeForRound, type Rules } from "./shared/modes.ts";
import { hierarchyInputs, locate } from "./geo.ts";
import { issueTicket } from "./tickets.ts";

export class GameError extends Error { constructor(message: string, public status = 400) { super(message); } }
function must(result: { error: { message: string } | null }) {
  if (result.error) throw new GameError(result.error.message, 500);
}
export const today = () => new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);
export const srOf = (theta: number) => Math.round(1500 + 300 * theta);
const logistic = (x: number) => 1 / (1 + Math.exp(-x));
export const regionKey = (l: { cc: string; province: string }) => l.cc === "CN" ? `CN:${l.province}` : l.cc;
const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
const shuffle = <T,>(a: T[]) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

async function currentPlayer(token: string | null): Promise<Player | null> {
  if (!token) return null;
  return one<Player>(requireDb().from("players").select("*").eq("token", token).maybeSingle());
}
export { currentPlayer };
export async function requirePlayer(token: string | null): Promise<Player> {
  const found = await currentPlayer(token); if (found) return found;
  const tokenValue = crypto.randomUUID().replaceAll("-", "") + crypto.randomUUID().replaceAll("-", "").slice(0, 8);
  const adj = ["云游", "寻径", "观星", "踏雪", "破晓", "听风", "逐浪", "量山"], noun = ["制图师", "领航员", "旅人", "斥候", "测绘员", "行者"];
  const name = `${adj[crypto.getRandomValues(new Uint8Array(1))[0] % adj.length]}${noun[crypto.getRandomValues(new Uint8Array(1))[0] % noun.length]}${crypto.getRandomValues(new Uint16Array(1))[0] % 1000}`;
  const created = await one<Player>(requireDb().from("players").insert({ token: tokenValue, name }).select().single());
  if (!created) throw new GameError("无法创建匿名身份", 500);
  return created;
}
export async function setPlayerName(player: Player, name: string) {
  const clean = name.replace(/\s+/g, " ").trim().slice(0, 16); if (clean.length < 2) throw new GameError("昵称至少 2 个字符");
  const result = await requireDb().from("players").update({ name: clean }).eq("id", player.id);
  if (result.error) throw new GameError(result.error.message, 500);
  player.name = clean;
}
export async function restorePlayer(code: string): Promise<Player> {
  const p = await one<Player>(requireDb().from("players").select("*").eq("token", code.trim()).maybeSingle());
  if (!p) throw new GameError("恢复码无效", 404); return p;
}
export async function deletePlayer(player: Player) {
  const database = requireDb();
  for (const table of ["guesses", "games", "memory", "reports"]) must(await database.from(table).delete().eq("player_id", player.id));
  must(await database.from("players").delete().eq("id", player.id));
}

function scopeQuery(scope: string) {
  let q = requireDb().from("locations").select("*").eq("status", "live");
  if (scope === "cn") q = q.eq("pool", "cn");
  else if (scope === "overseas") q = q.eq("pool", "world");
  else if (scope.startsWith("cont:")) q = q.eq("continent", scope.slice(5));
  else if (scope.startsWith("cc:")) q = q.eq("cc", scope.slice(3));
  else if (scope.startsWith("cnp:")) q = q.eq("cc", "CN");
  return q;
}
function scaleKm(scope: string, sample: Loc[]) {
  if (scope === "world" || scope === "overseas") return 14917; if (scope === "cn") return 5000;
  const s = sample.slice(0, 80), d: number[] = [];
  for (let i = 0; i < s.length; i++) for (let j = i + 1; j < s.length; j++) d.push(distanceM(s[i], s[j]) / 1000);
  d.sort((a, b) => a - b); return Math.round(Math.max(50, Math.min(14917, 2 * (d[Math.floor(d.length * .9)] ?? 500))));
}
export const retrievability = (stability: number, last: Date) => 1 / (1 + (Date.now() - last.getTime()) / 86_400_000 / (9 * Math.max(.05, stability)));
function diversify(list: Loc[], n: number) {
  const out: Loc[] = [], count = new Map<string, number>();
  for (let cap = 1; out.length < n && cap <= n; cap++) for (const l of list) {
    if (out.length >= n) break; const k = regionKey(l);
    if (out.includes(l) || (count.get(k) ?? 0) >= cap) continue;
    if (cap < 3 && out.some((o) => distanceM(o, l) < 20_000)) continue;
    out.push(l); count.set(k, (count.get(k) ?? 0) + 1);
  }
  if (out.length < n) for (const l of list) if (out.length < n && !out.includes(l)) out.push(l);
  return out;
}
async function selectLocations(player: Player, rules: Rules, daySeed?: string) {
  let pool = await rows<Loc>(scopeQuery(rules.scope));
  if (rules.scope.startsWith("cnp:")) {
    const key = rules.scope.slice(4);
    pool = pool.filter((l) => l.province.startsWith(key) || cnFact(l.province)?.key === key || cnFact(l.province)?.name === key);
  }
  if (!pool.length) throw new GameError("这个范围内暂时没有题目，请换一个范围");
  if (daySeed) {
    const seed = daySeed + (Deno.env.get("DAILY_SECRET") ?? "worldseek");
    pool = [...pool].sort((a, b) => hash(`${seed}:${a.id}`) - hash(`${seed}:${b.id}`));
    return { pool, picked: diversify(pool, rules.rounds) };
  }
  const needMoves = rules.move === "steps" || rules.move === "forward";
  const movable = needMoves ? pool.filter((l) => l.next?.length) : pool;
  const source = movable.length >= rules.rounds ? movable : pool;
  const seen = new Set((await rows<{ location_id: number }>(requireDb().from("guesses").select("location_id").eq("player_id", player.id))).map((r) => r.location_id));
  const fresh = source.filter((l) => !seen.has(l.id)); let candidates = fresh.length >= rules.rounds ? fresh : source;
  candidates = shuffle([...candidates]);
  if (rules.selection !== "random") {
    const mem = await rows(requireDb().from("memory").select("*").eq("player_id", player.id));
    const byRegion = new Map(mem.map((m) => [m.region, m]));
    const recent = new Set((await rows<{ location_id: number }>(requireDb().from("guesses").select("location_id").eq("player_id", player.id).order("created_at", { ascending: false }).limit(30))).map((r) => r.location_id));
    const utility = (l: Loc) => {
      const m = byRegion.get(regionKey(l)), due = m && retrievability(m.stability, new Date(m.last)) < .85 ? 1 : 0;
      const weak = m ? 1 - (m.hits + 1) / (m.reps + 2) : .6;
      const flow = Math.exp(-(((logistic(player.theta - l.difficulty) - .62) / .2) ** 2));
      const visit = recent.has(l.id) ? .15 : 0;
      if (rules.selection === "review") return 3 * due + (m ? weak : 0) + visit;
      if (rules.selection === "weak") return (m ? 2 * weak : weak) + visit;
      return .3 * (m ? 1 / Math.sqrt(m.reps + 1) : 1) + .25 * flow + .2 * due + .15 * weak + visit + Math.random() * .35;
    };
    candidates = [...candidates].sort((a, b) => utility(b) - utility(a));
  }
  return { pool, picked: diversify(candidates, rules.rounds) };
}

export async function startGame(player: Player, body: { modeId?: string; rules?: Partial<Rules>; stageId?: string; daily?: boolean; challengeOf?: string }) {
  let modeId = String(body.modeId ?? "custom"), kind = "train";
  let rules = sanitizeRules(body.rules ?? MODES.find((m) => m.id === modeId)?.rules ?? {});
  let ids: number[] | null = null, dKm = 0, day: string | null = null;
  if (body.daily) {
    day = today(); const prior = await one<Game>(requireDb().from("games").select("*").eq("player_id", player.id).eq("day", day).maybeSingle());
    if (prior) return prior.id; kind = "daily"; modeId = "daily"; rules = sanitizeRules({ scope: "world", move: "none", time: 120, hints: false, rounds: 5 });
  } else if (body.challengeOf) {
    const src = await one<Game>(requireDb().from("games").select("*").eq("id", String(body.challengeOf)).maybeSingle()); if (!src) throw new GameError("找不到这场挑战", 404);
    if (!src.done) throw new GameError("这场挑战尚未完成", 409);
    kind = "challenge"; modeId = `vs:${src.id}`; rules = sanitizeRules(src.rules as Partial<Rules>); ids = src.rounds.map((r) => r.loc); dKm = src.d_km;
  } else if (body.stageId) {
    const stage = CAMPAIGN.find((s) => s.id === String(body.stageId)); if (!stage) throw new GameError("关卡不存在", 404);
    kind = "campaign"; modeId = stage.id; rules = sanitizeRules(stage.rules);
  }
  if (!ids) {
    const { pool, picked } = await selectLocations(player, rules, day ?? undefined); if (!picked.length) throw new GameError("这个范围内暂时没有题目");
    ids = picked.map((l) => l.id); dKm = scaleKm(rules.scope, pool); rules = { ...rules, rounds: ids.length };
  }
  const id = crypto.randomUUID().replaceAll("-", "").slice(0, 18);
  const rounds: RoundState[] = ids.map((loc) => ({ loc, hints: 0, steps: 0, pos: 0 }));
  const result = await requireDb().from("games").insert({ id, player_id: player.id, kind, mode_id: modeId, rules, rounds, d_km: dKm, engine: ENGINE_VERSION, day });
  if (result.error) throw new GameError(result.error.message, 409);
  return id;
}
export async function loadGame(player: Player | null, id: string): Promise<Game> {
  const game = await one<Game>(requireDb().from("games").select("*").eq("id", id).maybeSingle());
  if (!game || !player || game.player_id !== player.id) throw new GameError("对局不存在或不属于当前设备", 404); return game;
}
async function guessesOf(gameId: string) { return rows<Guess>(requireDb().from("guesses").select("*").eq("game_id", gameId).order("round")); }
const heading = (a: [string, number, number], b: [string, number, number]) => { const r = Math.PI / 180, dLon = ((b[2] - a[2] + 540) % 360) - 180; return (Math.atan2(dLon * Math.cos(a[1] * r), b[1] - a[1]) / r + 360) % 360; };
export function panoNode(l: Loc, pos: number): [string, number, number] {
  if (pos > 0 && l.next[pos - 1]) return l.next[pos - 1]; if (pos < 0 && l.prev[-pos - 1]) return l.prev[-pos - 1]; return [l.file, l.lat, l.lon];
}
function reveal(game: Game, l: Loc, g: Guess) {
  const fact = l.cc === "CN" ? cnFact(l.province) : FACTS[l.cc];
  return { round: g.round, truth: { lat: l.lat, lon: l.lon, country: l.country, cc: l.cc, province: l.province, county: l.county }, guess: g.lat === null ? null : { lat: g.lat, lon: g.lon! }, distance: g.distance, score: g.score, expected: g.expected, timeMs: g.time_ms, detail: g.detail,
    clue: { title: l.cc === "CN" ? l.province : l.country, tips: fact?.tips ?? ["观察文字、车牌、植被和道路标线来缩小范围"], plate: l.cc === "CN" ? cnFact(l.province)?.plate : undefined, drive: fact?.drive, script: fact?.script, climate: fact?.climate, href: l.cc === "CN" ? "/learn/cn" : `/learn/country/${l.cc}` },
    locationId: l.id, credit: { author: l.author, license: l.license, captured: l.captured, url: `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(l.file)}` }, average: l.plays ? Math.round(l.sum_score / l.plays) : null, plays: l.plays, scaleKm: game.d_km };
}
export async function gameState(game: Game, startClock = false) {
  const done = await guessesOf(game.id), rules = game.rules as unknown as Rules;
  const locs = game.rounds.length ? await rows<Loc>(requireDb().from("locations").select("*").in("id", game.rounds.map((r) => r.loc))) : [];
  const byId = new Map(locs.map((l) => [l.id, l])), index = done.length; let current: Record<string, unknown> | null = null;
  if (!game.done && index < game.rounds.length) {
    const rs = game.rounds[index], l = byId.get(rs.loc); if (!l) throw new GameError("题目缺失", 500);
    const clockStarted = rs.startedAt ?? (startClock ? Date.now() : null);
    if (startClock && !rs.startedAt) {
      rs.startedAt = clockStarted!;
      const updated = await requireDb().from("games").update({ rounds: game.rounds }).eq("id", game.id);
      if (updated.error) throw new GameError(updated.error.message, 500);
    }
    const path: [string, number, number][] = [...[...l.prev].reverse(), [l.file, l.lat, l.lon] as [string, number, number], ...l.next], at = l.prev.length + rs.pos;
    const a = path[at], b = path[at + 1] ?? null, z = path[at - 1] ?? null, limit = timeForRound(rules, index);
    current = { index, pos: rs.pos, steps: rs.steps, hints: rs.hints, canNext: rs.pos < l.next.length, canPrev: rs.pos > -l.prev.length, heading: b ? heading(a, b) : z ? heading(z, a) : null, limit, remaining: limit ? Math.max(0, limit * 1000 - (clockStarted ? Date.now() - clockStarted : 0)) : 0, radiusM: rules.survival ? survivalRadiusM(game.d_km, index) : null, ticket: await issueTicket(game.id, game.player_id, index, rs.pos) };
  }
  const results = done.flatMap((g) => { const l = byId.get(g.location_id); return l ? [reveal(game, l, g)] : []; });
  return { id: game.id, kind: game.kind, modeId: game.mode_id, rules, dKm: game.d_km, engine: game.engine, total: game.total, lives: game.lives, done: game.done, rounds: game.rounds.length, results, current };
}
export async function move(game: Game, dir: number) {
  const index = (await guessesOf(game.id)).length, rs = game.rounds[index], rules = game.rules as unknown as Rules; if (game.done || !rs) throw new GameError("本局已结束");
  const l = await one<Loc>(requireDb().from("locations").select("*").eq("id", rs.loc).maybeSingle()); if (!l) throw new GameError("题目缺失", 500);
  if (dir === 0) rs.pos = rules.move === "forward" ? rs.pos : 0;
  else { if (!["free", "steps", "forward"].includes(rules.move)) throw new GameError("本模式不可移动"); if (rules.move === "forward" && dir < 0) throw new GameError("单向公路：不能后退"); if (rules.move === "steps" && rs.steps >= 3) throw new GameError("步数已用完"); const to = rs.pos + Math.sign(dir); if (to > l.next.length || to < -l.prev.length) throw new GameError("这个方向没有更多画面了"); rs.pos = to; rs.steps++; }
  must(await requireDb().from("games").update({ rounds: game.rounds }).eq("id", game.id));
}
export async function hint(game: Game) {
  const index = (await guessesOf(game.id)).length, rs = game.rounds[index], rules = game.rules as unknown as Rules; if (game.done || !rs || !rules.hints) throw new GameError("本模式不提供提示"); if (rs.hints >= 3) throw new GameError("提示已用完");
  rs.hints++; must(await requireDb().from("games").update({ rounds: game.rounds }).eq("id", game.id)); const l = await one<Loc>(requireDb().from("locations").select("*").eq("id", rs.loc).maybeSingle()); if (!l) throw new GameError("题目缺失", 500); const e = envOf(l.cc, l.province, l.lat);
  return [`位于${l.lat >= 0 ? "北" : "南"}半球 · ${CONTINENTS[l.continent] ?? l.continent}`, `车辆靠${e.drive === "L" ? "左" : "右"}行驶 · 主要文字：${e.script} · 气候：${e.climate}`, l.cc === "CN" ? `在中国 ${l.province}` : `国家是 ${l.country}`].slice(0, rs.hints);
}
export async function submitGuess(player: Player, game: Game, body: { lat?: number; lon?: number; rho?: number; round: number }) {
  const prior = await guessesOf(game.id), index = prior.length; if (game.done) throw new GameError("本局已结束", 409); if (body.round !== index) throw new GameError("这一轮已经提交过了", 409);
  const rs = game.rounds[index], rules = game.rules as unknown as Rules;
  if (!rs) throw new GameError("这一轮不存在", 409);
  const l = await one<Loc>(requireDb().from("locations").select("*").eq("id", rs.loc).maybeSingle()); if (!l) throw new GameError("题目缺失", 500);
  // Do not count time spent reading the previous reveal against this round.
  const roundStarted = rs.startedAt ?? Date.now();
  if (!rs.startedAt) rs.startedAt = roundStarted;
  const timeMs = Math.min(3_600_000, Math.max(0, Date.now() - roundStarted)), limit = timeForRound(rules, index), late = limit > 0 && timeMs > limit * 1000 + 8000;
  const has = !late && Number.isFinite(body.lat) && Number.isFinite(body.lon) && Math.abs(body.lat!) <= 90, lat = has ? body.lat! : null, lon = has ? ((((body.lon! + 180) % 360) + 360) % 360) - 180 : null, rho = Math.max(1, Math.min(2e7, Number(body.rho) || 2e6));
  let total = 0, distance = 2e7, detail: Record<string, unknown> = { timeout: true }, y = 0;
  if (lat !== null && lon !== null) {
    distance = distanceM(l, { lat, lon });
    const truthPlace = { ...locate(l.lat, l.lon), cc: l.cc, country: l.country, province: l.province, county: l.county };
    const guessPlace = distance < 1000 ? truthPlace : locate(lat, lon);
    const inputs = hierarchyInputs({ lat: l.lat, lon: l.lon, place: truthPlace }, { lat, lon, place: guessPlace });
    const fallback: LevelInput[] = [
      { key: "country", label: "国家", truthName: l.country, guessName: guessPlace.country || "—", weight: l.cc === "CN" ? .4 : .53, same: l.cc === guessPlace.cc, edgeM: l.cc === guessPlace.cc ? 0 : distance, truthEdgeM: l.cc === guessPlace.cc ? 0 : distance, diamM: 3_000_000 },
      { key: "province", label: l.cc === "CN" ? "省级" : "一级行政区", truthName: l.province || l.country, guessName: guessPlace.province || guessPlace.country || "—", weight: l.cc === "CN" ? .35 : .47, same: l.cc === guessPlace.cc && l.province === guessPlace.province, edgeM: l.cc === guessPlace.cc && l.province === guessPlace.province ? 0 : distance, truthEdgeM: l.cc === guessPlace.cc && l.province === guessPlace.province ? 0 : distance, diamM: 500_000 },
    ];
    if (l.cc === "CN" && l.county) fallback.push({ key: "county", label: "区县", truthName: l.county, guessName: guessPlace.county || "—", weight: .25, same: l.county === guessPlace.county, edgeM: l.county === guessPlace.county ? 0 : distance, truthEdgeM: l.county === guessPlace.county ? 0 : distance, diamM: 100_000 });
    const hier = hierarchyCredit(inputs.length ? inputs : fallback);
    const tEnv = envOf(l.cc, l.province, l.lat), sim = guessPlace.cc ? envSimilarity(tEnv, envOf(guessPlace.cc, guessPlace.province, lat)) : { sim: 0, channels: [] };
    const conf = !!guessPlace.cc && confusable(l.cc, l.province, guessPlace.cc, guessPlace.province) && !(guessPlace.cc === l.cc && guessPlace.province === l.province);
    const out = score({ scheme: rules.scheme, dKm: game.d_km, distance, rho, circle: rules.circle, timeMs, medianMs: l.plays >= 3 ? l.sum_time / l.plays : 60_000, timed: limit > 0, hints: rs.hints, s2Fraction: hier.fraction, envSim: sim.sim, confusion: conf }); total = out.total; y = out.kexp;
    detail = { ...out, rho, hierarchy: hier.levels, channels: sim.channels, envSim: sim.sim, confusion: conf, guessPlace: { country: guessPlace.country, cc: guessPlace.cc, province: guessPlace.province, county: guessPlace.county }, scheme: SCHEMES[rules.scheme].label, hints: rs.hints };
  }
  const expected = logistic(player.theta - l.difficulty) * 5000, passed = !rules.survival || distance <= survivalRadiusM(game.d_km, index); if (rules.survival) detail.passed = passed;
  const inserted = await requireDb().from("guesses").upsert({ game_id: game.id, round: index, player_id: player.id, location_id: l.id, lat, lon, distance, score: total, expected, time_ms: timeMs, detail }, { onConflict: "game_id,round", ignoreDuplicates: true }).select();
  if (inserted.error || !inserted.data?.length) throw new GameError("这一轮已经提交过了", 409);
  const lives = game.lives - (passed ? 0 : 1);
  const gameUpdate = await requireDb().from("games").update({ total: game.total + total, lives, done: index + 1 >= game.rounds.length || lives <= 0, rounds: game.rounds }).eq("id", game.id);
  if (gameUpdate.error) throw new GameError(gameUpdate.error.message, 500);
  const e = expected / 5000, k = Math.max(.08, .6 / (1 + player.answered / 20));
  must(await requireDb().from("players").update({ theta: Math.max(-4, Math.min(4, player.theta + k * (y - e) * 1.6)), answered: player.answered + 1 }).eq("id", player.id));
  must(await requireDb().from("locations").update({ plays: l.plays + 1, sum_score: l.sum_score + total, sum_time: l.sum_time + timeMs, difficulty: Math.max(-3, Math.min(3, l.difficulty - .08 * (y - e))) }).eq("id", l.id));
  const region = regionKey(l), gp = detail.guessPlace as { cc: string; province: string } | undefined, hit = !!gp && regionKey(gp) === region, prev = await one(requireDb().from("memory").select("*").eq("player_id", player.id).eq("region", region).maybeSingle());
  const stability = prev ? (hit ? prev.stability * (2 + (1 - retrievability(prev.stability, new Date(prev.last))) * 3) : Math.max(.1, prev.stability * .4)) : hit ? 1.5 : .15;
  must(await requireDb().from("memory").upsert({ player_id: player.id, region, stability, reps: (prev?.reps ?? 0) + 1, hits: (prev?.hits ?? 0) + (hit ? 1 : 0), last: new Date().toISOString() }, { onConflict: "player_id,region" }));
  return { lives, done: index + 1 >= game.rounds.length || lives <= 0 };
}
export async function rivals(game: Game) {
  const root = game.mode_id.startsWith("vs:") ? game.mode_id.slice(3) : game.id;
  const games = await rows<Game>(requireDb().from("games").select("*").or(`id.eq.${root},mode_id.eq.vs:${root}`).neq("id", game.id).eq("done", true));
  if (!games.length) return [];
  const players = await rows<Player>(requireDb().from("players").select("*").in("id", games.map((g) => g.player_id))); const names = new Map(players.map((p) => [p.id, p.name]));
  return games.map((g) => ({ id: g.id, name: names.get(g.player_id) ?? "旅人", total: g.total }));
}
export function panoUrl(file: string, width: number) { return `https://commons.wikimedia.org/wiki/Special:Redirect/file/${encodeURIComponent(file)}?width=${width === 3840 ? 3840 : 1920}`; }
export async function history(playerId: number) {
  const guesses = await rows<Guess>(requireDb().from("guesses").select("*").eq("player_id", playerId).order("created_at").limit(2000));
  const ids = [...new Set(guesses.map((g) => g.location_id))], locs = ids.length ? await rows<Loc>(requireDb().from("locations").select("*").in("id", ids)) : [], games = await rows<Game>(requireDb().from("games").select("*").eq("player_id", playerId));
  const lm = new Map(locs.map((l) => [l.id, l])), gm = new Map(games.map((g) => [g.id, g]));
  return guesses.flatMap((g) => {
    const l = lm.get(g.location_id), game = gm.get(g.game_id);
    if (!l || !game) return [];
    return [{ g, cc: l.cc, country: l.country, province: l.province, continent: l.continent, lat: l.lat, lon: l.lon, move: (game.rules as unknown as Rules).move }];
  });
}
