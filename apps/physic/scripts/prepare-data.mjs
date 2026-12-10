// 把 data/questions.json 处理成站点可直接读取的静态数据：
//  1) 逐张改写 <img src="/api/img/<name>"> → <basePath>/img/<实际文件名>
//     - 映射来自 data/reports/image_map.json（由 ingest-images.mjs 生成）
//     - 没有映射但 data/img 里刚好有同名文件的，也直接用
//     - 两者都没有：只把这一张换成「题图暂未导入」占位块，同一段里的其他图不受影响
//  2) 输出到 public/data/questions.json（随 next build 复制进 out/）
//  3) 把 data/img/ 复制到 public/img/
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const basePath = process.env.PHYSIC_BASE_PATH ?? "/physic";
const dataDir = path.join(appDir, "data");
const publicDir = path.join(appDir, "public");
const imgDir = path.join(dataDir, "img");
const outData = path.join(publicDir, "data");
const outImg = path.join(publicDir, "img");

const src = path.join(dataDir, "questions.json");
if (!fs.existsSync(src)) {
  console.error("未找到 data/questions.json");
  process.exit(1);
}

const bank = JSON.parse(fs.readFileSync(src, "utf8"));

/* ---------- 图片映射 ---------- */
const mapPath = path.join(dataDir, "reports", "image_map.json");
const imageMap = fs.existsSync(mapPath) ? JSON.parse(fs.readFileSync(mapPath, "utf8")) : {};
const available = new Set(fs.existsSync(imgDir) ? fs.readdirSync(imgDir) : []);

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const API_IMG = /\/api\/img\/([^"'\s>)]+)/;
const PUB_IMG = new RegExp(`${escapeRe(basePath)}/img/([^"'\\s>)]+)`, "i");

let rewritten = 0;
let ghosted = 0;
const unresolved = new Map(); // 缺图文件名 → 引用次数

const placeholder = () => {
  ghosted += 1;
  return '<span class="img-ph">题图暂未导入</span>';
};

/** 把一段 HTML 里的每个 <img> 单独处理，缺图只影响它自己 */
function prep(html) {
  if (typeof html !== "string" || !html.includes("<img")) return html;
  return html.replace(/<img\b[^>]*>/gi, (tag) => {
    const m = /\bsrc\s*=\s*(["'])([^"']+)\1/i.exec(tag);
    if (!m) return tag;
    const url = m[2];
    const hit = API_IMG.exec(url) ?? PUB_IMG.exec(url);
    if (!hit) return tag; // 外链图片（如来源站 CDN）保持原样
    let name;
    try {
      name = decodeURIComponent(hit[1]);
    } catch {
      name = hit[1];
    }
    const actual = imageMap[name] ?? (available.has(name) ? name : null);
    if (!actual || !available.has(actual)) {
      unresolved.set(name, (unresolved.get(name) ?? 0) + 1);
      return placeholder();
    }
    rewritten += 1;
    const next = `${basePath}/img/${encodeURIComponent(actual)}`;
    return tag.replace(m[0], `src="${next}"`);
  });
}

for (const q of bank) {
  // 此题的 A/B 是实验小问的选项，原解析器误把其后的（3）（4）吞入 B。
  if (q.id === "q_626e124735" && q.options.length === 2) {
    q.stem += q.options.map(o => `<p>${o.key}. ${o.html}</p>`).join("");
    q.options = [];
    q.type = "实验探究";
    q.choice_key = null;
    q.quality_flags.push("needs_review_type_corrected");
  }
  q.stem = prep(q.stem);
  q.answer = prep(q.answer);
  q.analysis = prep(q.analysis);
  q.ans_text = prep(q.ans_text);
  if (Array.isArray(q.options)) for (const o of q.options) if (o) o.html = prep(o.html);
}

/* ---------- 输出题库 ---------- */
fs.mkdirSync(outData, { recursive: true });
const outBankPath = path.join(outData, "questions.json");
fs.writeFileSync(outBankPath, JSON.stringify(bank));
const mb = (n) => (n / 1024 / 1024).toFixed(1);
console.log(`题库：${bank.length} 题 → public/data/questions.json（${mb(fs.statSync(outBankPath).size)} MB）`);
console.log(`图片：${rewritten} 处 <img> 已指向 ${basePath}/img/，${ghosted} 处缺图改为占位`);

/* ---------- 输出图片 ---------- */
if (fs.existsSync(imgDir)) {
  fs.rmSync(outImg, { recursive: true, force: true });
  fs.cpSync(imgDir, outImg, { recursive: true });
  console.log(`图片：${available.size} 个文件 → public/img/`);
} else {
  console.warn("⚠ 未找到 data/img/：题图已用占位替代（图片资源到手后重新构建即可恢复）");
}

/* ---------- 自检：改写过地址都必须真的有文件 ---------- */
const used = new Set(Object.values(imageMap));
let broken = 0;
for (const name of used) if (!available.has(name)) broken += 1;
if (broken) console.warn(`⚠ 映射表里有 ${broken} 个文件名在 data/img 中不存在（请重新运行 npm run ingest）`);
if (unresolved.size) {
  const sample = [...unresolved.keys()].slice(0, 8).join("、");
  console.warn(`⚠ 仍有 ${unresolved.size} 张图缺文件：${sample}${unresolved.size > 8 ? " …" : ""}`);
  console.warn("  把对应图片放进 apps/physic/data/cache/ 后重新构建即可自动补齐（文件名保持题库里的 hash 名最稳）。");
}

/* ---------- 统计 ---------- */
const statsSrc = path.join(dataDir, "reports", "stats.json");
if (fs.existsSync(statsSrc)) {
  const stats = JSON.parse(fs.readFileSync(statsSrc, "utf8"));
  stats.images_available = available.size;
  stats.images_missing = unresolved.size;
  stats.images_rewritten_tags = rewritten;
  stats.images_ghosted_tags = ghosted;
  fs.writeFileSync(path.join(outData, "stats.json"), JSON.stringify(stats, null, 2));
  console.log("已复制 data/reports/stats.json（附带宽高/缺图统计）");
} else {
  console.warn("⚠ 未找到 data/reports/stats.json：数据后台的流水线漏斗会留空");
}
