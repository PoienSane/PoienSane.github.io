/**
 * 图片入库：把 `data/cache/` 里上传的题图整理成站点可直接使用的静态资源。
 *
 * 为什么需要这一步：
 *  - 题库里的图片引用是 `/api/img/<hash>.png`（原站点接口），静态托管下不存在该接口；
 *  - 图片文件与题目的对应关系必须「一对一、可核对」，绝不能靠猜测，否则会出现
 *    张冠李戴（某道题的图跑到另一道题下面）。
 *
 * 做法：
 *  1. 从 questions.json 里收集所有被 <img src="/api/img/…"> 引用的文件名（约 1.5 万个）；
 *  2. 扫描候选目录里的图片文件（data/cache、data/img、physic/img）；
 *  3. 逐个引用找文件：完全同名 → 同 hash 换扩展名 → 唯一的前后缀包含匹配；
 *     任何一步出现多个候选又不确定，就判定为「未解析」，宁可留占位也不放错图；
 *  4. 把解析成功的文件复制到 `data/img/`（用实际文件名），并写出映射表
 *     `data/reports/image_map.json`（引用名 → 实际文件名）；
 *  5. `prepare-data.mjs` 再按这张表逐张改写 <img>，缺图的那一张单独换成占位块。
 *
 * 幂等：可以反复运行；每次都会重建 data/img（以「当前解析结果」为准，顺手清掉过期图片）。
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const rootDir = path.resolve(appDir, "..", "..");
const dataDir = path.join(appDir, "data");
const bankPath = path.join(dataDir, "questions.json");
const destDir = path.join(dataDir, "img");
const tmpDir = path.join(dataDir, "img.tmp");
const reportDir = path.join(dataDir, "reports");

const IMG_EXT = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp", ".svg", ".avif", ".jfif"]);
const SOURCE_DIRS = [
  { dir: path.join(dataDir, "cache"), label: "data/cache", kind: "cache" },
  { dir: destDir, label: "data/img", kind: "derived" },
  { dir: path.join(rootDir, "physic", "img"), label: "physic/img", kind: "published" },
  { dir: path.join(rootDir, "physic", "data", "cache"), label: "physic/data/cache", kind: "misplaced" },
];

/* ---------------- 工具 ---------------- */

const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const extOf = (f) => path.extname(f).toLowerCase();
const stemOf = (f) => path.basename(f).slice(0, path.basename(f).length - extOf(f).length);

function walk(dir, out = []) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (IMG_EXT.has(path.extname(e.name).toLowerCase())) out.push(p);
  }
  return out;
}

/* ---------------- 1. 收集引用 ---------------- */

if (!fs.existsSync(bankPath)) {
  console.error("未找到 data/questions.json，先准备题库。");
  process.exit(1);
}
const bank = JSON.parse(fs.readFileSync(bankPath, "utf8"));

