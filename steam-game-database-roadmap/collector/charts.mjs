// PlayPulse 商店榜单采集：周热销榜（国区 / 美区，带上周名次与连续上榜周数）、当前热销、愿望单热门新作。
// 用法：node collector/charts.mjs [data 目录，默认 public/data]
// 全部是 Steam 公开接口，不需要密钥。任一榜单失败时保留上一次的结果。
import { readFile, writeFile } from "node:fs/promises";

const DIR = process.argv[2] || "public/data";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function getJSON(url, tries = 4) {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(30000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return await r.json();
    } catch (e) {
      if (i >= tries - 1) throw e;
      await sleep(1500 * 2 ** i);
    }
  }
}

async function weekly(cc) {
  const input = { country_code: cc, context: { language: "schinese", country_code: cc }, page_count: 100 };
  const j = await getJSON(`https://api.steampowered.com/IStoreTopSellersService/GetWeeklyTopSellers/v1/?input_json=${encodeURIComponent(JSON.stringify(input))}`);
  const rows = (j.response?.ranks ?? []).map((r) => [r.appid, r.rank, r.last_week_rank ?? 0, r.consecutive_weeks ?? 1, r.item?.name ?? ""]);
  if (!rows.length) throw new Error("榜单为空");
  return { start: j.response.start_date ?? 0, rows };
}

/** 商店搜索的榜单只返回名称和封面，appid 从封面路径里取 */
async function search(filter) {
  const j = await getJSON(`https://store.steampowered.com/search/results/?filter=${filter}&json=1&count=100&category1=998&cc=cn&l=schinese`);
  const rows = (j.items ?? []).map((x) => [Number(/\/apps\/(\d+)\//.exec(x.logo ?? "")?.[1] ?? 0), x.name ?? ""]).filter((x) => x[0]);
  if (!rows.length) throw new Error("榜单为空");
  return rows;
}

let prev = {};
try { prev = JSON.parse(await readFile(`${DIR}/charts.json`, "utf8")); } catch { /* 首次 */ }

const out = { at: Math.floor(Date.now() / 1000), cn: prev.cn ?? null, us: prev.us ?? null, now: prev.now ?? [], wishlist: prev.wishlist ?? [] };
let ok = 0;
for (const [key, job] of [["cn", () => weekly("CN")], ["us", () => weekly("US")], ["now", () => search("topsellers")], ["wishlist", () => search("popularwishlist")]]) {
  try { out[key] = await job(); ok++; } catch (e) { console.warn(`${key} 榜单失败（沿用上次）`, e.message); }
}
if (!ok) { console.error("全部榜单失败，保留原文件"); process.exit(1); }
await writeFile(`${DIR}/charts.json`, JSON.stringify(out));
console.log(`榜单完成 ${ok}/4：国区周榜 ${out.cn?.rows.length ?? 0}，美区周榜 ${out.us?.rows.length ?? 0}，当前热销 ${out.now.length}，愿望单 ${out.wishlist.length}`);
