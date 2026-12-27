// 全库详情采集：给目录里的每一款游戏抓取 简介 / 开发发行 / 截图 / 语言 / 20 个标签 / 主图。
// 用法：node collector/details-all.mjs [data 目录，默认 public/data]
// 产物（都在 data 目录下，部署时生成即可，不需要提交进 git）：
//   dx/<appid % 1024>.json.gz  详情分桶      art.json.gz  非默认路径的封面
//   dev.json.gz  开发商 → 作品索引           dx.json      覆盖率
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { gzipSync, gunzipSync } from "node:zlib";

const DIR = process.argv[2] || "public/data";
const BUCKETS = 1024;
const BATCH = 80;
const CONCURRENCY = Math.max(1, Math.min(12, Number(process.env.CONCURRENCY) || 4));
// 到时间就停止取新批次并落盘，下次运行接着抓
const DEADLINE = Date.now() + Number(process.env.MAX_MINUTES || 600) * 60_000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const readJSON = async (name) => JSON.parse(await readFile(`${DIR}/${name}`, "utf8"));
const writeGz = (name, data) => writeFile(`${DIR}/${name}`, gzipSync(JSON.stringify(data), { level: 9 }));

const meta = await readJSON("meta.json");
const rows = await readJSON("core.json");
for (let i = 0; i < meta.shards.length; i++) rows.push(...(await readJSON(`shard-${i}.json`)));
const ids = rows.map((r) => r[0]);
console.log("目录", ids.length);

// 增量：已有分桶里的条目直接复用（REFRESH=1 时全部重抓）
const out = Array.from({ length: BUCKETS }, () => ({}));
const art = {};
if (!process.env.REFRESH) {
  for (let b = 0; b < BUCKETS; b++) {
    try { out[b] = JSON.parse(gunzipSync(await readFile(`${DIR}/dx/${b}.json.gz`))); } catch { /* 首次 */ }
  }
  try { Object.assign(art, JSON.parse(gunzipSync(await readFile(`${DIR}/art.json.gz`)))); } catch { /* 首次 */ }
}
const todo = ids.filter((id) => !out[id % BUCKETS][id]);
console.log("待抓取", todo.length);

async function fetchBatch(batch, cc) {
  const input = {
    ids: batch.map((appid) => ({ appid })),
    context: { language: "schinese", country_code: cc },
    data_request: { include_basic_info: true, include_screenshots: true, include_supported_languages: true, include_assets: true, include_tag_count: 20 },
  };
  const url = "https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=" + encodeURIComponent(JSON.stringify(input));
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(60000) });
      if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status}`), { status: r.status, retryAfter: r.headers.get("retry-after") });
      const body = await r.json();
      if (!Array.isArray(body?.response?.store_items)) throw new Error("Steam 详情响应缺少 store_items");
      return body.response.store_items;
    } catch (e) {
      if (i >= 4 || [400, 401, 403, 404, 422].includes(e.status)) throw e;
      const retrySeconds = Number(e.retryAfter);
      const wait = e.status === 429 && Number.isFinite(retrySeconds) && retrySeconds > 0
        ? Math.min(retrySeconds * 1000, 60000)
        : e.status === 429 ? Math.min(20000 * (i + 1), 60000) : Math.min(1500 * 2 ** i, 24000);
      await sleep(wait);
    }
  }
}

function add(s) {
  const id = s.appid;
  const b = s.basic_info;
  if (!id || !b) return false;
  const shot = (f) => f.replace(`steam/apps/${id}/`, "").replace(/\?t=\d+$/, "");
  const a = s.assets || {};
  out[id % BUCKETS][id] = [
    b.short_description || "",
    (b.developers || []).map((x) => x.name),
    (b.publishers || []).map((x) => x.name),
    (s.screenshots?.all_ages_screenshots || []).slice(0, 8).map((x) => shot(x.filename)),
    (s.supported_languages || []).filter((l) => l.elanguage >= 0).map((l) => l.elanguage * 8 + (l.supported ? 1 : 0) + (l.full_audio ? 2 : 0) + (l.subtitles ? 4 : 0)),
    s.tagids || [],
    a.library_hero || "",
  ];
  const cap = a.main_capsule && a.main_capsule !== "capsule_616x353.jpg" ? a.main_capsule : "";
  const por = a.library_capsule && a.library_capsule !== "library_600x900.jpg" ? a.library_capsule : "";
  if (cap || por || !a.library_capsule) art[id] = [cap, a.library_capsule ? por : "-"];
  return true;
}

async function run(list, cc, label) {
  const batches = [];
  for (let i = 0; i < list.length; i += BATCH) batches.push(list.slice(i, i + BATCH));
  let next = 0, done = 0, failed = 0;
  const t0 = Date.now();
  await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
    while (next < batches.length && Date.now() < DEADLINE) {
      const batch = batches[next++];
      try { (await fetchBatch(batch, cc)).forEach(add); } catch (e) { failed++; console.warn("批次失败", e.message); }
      if (++done % 100 === 0) console.log(`${label} ${done}/${batches.length} 批，${Math.round((Date.now() - t0) / 1000)}s，失败 ${failed}`);
    }
  }));
}

await run(todo, "CN", "CN");
// 国区不可见的游戏用美区补齐
await run(ids.filter((id) => !out[id % BUCKETS][id]), "US", "US");

const idSet = new Set(ids.map(String));
let covered = 0;
for (const bucket of out) for (const id of Object.keys(bucket)) if (!idSet.has(id)) delete bucket[id];
for (const id of Object.keys(art)) if (!idSet.has(id)) delete art[id];
for (const bucket of out) covered += Object.keys(bucket).length;
if (process.env.REFRESH && covered < ids.length * 0.8) {
  throw new Error(`全量详情只覆盖 ${covered}/${ids.length}，拒绝用不完整结果覆盖现有文件`);
}

await mkdir(`${DIR}/dx`, { recursive: true });
const devs = new Map();
for (let b = 0; b < BUCKETS; b++) {
  for (const [id, v] of Object.entries(out[b])) {
    for (const d of new Set(v[1])) {
      if (!devs.has(d)) devs.set(d, []);
      devs.get(d).push(+id);
    }
  }
  await writeGz(`dx/${b}.json.gz`, out[b]);
}
await writeGz("art.json.gz", art);
await writeGz("dev.json.gz", Object.fromEntries([...devs].filter(([, l]) => l.length > 1)));
await writeFile(`${DIR}/dx.json`, JSON.stringify({ at: Math.floor(Date.now() / 1000), covered, total: ids.length, buckets: BUCKETS }));
console.log(`完成：${covered}/${ids.length}`);