/** 引用名 → 出现次数 */
const refs = new Map();
const htmlFields = (q) => {
  const list = [q.stem, q.answer, q.analysis, q.ans_text];
  for (const o of q.options ?? []) list.push(o?.html);
  return list;
};
for (const q of bank) {
  for (const html of htmlFields(q)) {
    if (typeof html !== "string" || !html.includes("/api/img/")) continue;
    for (const m of html.matchAll(/\/api\/img\/([^"'\s>)]+)/g)) {
      const name = decodeURIComponent(m[1]);
      refs.set(name, (refs.get(name) ?? 0) + 1);
    }
  }
}

/* ---------------- 2. 扫描文件 ---------------- */

/** @type {{file:string, dir:string, label:string, base:string, ext:string, stem:string, norm:string}[]} */
const files = [];
const seenReal = new Set();
const sourceStats = [];
for (const src of SOURCE_DIRS) {
  const found = walk(src.dir);
  let used = 0;
  for (const f of found) {
    let real;
    try {
      real = fs.realpathSync(f);
    } catch {
      real = f;
    }
    if (seenReal.has(real)) continue; // physic/img 与 data/img 内容相同，只算一次
    seenReal.add(real);
    const size = fs.statSync(f).size;
    files.push({ file: f, dir: src.dir, label: src.label, base: path.basename(f), ext: extOf(f), stem: stemOf(f), norm: norm(stemOf(f)), size });
    used++;
  }
  sourceStats.push({ label: src.label, kind: src.kind, count: used });
}

// 压缩包不会被自动解压，提示一下，免得以为「放了却没反应」
const archives = [];
for (const src of SOURCE_DIRS) {
  let entries = [];
  try {
    entries = fs.readdirSync(src.dir);
  } catch {
    continue;
  }
  for (const n of entries) if (/\.(zip|rar|7z|tar|gz)$/i.test(n)) archives.push(path.join(src.dir, n));
}

const byBase = new Map(); // 小写文件名 → 文件
const byNorm = new Map(); // 规范化 stem → 文件[]
for (const f of files) {
  const b = f.base.toLowerCase();
  if (!byBase.has(b)) byBase.set(b, []);
  byBase.get(b).push(f);
  if (!byNorm.has(f.norm)) byNorm.set(f.norm, []);
  byNorm.get(f.norm).push(f);
}
const sortedStems = [...byNorm.keys()].sort();

/* ---------------- 3. 逐个解析 ---------------- */

const resolved = new Map(); // 引用名 → 文件对象
const fuzzy = []; // { ref, file, how }
const conflicts = []; // { ref, candidates }
const missing = [];

const hashCache = new Map();
function contentKey(f) {
  if (!hashCache.has(f.file)) {
    hashCache.set(f.file, crypto.createHash("sha1").update(fs.readFileSync(f.file)).digest("hex"));
  }
  return f.size + ":" + hashCache.get(f.file);
}

/** 同名多份时先按「字节完全相同」折叠，只保留优先级最高的那份 */
function dedupeByContent(cands) {
  if (!cands || cands.length <= 1) return cands ?? [];
  const seen = new Set();
  const out = [];
  for (const c of cands) {
    const k = contentKey(c);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(c);
  }
  return out;
}

function pickOne(cands, refExt) {
  cands = dedupeByContent(cands);
  if (cands.length === 0) return null;
  if (cands.length === 1) return { file: cands[0], ambiguous: false };
  // 同名多份：扩展名完全一致的优先；仍不唯一就视为冲突（可能有不同内容的同名文件）
  const sameExt = cands.filter((c) => c.ext === refExt);
  if (sameExt.length === 1) return { file: sameExt[0], ambiguous: true };
  return { file: null, ambiguous: true };
}

for (const ref of refs.keys()) {
  const base = ref.toLowerCase();
  const refExt = extOf(ref);
  const refNorm = norm(stemOf(ref));

  // 3.1 完全同名
  let hit = pickOne(byBase.get(base), refExt);
  if (hit?.file) {
    resolved.set(ref, hit.file);
    if (hit.ambiguous) fuzzy.push({ ref, file: hit.file.base, how: "同名多份，取扩展名一致的一份" });
    continue;
  }
  if (hit?.ambiguous) {
    conflicts.push({ ref, candidates: (byBase.get(base) ?? []).map((f) => f.base) });
    continue;
  }

  // 3.2 同一 hash、扩展名不同（.png ↔ .jpg/.jpeg/.webp…）
  const sameNorm = dedupeByContent(byNorm.get(refNorm));
  if (sameNorm.length) {
    const sameExt = sameNorm.filter((c) => c.ext === refExt);
    const chosen = sameExt.length === 1 ? sameExt[0] : sameNorm.length === 1 ? sameNorm[0] : null;
    if (chosen) {
      resolved.set(ref, chosen);
      fuzzy.push({ ref, file: chosen.base, how: "同 hash 不同扩展名" });
      continue;
    }
    conflicts.push({ ref, candidates: sameNorm.map((f) => f.base) });
    continue;
  }

  // 3.3 唯一的前后缀包含匹配（应对 img_xxx.png / xxx_1.png 这类前后缀）。
  //     要求 hash 部分至少 10 个字符，且同长度的候选必须唯一，避免误配。
  if (refNorm.length >= 10) {
    const cands = [];
    // a) 文件名 stem 是引用 hash 的一部分（截断）
    for (let len = Math.min(refNorm.length, 16); len >= 10; len--) {
      const sub = refNorm.slice(0, len);
      const list = byNorm.get(sub);
      if (list?.length === 1) { cands.push({ file: list[0], how: "文件名是引用 hash 的前缀" }); break; }
      if (list && list.length > 1) { cands.push({ file: null, how: "前缀命中多份" }); break; }
    }
    // b) 引用 hash 是文件名 stem 的一部分（文件名带前缀/后缀）
    if (!cands.length) {
      const lo = lowerBound(sortedStems, refNorm);
      const matches = [];
      for (let i = lo; i < sortedStems.length && sortedStems[i].startsWith(refNorm); i++) matches.push(...byNorm.get(sortedStems[i]));
      const contained = files.filter(
        (f) => f.norm.length >= 10 && f.norm.length <= refNorm.length + 10 && f.norm.includes(refNorm),
      );
      // 同名文件可能同时存在于 cache 与 data/img，先按内容折叠再判断是否唯一
      const pool = dedupeByContent(matches.length ? matches : contained);
      if (pool.length === 1) cands.push({ file: pool[0], how: "文件名包含引用 hash" });
      else if (pool.length > 1) cands.push({ file: null, how: "包含匹配命中多份" });
    }
    if (cands.length) {
      const c = cands[0];
      if (c.file) {
        resolved.set(ref, c.file);
        fuzzy.push({ ref, file: c.file.base, how: c.how });
      } else {
        conflicts.push({ ref, candidates: [] });
      }
      continue;
    }
  }

  missing.push(ref);
}

function lowerBound(arr, v) {
  let lo = 0, hi = arr.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (arr[mid] < v) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/* ---------------- 4. 复制到 data/img ---------------- */

fs.rmSync(tmpDir, { recursive: true, force: true });
fs.mkdirSync(tmpDir, { recursive: true });

const map = {};
const copied = new Map(); // 目标文件名 → 源文件
for (const [ref, f] of resolved) {
  map[ref] = f.base;
  if (!copied.has(f.base)) copied.set(f.base, f.file);
}
let bytes = 0;
for (const [base, srcFile] of copied) {
  const to = path.join(tmpDir, base);
  fs.copyFileSync(srcFile, to);
  bytes += fs.statSync(to).size;
}

fs.rmSync(destDir, { recursive: true, force: true });
fs.renameSync(tmpDir, destDir);

fs.mkdirSync(reportDir, { recursive: true });
fs.writeFileSync(path.join(reportDir, "image_map.json"), JSON.stringify(map));
const report = {
  generated_at: new Date().toISOString(),
  referenced: refs.size,
  referenced_tags: [...refs.values()].reduce((a, b) => a + b, 0),
  resolved: resolved.size,
  copied_files: copied.size,
  bytes,
  missing: missing.length,
  conflicts: conflicts.length,
  fuzzy: fuzzy.length,
  sources: sourceStats,
  note: "missing 的图片在构建期会替换成「题图暂未导入」占位块，不会出现破图标或错位图片。",
  missing_sample: missing.slice(0, 50),
  conflicts_detail: conflicts.slice(0, 30),
  fuzzy_detail: fuzzy.slice(0, 50),
};
fs.writeFileSync(path.join(reportDir, "image_ingest.json"), JSON.stringify(report, null, 2));

/* ---------------- 5. 汇报 ---------------- */

const mb = (n) => (n / 1024 / 1024).toFixed(1);
console.log("图片入库");
for (const s of sourceStats) console.log(`  · 来源 ${s.label}：${s.count} 个文件`);
console.log(`  · 题库引用：${refs.size} 张（${report.referenced_tags} 处 <img>）`);
console.log(`  · 已匹配：${resolved.size} 张 → data/img（${copied.size} 个文件，${mb(bytes)} MB）`);
if (fuzzy.length) console.log(`  · 靠规则匹配（非完全同名）：${fuzzy.length} 张，详见 data/reports/image_ingest.json`);
if (conflicts.length) console.warn(`  ⚠ 同名冲突，已放弃以免放错图：${conflicts.length} 张（见 image_ingest.json）`);
if (missing.length) console.warn(`  ⚠ 仍缺图：${missing.length} 张，构建时会显示占位`);
const misplaced = sourceStats.find((s) => s.kind === "misplaced");
if (misplaced?.count) console.warn(`  ⚠ 检测到图片放在 physic/data/cache（发布目录），已自动拾取；请改放到 apps/physic/data/cache/`);
if (files.length === 0) console.log("  （cache 目录为空，保持占位状态；把题图放进去后重新构建即可）");
if (archives.length) {
  console.warn(`  ⚠ 发现压缩包，不会自动解压：${archives.map((a) => path.basename(a)).join("、")}`);
  console.warn("    请解压后把图片放进 data/cache/（可保留子目录），或告诉我来解压。");
}
