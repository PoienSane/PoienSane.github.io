// PlayPulse 历史记录累积器：每次采集后运行，把“本次快照”并进长期记录。
// 用法：node collector/history.mjs [data 目录，默认 public/data]
// 产物（都在 data 目录内，靠 Actions 缓存跨次保留，不提交 git）：
//   records.json            每款游戏的 观测峰值在线 / 记录最低价（列表角标与排行用）
//   history/<appid%256>.json.gz   逐日在线峰值 + 价格变动点（详情页曲线用）
// 口径：只记录本站实际观测到的值，绝不推算或补造；since = 记录起始时间。
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { gunzipSync, gzipSync } from "node:zlib";

const DIR = process.argv[2] || "public/data";
const BUCKETS = 256;
const KEEP_DAYS = 400;
// 缓存丢失时从线上站点接回已有记录，避免累积归零；设为空字符串可关闭
const SEED = process.env.HISTORY_SEED ?? "https://poiensane.github.io/playpulse/data/";
const SUPA_URL = process.env.SUPABASE_URL ?? "https://uvtjqjupolxopneaeftd.supabase.co";
const SUPA_KEY = process.env.SUPABASE_PUBLISHABLE_KEY ?? "sb_publishable_mLD2VlvRwavz_ti5yEXCyA_pIcN5ZyP";

const readJSON = async (name) => JSON.parse(await readFile(`${DIR}/${name}`, "utf8"));
const readGz = async (name) => {
  try { return JSON.parse(gunzipSync(await readFile(`${DIR}/${name}`))); } catch { return {}; }
};

const meta = await readJSON("meta.json");
const rows = await readJSON("core.json");
for (let i = 0; i < meta.shards.length; i++) rows.push(...(await readJSON(`shard-${i}.json`)));

async function remote(name) {
  const r = await fetch(SEED + name, { signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const buf = Buffer.from(await r.arrayBuffer());
  return JSON.parse(buf[0] === 0x1f && buf[1] === 0x8b ? gunzipSync(buf) : buf);
}

let records = null, seeded = false;
try { records = await readJSON("records.json"); } catch {
  if (SEED) {
    try { records = await remote("records.json"); seeded = true; console.log("已从线上站点接回历史记录"); } catch { /* 首次启用 */ }
  }
}
records ??= { since: meta.updatedAt, at: 0, peaks: {}, lows: {} };

const buckets = [];
for (let b = 0; b < BUCKETS; b += 16) {
  buckets.push(...(await Promise.all(Array.from({ length: 16 }, async (_, k) => {
    const name = `history/${b + k}.json.gz`;
    // 记录是从线上接回的，分桶也要一起接回；任何一桶失败都中止，宁可本次不更新也不能用残缺数据覆盖
    return seeded ? remote(name) : readGz(name);
  }))));
}
const entry = (id) => (buckets[id % BUCKETS][id] ??= { p: [], c: [] });

/** 记一次在线观测：同一天只留最大值 */
function seePlayers(id, players, ts) {
  if (!(players > 0)) return;
  const day = Math.floor(ts / 86400);
  const e = entry(id);
  const hit = e.p.find((x) => x[0] === day);
  if (hit) hit[1] = Math.max(hit[1], players);
  else { e.p.push([day, players]); e.p.sort((a, b) => a[0] - b[0]); }
  const peak = records.peaks[id];
  if (!peak || players > peak[0]) records.peaks[id] = [players, ts];
}

/** 记一次价格观测：只在价格变化时追加；lows = [最低价分, 首次出现日, 当时折扣, 是否见过更高价] */
function seePrice(id, price, discount, ts) {
  if (!(price > 0)) return;
  const day = Math.floor(ts / 86400);
  const e = entry(id);
  // 按时间插入，保证回填的旧数据不会打乱顺序
  let i = e.c.length;
  while (i > 0 && e.c[i - 1][0] > day) i--;
  const prev = e.c[i - 1];
  if (prev && prev[0] === day) { prev[1] = price; prev[2] = discount; }
  else if (!prev || prev[1] !== price) e.c.splice(i, 0, [day, price, discount]);
  const low = records.lows[id];
  if (!low) records.lows[id] = [price, day, discount, 0];
  else if (price < low[0]) records.lows[id] = [price, day, discount, 1];
  else if (price > low[0]) low[3] = 1;
  else if (day < low[1]) { low[1] = day; low[2] = discount; } // 同价但更早（回填的数据）
}

// 1) 本次快照
const ts = meta.updatedAt;
let seenPlayers = 0, seenPrices = 0;
for (const r of rows) {
  const [id, , , , , price, , discount] = r;
  const players = r[14];
  if (players > 0) { seePlayers(id, players, ts); seenPlayers++; }
  // 价格只追踪“打过折或已有记录”的游戏：全库 20 万款绝大多数永远不变价
  if (price > 0 && (discount > 0 || records.lows[id])) { seePrice(id, price, discount, ts); seenPrices++; }
}
// 官方当前在线榜带 24h 峰值，比单点采样更接近真实峰值
for (const [id, , peak] of meta.concurrent ?? []) seePlayers(id, peak, ts);

// 2) 合并 Supabase 里更密的采样（分钟级在线、价格变动）；不可用时静默跳过
async function supa(path) {
  const out = [];
  for (let from = 0; from < 100_000; from += 1000) {
    const r = await fetch(`${SUPA_URL}/rest/v1/${path}`, {
      headers: { apikey: SUPA_KEY, Range: `${from}-${from + 999}` },
      signal: AbortSignal.timeout(30000),
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const page = await r.json();
    out.push(...page);
    if (page.length < 1000) break;
  }
  return out;
}
const sec = (s) => Math.floor(Date.parse(s) / 1000);
if (SUPA_URL && SUPA_KEY) {
  try {
    const daily = await supa("pp_player_daily?select=appid,day,peak&order=day.asc,appid.asc");
    for (const r of daily) seePlayers(r.appid, r.peak, sec(r.day));
    const prices = await supa("pp_price_history?select=appid,ts,price,discount&order=ts.asc,appid.asc");
    for (const r of prices) seePrice(r.appid, r.price, r.discount, sec(r.ts));
    if (daily.length) records.since = Math.min(records.since, sec(daily[0].day));
    if (prices.length) records.since = Math.min(records.since, sec(prices[0].ts));
    console.log(`并入 Supabase：日峰值 ${daily.length} 条，价格变动 ${prices.length} 条`);
  } catch (e) {
    console.warn("Supabase 历史不可用（跳过）：", e.message);
  }
}

// 3) 落盘
records.at = ts;
const cutoff = Math.floor(ts / 86400) - KEEP_DAYS;
await mkdir(`${DIR}/history`, { recursive: true });
for (let b = 0; b < BUCKETS; b++) {
  for (const e of Object.values(buckets[b])) {
    e.p = e.p.filter((x) => x[0] >= cutoff);
    // 回填旧数据后可能出现“价格没变却有两条”，只保留最早的那个变动点
    e.c = e.c.filter((x, i) => i === 0 || e.c[i - 1][1] !== x[1]);
  }
  await writeFile(`${DIR}/history/${b}.json.gz`, gzipSync(JSON.stringify(buckets[b]), { level: 9 }));
}
await writeFile(`${DIR}/records.json`, JSON.stringify(records));
console.log(`记录更新：在线 ${seenPlayers} 款，价格 ${seenPrices} 款；峰值库 ${Object.keys(records.peaks).length}，低价库 ${Object.keys(records.lows).length}`);
