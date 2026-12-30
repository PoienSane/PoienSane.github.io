import { distanceM, envSimilarity, hierarchyCredit, score, ENGINE_VERSION, SCHEMES, type LevelInput, type LevelResult } from "./engine";
import { cnFact, confusable, envOf, FACTS } from "./knowledge";
import { CAMPAIGN, CONTINENTS, MODES, sanitizeRules, survivalRadiusM, timeForRound, type Rules } from "./modes";
import { demoBank, demoLocate, type DemoLocation, type PanoNode } from "./demo-bank";
import { getToken, setToken } from "./token";
import { masteryStars } from "./stats";
import { adminFeatures, loadAdminGeo } from "./admin-geo";
import type { GameData, RoundResult } from "@/components/Reveal";

/** A small, persistent offline adapter used only when Supabase env vars are absent. */
type Player = { id: number; token: string; name: string; theta: number; answered: number; createdAt: string };
type RoundState = { loc: number; startedAt?: number; hints: number; steps: number; pos: number };
type Game = { id: string; playerId: number; kind: string; modeId: string; rules: Rules; rounds: RoundState[]; dKm: number; engine: string; total: number; lives: number; done: boolean; day: string | null; createdAt: string };
type Guess = { gameId: string; round: number; playerId: number; locationId: number; lat: number | null; lon: number | null; distance: number; score: number; expected: number; timeMs: number; detail: Record<string, unknown>; createdAt: string };
type Memory = { playerId: number; region: string; stability: number; reps: number; hits: number; last: string };
type Report = { playerId: number; locationId: number; reason: string; createdAt: string };
type LocationStat = { plays: number; sumScore: number; sumTime: number; difficulty: number; status: DemoLocation["status"] };
type DB = { players: Player[]; games: Game[]; guesses: Guess[]; memory: Memory[]; reports: Report[]; stats: Record<string, LocationStat> };

