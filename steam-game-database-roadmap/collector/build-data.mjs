// PlayPulse 数据构建：从 Steam 公开接口抓取全量游戏目录（无需任何 Key），输出静态分片。
// 用法：node collector/build-data.mjs            （全量）
//       LIMIT=3000 node collector/build-data.mjs （快速试跑）
import { mkdir, writeFile, readFile, rm, rename } from "node:fs/promises";

const OUT = "public/data.tmp";
const FINAL = "public/data";
const LIMIT = Number(process.env.LIMIT || 0);
const CORE_SIZE = 15000;
const SHARD_SIZE = 25000;
// 详情覆盖：标准档（简介/截图/语言，批量接口）约 DETAIL_COUNT 款；精细档（评价历史/公告/成就，逐款接口）约 RICH_COUNT 款。
const DETAIL_COUNT = Number(process.env.DETAILS || 4000);
const RICH_COUNT = Number(process.env.RICH_DETAILS || 900);
const PLAYER_COUNT = Number(process.env.PLAYERS || 8000);
const API = "https://api.steampowered.com";
const STORE = "https://store.steampowered.com";
const ctx = { language: "schinese", country_code: "CN" };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function getJSON(url, tries = 5) {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(45000) });
      if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status}`), { status: r.status, retryAfter: r.headers.get("retry-after") });
      return await r.json();
    } catch (e) {
      // Respect Steam throttling; retry transient network/5xx errors with bounded backoff,
      // but fail immediately for permanent client errors instead of wasting the crawl window.
      if (i >= tries - 1 || [400, 401, 403, 404, 422].includes(e.status)) throw e;
      const retrySeconds = Number(e.retryAfter);
      const wait = e.status === 429 && Number.isFinite(retrySeconds) && retrySeconds > 0
        ? Math.min(retrySeconds * 1000, 60000)
        : e.status === 429 ? Math.min(15000 * (i + 1), 60000) : Math.min(1000 * 2 ** i, 16000);
      await sleep(wait);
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

// Steam 内容分级描述符：1 = 少量裸露/性内容，3 = 仅限成人的性内容，4 = 频繁裸露/性内容，5 = 成人内容
// 现在不再过滤，只在 flags 里标记（2048 = 成人内容），前端可标 18+ 并按需隐藏。
const ADULT_BIT = 2048;

function toRow(s) {
  const d = s.content_descriptorids || [];
  if (!s.appid || !s.name) return null;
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
  if (d.includes(3) || d.includes(4)) flags |= ADULT_BIT;
  const disc = po?.discount_pct || 0;
  const pctOf = (o) => (o?.review_count && o.percent_positive != null ? o.percent_positive : -1);
  return [
    s.appid,
    s.name,
    ts ? Math.floor(ts / 86400) : 0,
    pctOf(rv),
    rv?.review_count || 0,
    free ? 0 : po?.final_price_in_cents != null ? Number(po.final_price_in_cents) : -1,
    disc ? Number(po.original_price_in_cents || po.final_price_in_cents || 0) : 0,
    disc,
    disc ? po.active_discounts?.[0]?.discount_end_date || 0 : 0,
    s.tagids?.slice(0, 5) || [],
    flags,
    headerKey(s.assets),
    pctOf(cn),
    cn?.review_count || 0,
    -1, // 当前在线
    s.assets?.community_icon || "",
  ];
}

async function catalog() {
  const rows = new Map();
  const first = await query(0);
  const reportedTotal = Number(first?.metadata?.total_matching_records);
  if (!Number.isFinite(reportedTotal) || reportedTotal <= 0 || !Array.isArray(first?.store_items) || !first.store_items.length) {
    throw new Error("Steam 目录首批响应无效，停止采集并保留现有数据");
  }
  const total = LIMIT ? Math.min(LIMIT, reportedTotal) : reportedTotal;
  console.log("目录总数", first.metadata.total_matching_records);
  const add = (r) => r.store_items?.forEach((s) => { const row = toRow(s); if (row) rows.set(row[0], row); });
  add(first);
  const starts = [];
  for (let s = 1000; s < total; s += 1000) starts.push(s);
  let done = 1, failed = 0;
  await pool(starts, 8, async (s) => {
    try {
      const page = await query(s);
      if (!Array.isArray(page?.store_items) || !page.store_items.length) throw new Error("响应缺少 store_items");
      add(page);
    } catch (e) { failed++; console.warn("分页失败", s, e.message); }
    if (++done % 25 === 0) console.log(`  ${done}/${starts.length + 1} 页，${rows.size} 款`);
  });
  // A partial catalog is more harmful than a failed run: retries have already happened in getJSON.
  // Reject the snapshot when more than one percent of the directory pages remain missing.
  if (failed > Math.max(0, Math.floor(starts.length * 0.01))) throw new Error(`目录分页失败 ${failed}/${starts.length}，拒绝发布不完整数据`);
  // 再用美区、日本区目录补齐国区未发售的游戏（价格记为不可购买）：Steam 商店按地区上架，
  // 只采国区会漏掉在美/日上架但国区不可见的游戏。补充只新增表中没有的 AppID，单区失败不影响主目录。
  for (const cc of ["US", "JP"]) {
    const before = rows.size;
    try {
      const firstCC = await query(0, cc);
      const ccTotal = LIMIT ? Math.min(LIMIT, firstCC.metadata.total_matching_records) : firstCC.metadata.total_matching_records;
      const addCC = (r) => r.store_items?.forEach((s) => { if (!rows.has(s.appid)) addRestricted(rows, s); });
      addCC(firstCC);
      const ccStarts = [];
      for (let s = 1000; s < ccTotal; s += 1000) ccStarts.push(s);
      await pool(ccStarts, 8, async (s) => {
        try { addCC(await query(s, cc)); } catch (e) { console.warn(`${cc} 分页失败`, s, e.message); }
      });
      console.log(`${cc} 目录补充`, rows.size - before);
    } catch (e) { console.warn(`${cc} 目录补充失败（跳过）`, e.message); }
  }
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
console.log("目录完成", rows.size, "（含成人内容", [...rows.values()].filter((r) => r[10] & ADULT_BIT).length, "款）");

const [conc, most] = await Promise.all([
  getJSON(`${API}/ISteamChartsService/GetGamesByConcurrentPlayers/v1/`),
  getJSON(`${API}/ISteamChartsService/GetMostPlayedGames/v1/`),
]);
const chartIds = [...new Set([...(conc.response?.ranks ?? []), ...(most.response?.ranks ?? [])].map((r) => r.appid))];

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
  j.response?.store_items?.forEach((s) => { if (s.type === 0) addRestricted(rows, s); });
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
  // 当前值与历史曲线分别兜底：任一失败不拖累另一个
  const [nowR, histR] = await Promise.allSettled([
    getJSON("https://www.valvesoftware.com/en/about/stats"),
    getJSON(`${STORE}/stats/userdata.json`),
  ]);
  const num = (s) => Number(String(s || 0).replace(/,/g, ""));
  if (nowR.status === "fulfilled") {
    site.online = num(nowR.value?.users_online);
    site.ingame = num(nowR.value?.users_ingame);
  }
  if (histR.status === "fulfilled") {
    site.series = (histR.value?.[0]?.data ?? []).map(([t, v]) => [Math.floor(t / 1000), v]);
  }
  if (nowR.status === "rejected") console.warn("全站在线当前值获取失败", nowR.reason?.message);
  if (histR.status === "rejected") console.warn("全站在线历史获取失败", histR.reason?.message);
} catch (e) { console.warn("全站在线获取失败", e.message); }

// 游戏详情分两档：
//  - 标准档（DETAIL_COUNT 款 + 近 90 天新作 + 榜单）：简介、截图、开发商、语言、主图，走批量 GetItems（80 款/请求），覆盖广；
//  - 精细档（RICH_COUNT 款：榜单 + 评测靠前的游戏）：额外抓评价历史、官方公告、成就达成率——这三项是逐款请求，只给头部游戏做。
// 其余游戏打开详情时由前端实时向 Steam 商店接口获取（src/lib/data.ts 的 loadLiveDetail）。
const todayDay = Math.floor(Date.now() / 86400000);
const recentIds = byPop.filter((r) => r[2] > todayDay - 90 && r[2] <= todayDay && r[4] >= 20).slice(0, 800).map((r) => r[0]);
const detailIds = [...new Set([...chartIds, ...byPop.slice(0, DETAIL_COUNT).map((r) => r[0]), ...recentIds])].filter((id) => rows.has(id));
const richSet = new Set([...chartIds, ...byPop.slice(0, RICH_COUNT).map((r) => r[0])]);
const richIds = detailIds.filter((id) => richSet.has(id));
const info = new Map();
const fetchInfo = async (ids, cc) => {
  const j = await getJSON(
    `${API}/IStoreBrowseService/GetItems/v1/?input_json=${input({
      ids: ids.map((appid) => ({ appid })),
      context: { ...ctx, country_code: cc },
      data_request: { include_basic_info: true, include_screenshots: true, include_supported_languages: true, include_assets: true },
    })}`,
  );
  j.response.store_items?.forEach((s) => info.set(s.appid, s));
};
await pool(chunk(detailIds, 80), 4, async (batch) => {
  try { await fetchInfo(batch, "CN"); } catch (e) { console.warn("详情批次失败", e.message); }
});
const missingInfo = detailIds.filter((id) => !info.get(id)?.basic_info);
if (missingInfo.length) {
  await pool(chunk(missingInfo, 80), 4, async (batch) => {
    try { await fetchInfo(batch, "US"); } catch (e) { console.warn("详情批次（美区补齐）失败", e.message); }
  });
}
console.log(`详情基础信息 ${detailIds.filter((id) => info.get(id)?.basic_info).length}/${detailIds.length} 款（精细档 ${richIds.length} 款）`);
const trends = {};
let dn = 0;
await pool(detailIds, 6, async (id) => {
  const s = info.get(id) || {};
  const b = s.basic_info || {};
  let rollups = [], newsItems = [], achList = [];
  if (richSet.has(id)) {
    const [hist, news, ach] = await Promise.all([
      getJSON(`${STORE}/appreviewhistogram/${id}?l=schinese`, 3).catch(() => null),
      getJSON(`${API}/ISteamNews/GetNewsForApp/v2/?appid=${id}&count=12&maxlength=180&feeds=steam_community_announcements`, 3).catch(() => null),
      getJSON(`${API}/ISteamUserStats/GetGlobalAchievementPercentagesForApp/v2/?gameid=${id}`, 2).catch(() => null),
    ]);
    rollups = (hist?.results?.rollups || []).map((r) => [r.date, r.recommendations_up, r.recommendations_down]);
    trends[id] = rollups.slice(-13, -1).map((r) => r[1] + r[2]);
    newsItems = (news?.appnews?.newsitems || []).map((n) => [n.date, n.title, n.url]);
    achList = (ach?.achievementpercentages?.achievements || []).map((a) => Math.round(Number(a.percent) * 10) / 10);
  }
  await write(`d/${id}.json`, {
    desc: b.short_description || "",
    dev: (b.developers || []).map((x) => x.name),
    pub: (b.publishers || []).map((x) => x.name),
    shots: (s.screenshots?.all_ages_screenshots || []).slice(0, 8).map((x) => x.filename),
    langs: (s.supported_languages || []).filter((l) => l.elanguage >= 0).map((l) => [l.elanguage, l.supported ? 1 : 0, l.full_audio ? 1 : 0, l.subtitles ? 1 : 0]),
    hero: s.assets?.library_hero || "",
    hist: rollups,
    news: newsItems,
    ach: achList,
  });
  if (++dn % 200 === 0) console.log("  详情", dn, "/", detailIds.length);
});
console.log(`详情完成 ${detailIds.length} 款（精细 ${richIds.length} / 标准 ${detailIds.length - richIds.length}）`);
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
  adult: byPop.filter((r) => r[10] & ADULT_BIT).length,
  coreCount: core.length,
  details: detailIds.length,
  richDetails: richIds.length,
  shards: shards.map((s) => s.length),
  tags: Object.fromEntries(tagList.filter((t) => used.has(t.tagid)).map((t) => [t.tagid, t.name])),
  concurrent: (conc.response?.ranks ?? []).map((r) => [r.appid, r.concurrent_in_game, r.peak_in_game]),
  mostPlayed: (most.response?.ranks ?? []).map((r) => [r.appid, r.rank, r.last_week_rank, r.peak_in_game]),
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
// 上一次的增量文件由 collector/diff.mjs 生成，采集本身不产出；换目录前先保住它，
// 否则单独跑一次采集会把已经在站点上的动态数据删掉。
try {
  await writeFile(`${OUT}/changes.json`, await readFile(`${FINAL}/changes.json`));
} catch {
  /* 没有旧文件就不管 */
}
await rm(FINAL, { recursive: true, force: true });
await rename(OUT, FINAL);
console.log(`完成：${byPop.length} 款，core ${core.length}，分片 ${shards.length}，用时 ${Math.round((Date.now() - t0) / 1000)}s`);
