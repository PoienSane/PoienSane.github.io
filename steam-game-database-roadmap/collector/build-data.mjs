// PlayPulse 数据构建：从 Steam 公开接口抓取全量游戏目录（无需任何 Key），输出静态分片。
// 用法：node collector/build-data.mjs            （全量）
//       LIMIT=3000 node collector/build-data.mjs （快速试跑）
import { mkdir, writeFile, rm, rename } from "node:fs/promises";

const OUT = "public/data.tmp";
const FINAL = "public/data";
const LIMIT = Number(process.env.LIMIT || 0);
const CORE_SIZE = 8000;
const SHARD_SIZE = 25000;
const DETAIL_COUNT = Number(process.env.DETAILS || 600);
const PLAYER_COUNT = Number(process.env.PLAYERS || 3000);
const API = "https://api.steampowered.com";
const STORE = "https://store.steampowered.com";
const ctx = { language: "schinese", country_code: "CN" };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function getJSON(url, tries = 5) {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(45000) });
      if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status}`), { status: r.status });
      return await r.json();
    } catch (e) {
      if (i >= tries - 1 || e.status === 404) throw e;
      await sleep(e.status === 429 ? 15000 * (i + 1) : 1000 * 2 ** i);
    }
  }
}
async function pool(items, n, fn) {
  let i = 0;
  await Promise.all(
    Array.from({ length: n }, async () => {
      while (i < items.length) {
        const k = i++;
        await fn(items[k], k);
      }
    }),
  );
}
const input = (o) => encodeURIComponent(JSON.stringify(o));
const chunk = (a, n) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, (i + 1) * n));
const write = (name, data) => writeFile(`${OUT}/${name}`, JSON.stringify(data));

// ---------- 目录 ----------
const query = (start, cc = "CN") =>
  getJSON(
    `${API}/IStoreQueryService/Query/v1/?input_json=${input({
      query: { start, count: 1000, sort: 12, filters: { type_filters: { include_games: true } } },
      context: { ...ctx, country_code: cc },
      data_request: {
        include_reviews: true,
        include_release: true,
        include_platforms: true,
        include_tag_count: 5,
        include_assets: true,
        include_supported_languages: true,
      },
    })}`,
  ).then((j) => j.response);

const headerKey = (a) => {
  const h = a?.header;
  return !h || h === "header.jpg" ? "" : h;
};

function toRow(s) {
  const d = s.content_descriptorids || [];
  if (d.includes(3) || d.includes(4) || !s.appid || !s.name) return null; // 过滤成人内容
  const rv = s.reviews?.summary_filtered;
  const cn = s.reviews?.summary_language_specific;
  const rel = s.release || {};
  const po = s.best_purchase_option;
  const p = s.platforms || {};
  const sc = (s.supported_languages || []).find((l) => l.elanguage === 6);
  const free = !!s.is_free;
  const coming = !!rel.is_coming_soon;
  const ts = rel.original_release_date || rel.steam_release_date || 0;
  let flags = 0;
  if (p.windows) flags |= 1;
  if (p.mac) flags |= 2;
  if (p.steamos_linux || p.linux) flags |= 4;
  if (sc?.supported || sc?.subtitles) flags |= 8;
  if (sc?.full_audio) flags |= 16;
  if (free) flags |= 32;
  if (coming) flags |= 64;
  flags |= (p.steam_deck_compat_category || 0) << 7; // 7-8 位
  if (p.vr_support?.vrhmd) flags |= 512;
  if (s.categories?.controller_categoryids?.includes(28)) flags |= 1024;
  const disc = po?.discount_pct || 0;
  return [
    s.appid,
    s.name,
    ts ? Math.floor(ts / 86400) : 0,
    rv?.review_count ? rv.percent_positive : -1,
    rv?.review_count || 0,
    free ? 0 : po?.final_price_in_cents != null ? Number(po.final_price_in_cents) : -1,
    disc ? Number(po.original_price_in_cents || 0) : 0,
    disc,
    disc ? po.active_discounts?.[0]?.discount_end_date || 0 : 0,
    s.tagids?.slice(0, 5) || [],
    flags,
    headerKey(s.assets),
    cn?.review_count ? cn.percent_positive : -1,
    cn?.review_count || 0,
    -1, // 当前在线
    s.assets?.community_icon || "",
  ];
}

async function catalog() {
  const rows = new Map();
  const first = await query(0);
  const total = LIMIT ? Math.min(LIMIT, first.metadata.total_matching_records) : first.metadata.total_matching_records;
  console.log("目录总数", first.metadata.total_matching_records);
  const add = (r) => r.store_items?.forEach((s) => { const row = toRow(s); if (row) rows.set(row[0], row); });
  add(first);
  const starts = [];
  for (let s = 1000; s < total; s += 1000) starts.push(s);
  let done = 1, failed = 0;
  await pool(starts, 5, async (s) => {
    try { add(await query(s)); } catch (e) { failed++; console.warn("分页失败", s, e.message); }
    if (++done % 25 === 0) console.log(`  ${done}/${starts.length + 1} 页，${rows.size} 款`);
  });
  if (failed > starts.length * 0.05) throw new Error("失败页过多，保留旧数据");
  // 第二遍用美区目录补齐国区未发售的游戏（价格记为不可购买）
  const before = rows.size;
  const us = await query(0, "US");
  const usTotal = LIMIT ? Math.min(LIMIT, us.metadata.total_matching_records) : us.metadata.total_matching_records;
  const addUS = (r) => r.store_items?.forEach((s) => { if (!rows.has(s.appid)) addRestricted(rows, s); });
  addUS(us);
  const usStarts = [];
  for (let s = 1000; s < usTotal; s += 1000) usStarts.push(s);
  await pool(usStarts, 5, async (s) => {
    try { addUS(await query(s, "US")); } catch (e) { console.warn("美区分页失败", s, e.message); }
  });
  console.log("国区未发售补充", rows.size - before);
  return rows;
}

function addRestricted(rows, s) {
  const r = toRow(s);
  if (!r) return;
  if (!(r[10] & 32)) { r[5] = -1; r[6] = 0; r[7] = 0; r[8] = 0; }
  rows.set(r[0], r);
}

// ---------- 主流程 ----------
await rm(OUT, { recursive: true, force: true });
await mkdir(`${OUT}/d`, { recursive: true });
const t0 = Date.now();

const tagList = await getJSON(`${STORE}/tagdata/populartags/schinese`);
const rows = await catalog();
console.log("目录完成", rows.size);

const [conc, most] = await Promise.all([
  getJSON(`${API}/ISteamChartsService/GetGamesByConcurrentPlayers/v1/`),
  getJSON(`${API}/ISteamChartsService/GetMostPlayedGames/v1/`),
]);
const chartIds = [...new Set([...conc.response.ranks, ...most.response.ranks].map((r) => r.appid))];

// 榜单里但目录缺失的补齐
const missing = chartIds.filter((id) => !rows.has(id));
if (missing.length) {
  const j = await getJSON(
    `${API}/IStoreBrowseService/GetItems/v1/?input_json=${input({
      ids: missing.map((appid) => ({ appid })),
      context: { ...ctx, country_code: "US" },
      data_request: { include_reviews: true, include_release: true, include_platforms: true, include_tag_count: 5, include_assets: true, include_supported_languages: true },
    })}`,
  );
  j.response.store_items?.forEach((s) => { if (s.type === 0) addRestricted(rows, s); });
}

const byPop = [...rows.values()].sort((a, b) => b[4] - a[4] || b[2] - a[2]);

// 当前在线人数
const playerIds = [...new Set([...chartIds, ...byPop.slice(0, PLAYER_COUNT).map((r) => r[0])])].filter((id) => rows.has(id));
let got = 0;
await pool(playerIds, 12, async (id) => {
  try {
    const j = await getJSON(`${API}/ISteamUserStats/GetNumberOfCurrentPlayers/v1/?appid=${id}`, 2);
    if (j.response?.result === 1) { rows.get(id)[14] = j.response.player_count; got++; }
  } catch { /* 部分应用不提供 */ }
});
console.log("在线人数", got);

// 全站在线
let site = { online: 0, ingame: 0, series: [] };
try {
  const [now, hist] = await Promise.all([
    getJSON("https://www.valvesoftware.com/en/about/stats"),
    getJSON(`${STORE}/stats/userdata.json`),
  ]);
  const num = (s) => Number(String(s || 0).replace(/,/g, ""));
  site = { online: num(now.users_online), ingame: num(now.users_ingame), series: hist[0].data.map(([t, v]) => [Math.floor(t / 1000), v]) };
} catch (e) { console.warn("全站在线获取失败", e.message); }

// 热门游戏详情（简介、截图、评价历史、新闻、成就）
const detailIds = [...new Set([...chartIds, ...byPop.slice(0, DETAIL_COUNT).map((r) => r[0])])].filter((id) => rows.has(id));
const info = new Map();
for (const [ids, cc] of [...chunk(detailIds, 40).map((c) => [c, "CN"]), [null, "US"]]) {
  const want = ids || detailIds.filter((id) => !info.get(id)?.basic_info);
  if (!want.length) continue;
  try {
    const j = await getJSON(
      `${API}/IStoreBrowseService/GetItems/v1/?input_json=${input({
        ids: want.slice(0, 80).map((appid) => ({ appid })),
        context: { ...ctx, country_code: cc },
        data_request: { include_basic_info: true, include_screenshots: true, include_supported_languages: true, include_assets: true },
      })}`,
    );
    j.response.store_items?.forEach((s) => info.set(s.appid, s));
  } catch (e) { console.warn("详情批次失败", e.message); }
}
const trends = {};
let dn = 0;
await pool(detailIds, 6, async (id) => {
  const s = info.get(id) || {};
  const [hist, news, ach] = await Promise.all([
    getJSON(`${STORE}/appreviewhistogram/${id}?l=schinese`, 3).catch(() => null),
    getJSON(`${API}/ISteamNews/GetNewsForApp/v2/?appid=${id}&count=12&maxlength=180&feeds=steam_community_announcements`, 3).catch(() => null),
    getJSON(`${API}/ISteamUserStats/GetGlobalAchievementPercentagesForApp/v2/?gameid=${id}`, 2).catch(() => null),
  ]);
  const rollups = (hist?.results?.rollups || []).map((r) => [r.date, r.recommendations_up, r.recommendations_down]);
  trends[id] = rollups.slice(-13, -1).map((r) => r[1] + r[2]);
  const b = s.basic_info || {};
  await write(`d/${id}.json`, {
    desc: b.short_description || "",
    dev: (b.developers || []).map((x) => x.name),
    pub: (b.publishers || []).map((x) => x.name),
    shots: (s.screenshots?.all_ages_screenshots || []).slice(0, 8).map((x) => x.filename),
    langs: (s.supported_languages || []).filter((l) => l.elanguage >= 0).map((l) => [l.elanguage, l.supported ? 1 : 0, l.full_audio ? 1 : 0, l.subtitles ? 1 : 0]),
    hero: s.assets?.library_hero || "",
    hist: rollups,
    news: (news?.appnews?.newsitems || []).map((n) => [n.date, n.title, n.url]),
    ach: (ach?.achievementpercentages?.achievements || []).map((a) => Math.round(Number(a.percent) * 10) / 10),
  });
  if (++dn % 100 === 0) console.log("  详情", dn, "/", detailIds.length);
});

// ---------- 输出 ----------
const now = Math.floor(Date.now() / 1000);
const today = Math.floor(now / 86400);
const coreSet = new Set([
  ...chartIds,
  ...byPop.slice(0, CORE_SIZE).map((r) => r[0]),
  ...byPop.filter((r) => r[2] > today - 90 && r[4] >= 10).map((r) => r[0]),
]);
const core = byPop.filter((r) => coreSet.has(r[0]));
const rest = byPop.filter((r) => !coreSet.has(r[0])).map((r) => { const c = r.slice(); c[15] = ""; return c; });
const shards = chunk(rest, SHARD_SIZE);
await write("core.json", core);
for (let i = 0; i < shards.length; i++) await write(`shard-${i}.json`, shards[i]);

// 发售分布（全库）
const calendar = {};
for (const r of byPop) if (r[2] > today - 366 && r[2] <= today && !(r[10] & 64)) calendar[r[2]] = (calendar[r[2]] || 0) + 1;
const yearly = {};
for (const r of byPop) if (r[2] && !(r[10] & 64)) { const y = new Date(r[2] * 86400000).getUTCFullYear(); yearly[y] = (yearly[y] || 0) + 1; }

const used = new Set();
byPop.forEach((r) => r[9].forEach((t) => used.add(t)));
const meta = {
  updatedAt: now,
  total: byPop.length,
  onSale: byPop.filter((r) => r[7] > 0).length,
  free: byPop.filter((r) => r[10] & 32).length,
  cn: byPop.filter((r) => r[10] & 8).length,
  coreCount: core.length,
  shards: shards.map((s) => s.length),
  tags: Object.fromEntries(tagList.filter((t) => used.has(t.tagid)).map((t) => [t.tagid, t.name])),
  concurrent: conc.response.ranks.map((r) => [r.appid, r.concurrent_in_game, r.peak_in_game]),
  mostPlayed: most.response.ranks.map((r) => [r.appid, r.rank, r.last_week_rank, r.peak_in_game]),
  site,
  calendar,
  yearly,
  trends,
};
await write("meta.json", meta);

// 打包内置的种子数据（数据文件加载失败时兜底）
const seedIds = new Set([...chartIds, ...byPop.slice(0, 150).map((r) => r[0])]);
await mkdir("src/data", { recursive: true });
await writeFile(
  "src/data/seed.json",
  JSON.stringify({
    meta: { ...meta, shards: [], trends: Object.fromEntries(Object.entries(trends).filter(([k]) => seedIds.has(+k))) },
    rows: core.filter((r) => seedIds.has(r[0])),
  }),
);
await rm(FINAL, { recursive: true, force: true });
await rename(OUT, FINAL);
console.log(`完成：${byPop.length} 款，core ${core.length}，分片 ${shards.length}，用时 ${Math.round((Date.now() - t0) / 1000)}s`);
