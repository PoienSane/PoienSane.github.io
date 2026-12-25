// 对比两次采集结果，生成增量 changes.json（页面「动态 → 爬取增量」的数据源）
// 采集脚本不调用它；由 .github/workflows/playpulse-crawl.yml 在采集前后各跑一次：
//   node collector/diff.mjs <上一次 data 目录> <本次 data 目录> [输出文件]
// 产物：{from,to,counts,lists,totals,runs}，lists 每类最多 200 条，runs 保留最近 52 次。
import { readFile, writeFile } from "node:fs/promises";

const LIMIT = 200;
const F_FREE = 32, F_SOON = 64, F_CN = 8;

const readJSON = async (p, fallback) => {
  try {
    return JSON.parse(await readFile(p, "utf8"));
  } catch {
    return fallback;
  }
};

async function load(dir) {
  const meta = await readJSON(`${dir}/meta.json`, null);
  const core = await readJSON(`${dir}/core.json`, null);
  if (!meta || !core) return null;
  const rows = new Map(core.map((r) => [r[0], r]));
  for (let i = 0; i < (meta.shards?.length || 0); i++) {
    for (const r of await readJSON(`${dir}/shard-${i}.json`, [])) if (!rows.has(r[0])) rows.set(r[0], r);
  }
  return { meta, rows };
}