const DB_KEY = "ws-local-db-v2";
let memoryDB: DB | null = null;
const blank = (): DB => ({ players: [], games: [], guesses: [], memory: [], reports: [], stats: {} });
function read(): DB {
  if (memoryDB) return memoryDB;
  try {
    const raw = localStorage.getItem(DB_KEY);
    if (raw) memoryDB = { ...blank(), ...JSON.parse(raw) } as DB;
  } catch { /* storage may be disabled; the in-memory adapter still works */ }
  return (memoryDB ??= blank());
}
function write(db: DB) {
  memoryDB = db;
  try { localStorage.setItem(DB_KEY, JSON.stringify(db)); } catch { /* ignore quota/privacy errors */ }
}
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { "Content-Type": "application/json; charset=utf-8" } });
const error = (message: string, status = 400) => json({ error: message }, status);
const uid = () => globalThis.crypto?.randomUUID?.().replaceAll("-", "").slice(0, 18) ?? Math.random().toString(36).slice(2, 20);
const today = () => new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);
const logistic = (x: number) => 1 / (1 + Math.exp(-x));
const regionKey = (l: Pick<DemoLocation, "cc" | "province">) => l.cc === "CN" ? `CN:${l.province}` : l.cc;
const bodyOf = async (init: RequestInit) => {
  if (!init.body) return {} as Record<string, unknown>;
  try { const value: unknown = JSON.parse(String(init.body)); return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {}; } catch { return {}; }
};
const tokenOf = (init: RequestInit) => new Headers(init.headers).get("x-ws-token") || getToken();
function currentPlayer(db: DB, token: string | null): Player | undefined {
  return db.players.find((p) => p.token === token);
}
function ensurePlayer(db: DB, token: string | null): Player {
  const found = currentPlayer(db, token);
  if (found) return found;
  const p: Player = { id: db.players.reduce((max, item) => Math.max(max, item.id), 0) + 1, token: uid(), name: "云游领航员", theta: 0, answered: 0, createdAt: new Date().toISOString() };
  db.players.push(p);
  setToken(p.token);
  return p;
}
function locations(db: DB): DemoLocation[] {
  return demoBank().map((l) => {
    const s = db.stats[String(l.id)];
    return s ? { ...l, ...s } : l;
  });
}
function location(db: DB, id: number): DemoLocation | undefined { return locations(db).find((l) => l.id === id); }
function gameById(db: DB, id: string, player?: Player): Game | undefined {
  const g = db.games.find((x) => x.id === id);
  if (!g || (player && g.playerId !== player.id)) return undefined;
  return g;
}
function guessesOf(db: DB, gameId: string) { return db.guesses.filter((g) => g.gameId === gameId).sort((a, b) => a.round - b.round); }
function scopeMatch(l: DemoLocation, scope: string) {
  if (scope === "cn") return l.pool === "cn";
  if (scope === "overseas") return l.pool === "world";
  if (scope.startsWith("cont:")) return l.continent === scope.slice(5);
  if (scope.startsWith("cc:")) return l.cc === scope.slice(3);
  if (scope.startsWith("cnp:")) return l.cc === "CN" && (l.province.startsWith(scope.slice(4)) || cnFact(l.province)?.key === scope.slice(4));
  return true;
}
function hash(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function diversify(list: DemoLocation[], n: number) {
  const out: DemoLocation[] = [], counts = new Map<string, number>();
  for (let cap = 1; out.length < n && cap <= n; cap++) {
    for (const l of list) {
      if (out.length >= n) break;
      const k = regionKey(l);
      if (out.includes(l) || (counts.get(k) ?? 0) >= cap) continue;
      if (cap < 3 && out.some((o) => distanceM(o, l) < 20_000)) continue;
      out.push(l); counts.set(k, (counts.get(k) ?? 0) + 1);
    }
  }
  for (const l of list) if (out.length < n && !out.includes(l)) out.push(l);
  return out;
}
function scaleKm(scope: string, sample: DemoLocation[]) {
  if (scope === "world" || scope === "overseas") return 14917;
  if (scope === "cn") return 5000;
  const s = sample.slice(0, 80), d: number[] = [];
  for (let i = 0; i < s.length; i++) for (let j = i + 1; j < s.length; j++) d.push(distanceM(s[i], s[j]) / 1000);
  d.sort((a, b) => a - b);
  return Math.round(Math.max(50, Math.min(14917, 2 * (d[Math.floor(d.length * 0.9)] ?? 500))));
}
function selectLocations(db: DB, player: Player, rules: Rules, day?: string): { pool: DemoLocation[]; picked: DemoLocation[] } {
  const pool = locations(db).filter((l) => l.status === "live" && scopeMatch(l, rules.scope));
  if (!pool.length) throw new Error("这个范围内暂时没有题目");
  if (day) {
    const seeded = [...pool].sort((a, b) => hash(`${day}:local:${a.id}`) - hash(`${day}:local:${b.id}`));
    return { pool, picked: diversify(seeded, rules.rounds) };
  }
  const needMoves = rules.move === "steps" || rules.move === "forward";
  const movable = needMoves ? pool.filter((l) => l.next?.length) : pool;
  const source = movable.length >= rules.rounds ? movable : pool;
  const seen = new Set(db.guesses.filter((g) => g.playerId === player.id).map((g) => g.locationId));
  const fresh = source.filter((l) => !seen.has(l.id));
  let candidates = fresh.length >= rules.rounds ? fresh : source;
  candidates = [...candidates].sort(() => Math.random() - 0.5);
  if (rules.selection !== "random") {
    const mem = new Map(db.memory.filter((m) => m.playerId === player.id).map((m) => [m.region, m]));
    const recent = new Set(db.guesses.filter((g) => g.playerId === player.id).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)).slice(0, 30).map((g) => g.locationId));
    const utility = (l: DemoLocation) => {
      const m = mem.get(regionKey(l));
      const age = m ? (Date.now() - new Date(m.last).getTime()) / 86_400_000 : 999;
      const retrievability = m ? 1 / (1 + age / (9 * Math.max(0.05, m.stability))) : 1;
      const due = m && retrievability < 0.85 ? 1 : 0;
      const weak = m ? 1 - (m.hits + 1) / (m.reps + 2) : 0.6;
      const flow = Math.exp(-(((logistic(player.theta - l.difficulty) - 0.62) / 0.2) ** 2));
      const visited = recent.has(l.id) ? 0.15 : 0;
      if (rules.selection === "review") return 3 * due + (m ? weak : 0) + visited;
      if (rules.selection === "weak") return (m ? 2 * weak : weak) + visited;
      return 0.3 * (m ? 1 / Math.sqrt(m.reps + 1) : 1) + 0.25 * flow + 0.2 * due + 0.15 * weak + visited + Math.random() * 0.35;
    };
    candidates = [...candidates].sort((a, b) => utility(b) - utility(a));
  }
  return { pool, picked: diversify(candidates, rules.rounds) };
}
function startGame(db: DB, player: Player, body: Record<string, unknown>): string {
  let modeId = String(body.modeId ?? "custom");
  let kind = "train";
  let rules = sanitizeRules((body.rules as Partial<Rules> | undefined) ?? MODES.find((m) => m.id === modeId)?.rules ?? {});
  let ids: number[] | null = null;
  let day: string | null = null;
  let dKm = 0;
  if (body.daily) {
    day = today(); kind = "daily"; modeId = "daily";
    rules = sanitizeRules({ scope: "world", move: "none", time: 120, hints: false, rounds: 5 });
    const prior = db.games.find((g) => g.playerId === player.id && g.day === day);
    if (prior) return prior.id;
  } else if (body.challengeOf) {
    const source = gameById(db, String(body.challengeOf));
    if (!source) throw new Error("找不到这场挑战");
    if (!source.done) throw new Error("这场挑战尚未完成");
    kind = "challenge"; modeId = `vs:${source.id}`; rules = sanitizeRules(source.rules); ids = source.rounds.map((r) => r.loc); dKm = source.dKm;
  } else if (body.stageId) {
    const stage = CAMPAIGN.find((s) => s.id === String(body.stageId));
    if (!stage) throw new Error("关卡不存在");
    kind = "campaign"; modeId = stage.id; rules = sanitizeRules(stage.rules);
  }
  if (!ids) {
    const { pool, picked } = selectLocations(db, player, rules, day ?? undefined);
    if (!picked.length) throw new Error("这个范围内暂时没有题目");
    ids = picked.map((l) => l.id); dKm = scaleKm(rules.scope, pool); rules = { ...rules, rounds: ids.length };
  }
  const id = uid();
  db.games.push({ id, playerId: player.id, kind, modeId, rules, rounds: ids.map((loc) => ({ loc, hints: 0, steps: 0, pos: 0 })), dKm, engine: ENGINE_VERSION, total: 0, lives: 3, done: false, day, createdAt: new Date().toISOString() });
  write(db);
  return id;
}
function panoNode(l: DemoLocation, pos: number): PanoNode {
  if (pos > 0 && l.next[pos - 1]) return l.next[pos - 1];
  if (pos < 0 && l.prev[-pos - 1]) return l.prev[-pos - 1];
  return [l.file, l.lat, l.lon];
}
const heading = (a: PanoNode, b: PanoNode) => {
  const r = Math.PI / 180, dLon = ((b[2] - a[2] + 540) % 360) - 180;
  return (Math.atan2(dLon * Math.cos(a[1] * r), b[1] - a[1]) / r + 360) % 360;
};
function reveal(game: Game, l: DemoLocation, g: Guess): RoundResult {
  const fact = l.cc === "CN" ? cnFact(l.province) : FACTS[l.cc];
  return {
    round: g.round,
    truth: { lat: l.lat, lon: l.lon, country: l.country, cc: l.cc, province: l.province, county: l.county },
    guess: g.lat === null ? null : { lat: g.lat, lon: g.lon! }, distance: g.distance, score: g.score, expected: g.expected, timeMs: g.timeMs, detail: g.detail,
    clue: { title: l.cc === "CN" ? l.province : l.country, tips: fact?.tips ?? ["观察文字、车牌、植被和道路标线来缩小范围"], plate: l.cc === "CN" ? cnFact(l.province)?.plate : undefined, drive: fact?.drive, script: fact?.script, climate: fact?.climate, href: l.cc === "CN" ? "/learn/cn" : `/learn/country/${l.cc}` },
    locationId: l.id, credit: { author: l.author, license: l.license, captured: l.captured, url: l.file.startsWith("local-demo:") ? "#/about" : `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(l.file)}` },
    average: l.plays ? Math.round(l.sumScore / l.plays) : null, plays: l.plays, scaleKm: game.dKm,
  };
}
function gameState(db: DB, game: Game, startClock = false): GameData {
  const done = guessesOf(db, game.id);
  const rules = game.rules;
  const index = done.length;
  let current: GameData["current"] = null;
  if (!game.done && index < game.rounds.length) {
    const rs = game.rounds[index];
    const l = location(db, rs.loc)!;
    const clockStarted = rs.startedAt ?? (startClock ? Date.now() : null);
    if (startClock && !rs.startedAt) { rs.startedAt = clockStarted!; write(db); }
    const path: PanoNode[] = [...[...l.prev].reverse(), [l.file, l.lat, l.lon] as PanoNode, ...l.next];
    const at = l.prev.length + rs.pos;
    const a = path[at], b = path[at + 1] ?? null, z = path[at - 1] ?? null;
    const limit = timeForRound(rules, index);
    current = { index, pos: rs.pos, steps: rs.steps, hints: rs.hints, canNext: rs.pos < l.next.length, canPrev: rs.pos > -l.prev.length, heading: b ? heading(a, b) : z ? heading(z, a) : null, limit, remaining: limit ? Math.max(0, limit * 1000 - (clockStarted ? Date.now() - clockStarted : 0)) : 0, radiusM: rules.survival ? survivalRadiusM(game.dKm, index) : null, ticket: "local-demo" };
  }
  return { id: game.id, kind: game.kind, modeId: game.modeId, rules, dKm: game.dKm, engine: game.engine, total: game.total, lives: game.lives, done: game.done, rounds: game.rounds.length, results: done.map((g) => reveal(game, location(db, g.locationId)!, g)), current };
}
function move(db: DB, game: Game, dir: number) {
  const index = guessesOf(db, game.id).length, rs = game.rounds[index], rules = game.rules;
  if (game.done || !rs) throw new Error("本局已结束");
  const l = location(db, rs.loc)!;
  if (dir === 0) rs.pos = rules.move === "forward" ? rs.pos : 0;
  else {
    if (!["free", "steps", "forward"].includes(rules.move)) throw new Error("本模式不可移动");
    if (rules.move === "forward" && dir < 0) throw new Error("单向公路：不能后退");
    if (rules.move === "steps" && rs.steps >= 3) throw new Error("步数已用完");
    const to = rs.pos + Math.sign(dir);
    if (to > l.next.length || to < -l.prev.length) throw new Error("这个方向没有更多画面了");
    rs.pos = to; rs.steps++;
  }
  write(db);
}
function hint(db: DB, game: Game): string[] {
  const index = guessesOf(db, game.id).length, rs = game.rounds[index], rules = game.rules;
  if (game.done || !rs || !rules.hints) throw new Error("本模式不提供提示");
  if (rs.hints >= 3) throw new Error("提示已用完");
  rs.hints++; write(db);
  const l = location(db, rs.loc)!, e = envOf(l.cc, l.province, l.lat);
  return [`位于${l.lat >= 0 ? "北" : "南"}半球 · ${CONTINENTS[l.continent] ?? l.continent}`, `车辆靠${e.drive === "L" ? "左" : "右"}行驶 · 主要文字：${e.script} · 气候：${e.climate}`, l.cc === "CN" ? `在中国 ${l.province}` : `国家是 ${l.country}`].slice(0, rs.hints);
}
function retrievability(stability: number, last: string) { return 1 / (1 + (Date.now() - new Date(last).getTime()) / 86_400_000 / (9 * Math.max(0.05, stability))); }
function hierarchyFor(truth: DemoLocation, guess: DemoLocation, lat: number, lon: number): { fraction: number; levels: LevelResult[] } {
  const sameCountry = truth.cc === guess.cc, sameProvince = sameCountry && truth.province === guess.province;
  const d = distanceM(truth, { lat, lon });
  const levels: LevelInput[] = [
    { key: "country", label: "国家", truthName: truth.country, guessName: guess.country, weight: truth.cc === "CN" ? 0.4 : 0.53, same: sameCountry, edgeM: sameCountry ? 0 : d, truthEdgeM: sameCountry ? 0 : d, diamM: 3_000_000 },
    { key: "province", label: truth.cc === "CN" ? "省级" : "一级行政区", truthName: truth.province || truth.country, guessName: guess.province || guess.country, weight: truth.cc === "CN" ? 0.35 : 0.47, same: sameProvince, edgeM: sameProvince ? 0 : d, truthEdgeM: sameProvince ? 0 : d, diamM: 500_000 },
  ];
  if (truth.cc === "CN" && truth.county) levels.push({ key: "county", label: "区县", truthName: truth.county, guessName: guess.county, weight: 0.25, same: truth.county === guess.county, edgeM: truth.county === guess.county ? 0 : d, truthEdgeM: truth.county === guess.county ? 0 : d, diamM: 100_000 });
  return hierarchyCredit(levels);
}

function submitGuess(db: DB, player: Player, game: Game, body: Record<string, unknown>) {
  const prior = guessesOf(db, game.id), index = prior.length;
  if (game.done) throw new Error("本局已结束");
  if (body.round !== index) throw new Error("这一轮已经提交过了");
  const rs = game.rounds[index], rules = game.rules;
  if (!rs) throw new Error("这一轮不存在");
  const l = location(db, rs.loc)!;
  // A round starts when its play view is opened, not while the previous
  // reveal is being read. Direct API submissions also get a fresh clock.
  const roundStarted = rs.startedAt ?? Date.now();
  if (!rs.startedAt) rs.startedAt = roundStarted;
  const timeMs = Math.min(3_600_000, Math.max(0, Date.now() - roundStarted));
  const limit = timeForRound(rules, index), late = limit > 0 && timeMs > limit * 1000 + 8000;
  const has = !late && Number.isFinite(body.lat) && Number.isFinite(body.lon) && Math.abs(Number(body.lat)) <= 90;
  const lat = has ? Number(body.lat) : null, lon = has ? ((((Number(body.lon) + 180) % 360) + 360) % 360) - 180 : null;
  const rho = Math.max(1, Math.min(2e7, Number(body.rho) || 2e6));
  let total = 0, distance = 2e7;
  let detail: Record<string, unknown> = { timeout: true };
  let y = 0;
  if (lat !== null && lon !== null) {
    const guess = distanceM(l, { lat, lon }) < 1000 ? l : demoLocate(lat, lon);
    distance = distanceM(l, { lat, lon });
    const hier = hierarchyFor(l, guess, lat, lon);
    const tEnv = envOf(l.cc, l.province, l.lat);
    const sim = envSimilarity(tEnv, envOf(guess.cc, guess.province, lat));
    const conf = confusable(l.cc, l.province, guess.cc, guess.province) && !(guess.cc === l.cc && guess.province === l.province);
    const out = score({ scheme: rules.scheme, dKm: game.dKm, distance, rho, circle: rules.circle, timeMs, medianMs: l.plays >= 3 ? l.sumTime / l.plays : 60_000, timed: limit > 0, hints: rs.hints, s2Fraction: hier.fraction, envSim: sim.sim, confusion: conf });
    total = out.total; y = out.kexp;
    detail = { ...out, rho, hierarchy: hier.levels, channels: sim.channels, envSim: sim.sim, confusion: conf, guessPlace: { country: guess.country, cc: guess.cc, province: guess.province, county: guess.county }, scheme: SCHEMES[rules.scheme].label, hints: rs.hints };
  }
  const expected = logistic(player.theta - l.difficulty) * 5000;
  const passed = !rules.survival || distance <= survivalRadiusM(game.dKm, index);
  if (rules.survival) detail.passed = passed;
  const g: Guess = { gameId: game.id, round: index, playerId: player.id, locationId: l.id, lat, lon, distance, score: total, expected, timeMs, detail, createdAt: new Date().toISOString() };
  db.guesses.push(g);
  const lives = game.lives - (passed ? 0 : 1);
  game.lives = lives; game.total += total; game.done = index + 1 >= game.rounds.length || lives <= 0;
  const e = expected / 5000, k = Math.max(0.08, 0.6 / (1 + player.answered / 20));
  player.theta = Math.max(-4, Math.min(4, player.theta + k * (y - e) * 1.6)); player.answered++;
  const stat = db.stats[String(l.id)] ?? { plays: 0, sumScore: 0, sumTime: 0, difficulty: l.difficulty, status: l.status };
  stat.plays++; stat.sumScore += total; stat.sumTime += timeMs; stat.difficulty = Math.max(-3, Math.min(3, stat.difficulty - 0.08 * (y - e))); db.stats[String(l.id)] = stat;
  const region = regionKey(l), gp = detail.guessPlace as { cc: string; province: string } | undefined;
  const hit = !!gp && regionKey(gp as DemoLocation) === region;
  const prev = db.memory.find((m) => m.playerId === player.id && m.region === region);
  const stability = prev ? (hit ? prev.stability * (2 + (1 - retrievability(prev.stability, prev.last)) * 3) : Math.max(0.1, prev.stability * 0.4)) : hit ? 1.5 : 0.15;
  if (prev) { prev.stability = stability; prev.reps++; prev.hits += hit ? 1 : 0; prev.last = new Date().toISOString(); }
  else db.memory.push({ playerId: player.id, region, stability, reps: 1, hits: hit ? 1 : 0, last: new Date().toISOString() });
  write(db);
  return { lives, done: game.done };
}
async function atlas(db: DB, player?: Player) {
  if (!player) return { type: "FeatureCollection", features: [], regions: [] };
  const rows = db.guesses.filter((g) => g.playerId === player.id);
  const groups = new Map<string, { cc: string; name: string; n: number; hits: number }>();
  for (const g of rows) {
    const l = location(db, g.locationId); if (!l) continue;
    const key = regionKey(l), gp = g.detail.guessPlace as { cc?: string; province?: string } | undefined;
    const hit = gp?.cc === l.cc && (l.cc !== "CN" || gp.province === l.province);
    const old = groups.get(key) ?? { cc: l.cc, name: l.cc === "CN" ? l.province : l.country, n: 0, hits: 0 };
    old.n++; old.hits += hit ? 1 : 0; groups.set(key, old);
  }
  const regions = [...groups.values()].map((r) => ({ ...r, stars: masteryStars(r.hits, r.n) }));
  const admin = await loadAdminGeo();
  const features = admin ? [...groups.values()].flatMap((r) => adminFeatures(admin, r.cc, r.cc === "CN" ? r.name : "").map((f) => ({
    ...f,
    properties: { ...f.properties, name: r.name, stars: masteryStars(r.hits, r.n), n: r.n, hits: r.hits },
  }))) : [];
  return { type: "FeatureCollection", features, regions };
}