// 行结构：[id,name,day,pct,count,price,original,discount,discountEnd,tags,flags,header,cnPct,cnCount,players,icon]
export async function diff(oldDir, newDir, outFile = `${newDir}/changes.json`) {
  const prev = await load(oldDir);
  const next = await load(newDir);
  if (!next) {
    console.warn("本次数据缺失，无法生成增量");
    return null;
  }
  if (!prev) {
    // 首次采集（或旧数据被清空）：仍写一份空增量，保证站点上 data/changes.json 始终存在，
    // 只是各分类计数为 0，动态页会显示「暂无变化」。
    const totals = (s, f) => {
      let n = 0;
      for (const r of s.rows.values()) if (f(r)) n++;
      return n;
    };
    const out = {
      from: next.meta.updatedAt,
      to: next.meta.updatedAt,
      counts: Object.fromEntries(["added", "priceDown", "priceUp", "saleStart", "saleEnd", "released", "playersUp", "playersDown", "reviewsUp", "ratingUp", "ratingDown"].map((k) => [k, 0])),
      lists: Object.fromEntries(["added", "priceDown", "priceUp", "saleStart", "saleEnd", "released", "playersUp", "playersDown", "reviewsUp", "ratingUp", "ratingDown"].map((k) => [k, []])),
      totals: {
        total: [next.rows.size, next.rows.size],
        onSale: [totals(next, (r) => r[7] > 0), totals(next, (r) => r[7] > 0)],
        free: [totals(next, (r) => r[10] & F_FREE), totals(next, (r) => r[10] & F_FREE)],
        cn: [totals(next, (r) => r[10] & F_CN), totals(next, (r) => r[10] & F_CN)],
        online: [next.meta.site?.online || 0, next.meta.site?.online || 0],
      },
      runs: [{ at: next.meta.updatedAt, total: next.rows.size, added: 0, priceDown: 0, priceUp: 0, saleStart: 0, saleEnd: 0 }],
    };
    await writeFile(outFile, JSON.stringify(out));
    console.log("没有旧数据，已写入空增量 changes.json");
    return out;
  }
  const lists = Object.fromEntries(["added", "priceDown", "priceUp", "saleStart", "saleEnd", "released", "playersUp", "playersDown", "reviewsUp", "ratingUp", "ratingDown"].map((k) => [k, []]));
  const item = (r, a, b) => ({ i: r[0], n: r[1], h: r[11], p: r[5], d: r[7], pc: r[3], c: r[4], ...(a === undefined ? {} : { a, b }) });

  for (const [id, n] of next.rows) {
    const o = prev.rows.get(id);
    if (!o) {
      lists.added.push(item(n));
      continue;
    }
    const [, , , opct, ocount, oprice, , odisc] = o;
    const [, , , pct, count, price, , disc] = n;
    if (oprice > 0 && price > 0 && price < oprice) lists.priceDown.push(item(n, oprice, price));
    if (oprice > 0 && price > oprice) lists.priceUp.push(item(n, oprice, price));
    const known = oprice >= 0 && price >= 0; // 价格未知（-1）的前后状态不可比
    if (known && !odisc && disc) lists.saleStart.push(item(n));
    if (known && odisc && !disc) lists.saleEnd.push(item(n, odisc, 0));
    if (o[10] & F_SOON && !(n[10] & F_SOON)) lists.released.push(item(n));
    const op = o[14], np = n[14];
    if (op >= 100 && np >= 0 && np - op >= Math.max(50, op * 0.15)) lists.playersUp.push(item(n, op, np));
    if (op >= 100 && np >= 0 && op - np >= Math.max(50, op * 0.15)) lists.playersDown.push(item(n, op, np));
    if (ocount >= 50 && count - ocount >= Math.max(20, ocount * 0.02)) lists.reviewsUp.push(item(n, ocount, count));
    if (count >= 200 && opct >= 0 && pct - opct >= 2) lists.ratingUp.push(item(n, opct, pct));
    if (count >= 200 && pct >= 0 && opct - pct >= 2) lists.ratingDown.push(item(n, opct, pct));
  }

  const byPop = (x, y) => y.c - x.c;
  const by = {
    added: byPop, priceDown: byPop, priceUp: byPop, saleStart: byPop, saleEnd: byPop, released: byPop,
    playersUp: (x, y) => y.b - y.a - (x.b - x.a),
    playersDown: (x, y) => x.b - x.a - (y.b - y.a),
    reviewsUp: (x, y) => y.b - y.a - (x.b - x.a),
    ratingUp: (x, y) => y.b - y.a - (x.b - x.a) || y.c - x.c,
    ratingDown: (x, y) => x.b - x.a - (y.b - y.a) || y.c - x.c,
  };
  const counts = {};
  for (const [k, l] of Object.entries(lists)) {
    counts[k] = l.length;
    lists[k] = l.sort(by[k]).slice(0, LIMIT);
  }

  const total = (s, f) => {
    let n = 0;
    for (const r of s.rows.values()) if (f(r)) n++;
    return n;
  };
  const totals = {
    total: [prev.rows.size, next.rows.size],
    onSale: [total(prev, (r) => r[7] > 0), total(next, (r) => r[7] > 0)],
    free: [total(prev, (r) => r[10] & F_FREE), total(next, (r) => r[10] & F_FREE)],
    cn: [total(prev, (r) => r[10] & F_CN), total(next, (r) => r[10] & F_CN)],
    online: [prev.meta.site?.online || 0, next.meta.site?.online || 0],
  };

  const before = await readJSON(`${oldDir}/changes.json`, { runs: [] });
  const run = { at: next.meta.updatedAt, total: next.rows.size, added: counts.added, priceDown: counts.priceDown, priceUp: counts.priceUp, saleStart: counts.saleStart, saleEnd: counts.saleEnd };
  const runs = [...before.runs.filter((r) => r.at !== run.at), run].slice(-52);
  const out = { from: prev.meta.updatedAt, to: next.meta.updatedAt, counts, lists, totals, runs };
  await writeFile(outFile, JSON.stringify(out));
  console.log("增量：", Object.entries(counts).map(([k, v]) => `${k} ${v}`).join("，"));
  return out;
}

if (process.argv[1]?.endsWith("diff.mjs")) {
  const [oldDir, newDir, out] = process.argv.slice(2);
  if (!oldDir || !newDir) {
    console.error("用法：node collector/diff.mjs <旧目录> <新目录> [输出文件]");
    process.exit(1);
  }
  await diff(oldDir, newDir, out);
}