export async function localFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const url = new URL(path, "https://worldseek.local"), db = read(), token = tokenOf(init), player = currentPlayer(db, token);
  const method = init.method ?? "GET", route = url.pathname.replace(/\/$/, "");
  try {
    if (route === "/api/health") return json({ ok: true, mode: "local-demo", bank: { world: 5000, cn: 5000, total: 10000 } });
    if (route === "/api/bank") {
      const demo = demoBank(), world = demo.filter((l) => l.pool === "world"), cn = demo.filter((l) => l.pool === "cn");
      return json({ world: world.length, cn: cn.length, total: demo.length, mode: "local-demo", countries: new Set(world.map((l) => l.cc)).size, provinces: new Set(cn.map((l) => l.province)).size });
    }
    if (route === "/api/me") {
      if (method === "DELETE") {
        if (player) { db.guesses = db.guesses.filter((g) => g.playerId !== player.id); db.games = db.games.filter((g) => g.playerId !== player.id); db.memory = db.memory.filter((m) => m.playerId !== player.id); db.reports = db.reports.filter((r) => r.playerId !== player.id); db.players = db.players.filter((p) => p.id !== player.id); setToken(null); write(db); }
        return json({ ok: true });
      }
      if (method === "POST") {
        const body = await bodyOf(init);
        if (body.code) {
          const found = db.players.find((p) => p.token === String(body.code).trim());
          if (!found) return error("恢复码无效", 404);
          setToken(found.token);
          return json({ ok: true, token: found.token, player: { name: found.name, sr: Math.round(1500 + 300 * found.theta), answered: found.answered, code: found.token } });
        }
        const p = ensurePlayer(db, token), name = String(body.name ?? "").replace(/\s+/g, " ").trim().slice(0, 16);
        if (name && name.length < 2) return error("昵称至少 2 个字符");
        if (name) p.name = name;
        write(db); return json({ ok: true, token: p.token, player: { name: p.name, sr: Math.round(1500 + 300 * p.theta), answered: p.answered, code: p.token } });
      }
      if (!player) return json({ player: null });
      if (url.searchParams.get("export")) {
        const ownGuesses = db.guesses.filter((g) => g.playerId === player.id);
        const history = ownGuesses.map((g) => { const l = location(db, g.locationId); const game = db.games.find((x) => x.id === g.gameId); return { g, cc: l?.cc ?? "", country: l?.country ?? "", province: l?.province ?? "", continent: l?.continent ?? "", lat: l?.lat ?? 0, lon: l?.lon ?? 0, move: game?.rules.move ?? "free" }; });
        return json({ player: { name: player.name, sr: Math.round(1500 + 300 * player.theta), answered: player.answered, code: player.token }, games: db.games.filter((g) => g.playerId === player.id), guesses: ownGuesses, history, memory: db.memory.filter((m) => m.playerId === player.id) });
      }
      return json({ player: { name: player.name, sr: Math.round(1500 + 300 * player.theta), answered: player.answered, code: player.token } });
    }
    if (route === "/api/leaderboard") {
      const rows = db.players.filter((p) => p.answered >= 10).sort((a, b) => b.theta - a.theta).slice(0, 20).map((p) => ({ id: p.id, name: p.name, v: String(Math.round(1500 + 300 * p.theta)) }));
      return json({ rows, me: player?.id });
    }
    if (route === "/api/game" && method === "POST") {
      const p = ensurePlayer(db, token); write(db); return json({ id: startGame(db, p, await bodyOf(init)), token: p.token });
    }
    if (route.startsWith("/api/game/")) {
      if (!player) return error("身份已失效", 401);
      const id = route.slice("/api/game/".length), g = gameById(db, id, player);
      if (!g) return error("对局不存在或不属于当前设备", 404);
      if (method === "GET") {
        const root = g.modeId.startsWith("vs:") ? g.modeId.slice(3) : g.id;
        const rivals = g.done ? db.games.filter((x) => x.done && x.id !== g.id && (x.id === root || x.modeId === `vs:${root}`)).map((x) => ({ id: x.id, name: db.players.find((p) => p.id === x.playerId)?.name ?? "旅人", total: x.total })) : [];
        return json({ ...gameState(db, g, url.searchParams.get("start") === "1"), rivals });
      }
      const body = await bodyOf(init);
      if (body.action === "move") { move(db, g, Number(body.dir) || 0); return json(gameState(db, g)); }
      if (body.action === "hint") return json({ hints: hint(db, g) });
      if (body.action === "guess") { if (!player) return error("身份已失效", 401); submitGuess(db, player, g, body); return json(gameState(db, g)); }
      return error("未知操作");
    }
    if (route === "/api/report" && method === "POST") {
      if (!player) return error("无法举报", 401);
      const body = await bodyOf(init), id = Number(body.locationId);
      if (!Number.isInteger(id) || id <= 0) return error("题目编号无效");
      if (!db.guesses.some((g) => g.playerId === player.id && g.locationId === id)) return error("只能举报自己答过的题", 403);
      if (!db.reports.some((r) => r.playerId === player.id && r.locationId === id)) db.reports.push({ playerId: player.id, locationId: id, reason: String(body.reason ?? "其他").slice(0, 100), createdAt: new Date().toISOString() });
      const n = db.reports.filter((r) => r.locationId === id).length, stat = db.stats[String(id)];
      if (n >= 3) db.stats[String(id)] = { ...(stat ?? { plays: 0, sumScore: 0, sumTime: 0, difficulty: 0 }), status: "paused" };
      write(db); return json({ ok: true });
    }
    if (route === "/api/sim") {
      const n = (k: string) => { const value = url.searchParams.get(k); return value === null || value.trim() === "" ? NaN : Number(value); }, t = { lat: n("tlat"), lon: n("tlon") }, g = { lat: n("glat"), lon: n("glon") };
      if (![t.lat, t.lon, g.lat, g.lon].every(Number.isFinite) || Math.abs(t.lat) > 90 || Math.abs(g.lat) > 90 || Math.abs(t.lon) > 180 || Math.abs(g.lon) > 180) return error("坐标无效");
      const tp = demoLocate(t.lat, t.lon), gp = demoLocate(g.lat, g.lon), h = hierarchyFor(tp, gp, g.lat, g.lon), sim = envSimilarity(envOf(tp.cc, tp.province, t.lat), envOf(gp.cc, gp.province, g.lat));
      const place = (l: DemoLocation) => ({ cc: l.cc, country: l.country, continent: l.continent, a1: "", province: l.province, a3: "", county: l.county });
      return json({ distance: distanceM(t, g), truth: place(tp), guess: place(gp), s2Fraction: h.fraction, levels: h.levels, envSim: sim.sim, channels: sim.channels, confusion: confusable(tp.cc, tp.province, gp.cc, gp.province) });
    }
    if (route === "/api/atlas") return json(await atlas(db, player));
    if (route === "/api/admin") {
      const key = new Headers(init.headers).get("x-admin-key");
      if (!key) return error("请填写本地演示管理密钥", 403);
      if (method === "POST") {
        const body = await bodyOf(init), status = String(body.status), id = Number(body.id), l = location(db, id);
        if (!["live", "rejected", "paused"].includes(status)) return error("状态无效");
        if (!l) return error("题目不存在", 404);
        const stat = db.stats[String(id)] ?? { plays: l.plays, sumScore: l.sumScore, sumTime: l.sumTime, difficulty: l.difficulty, status: l.status };
        stat.status = status as LocationStat["status"];
        db.stats[String(id)] = stat;
        write(db);
        return json({ ok: true });
      }
      const all = locations(db), queue = all.filter((l) => l.status !== "live" || !db.stats[String(l.id)]).slice(0, 30);
      const counts = new Map<string, { pool: string; status: string; n: number; reviewed: number }>();
      for (const l of all) {
        const key = `${l.pool}:${l.status}`, stat = counts.get(key) ?? { pool: l.pool, status: l.status, n: 0, reviewed: 0 };
        stat.n++; if (db.stats[String(l.id)]) stat.reviewed++; counts.set(key, stat);
      }
      return json({ queue: queue.map((l) => ({ ...l, reportCount: db.reports.filter((r) => r.locationId === l.id).length })), stats: [...counts.values()], mode: "local-demo" });
    }
    return error("Unknown local API route", 404);
  } catch (e) { return error(e instanceof Error ? e.message : "本地演示请求失败", e instanceof Error && e.message.includes("409") ? 409 : 400); }
}
