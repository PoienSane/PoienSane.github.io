// 把 data/questions.json 处理成站点可直接读取的静态数据：
//  1) 图片地址 /api/img/<name> → <basePath>/img/<name>
//  2) 输出到 public/data/questions.json（随 next build 复制进 out/）
//  3) 若存在 data/img/，一并复制到 public/img/
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const basePath = process.env.PHYSIC_BASE_PATH ?? "/physic";
const dataDir = path.join(appDir, "data");
const publicDir = path.join(appDir, "public");
const outData = path.join(publicDir, "data");
const outImg = path.join(publicDir, "img");

const src = path.join(dataDir, "questions.json");
if (!fs.existsSync(src)) {
  console.error("未找到 data/questions.json");
  process.exit(1);
}

const bank = JSON.parse(fs.readFileSync(src, "utf8"));
const hasImgDir = fs.existsSync(path.join(dataDir, "img"));
let replaced = 0;
let ghosted = 0;
const fix = (html) => {
  if (typeof html !== "string" || !html.includes("/api/img/")) return html;
  replaced += (html.match(/\/api\/img\//g) || []).length;
  return html.split("/api/img/").join(`${basePath}/img/`);
};
// 图片资源整体缺失时，直接把 <img> 换成占位，避免整页破图标
const ghost = (html) => {
  if (typeof html !== "string" || !html.includes("<img")) return html;
  return html.replace(/<img\b[^>]*>/gi, () => {
    ghosted++;
    return '<span class="img-ph">题图暂未导入</span>';
  });
};
const prep = (html) => (hasImgDir ? fix(html) : ghost(html));
for (const q of bank) {
  q.stem = prep(q.stem);
  q.answer = prep(q.answer);
  q.analysis = prep(q.analysis);
  q.ans_text = prep(q.ans_text);
  if (Array.isArray(q.options)) for (const o of q.options) o.html = prep(o.html);
}

fs.mkdirSync(outData, { recursive: true });
fs.writeFileSync(path.join(outData, "questions.json"), JSON.stringify(bank));
const mb = (fs.statSync(path.join(outData, "questions.json")).size / 1024 / 1024).toFixed(1);
console.log(`题库：${bank.length} 题，${replaced} 处图片引用已改写 → public/data/questions.json（${mb} MB）`);
if (!hasImgDir) console.log(`图片缺失：${ghosted} 处 <img> 已替换为占位`);

const imgSrc = path.join(dataDir, "img");
if (fs.existsSync(imgSrc)) {
  fs.rmSync(outImg, { recursive: true, force: true });
  fs.cpSync(imgSrc, outImg, { recursive: true });
  const n = fs.readdirSync(outImg).length;
  console.log(`图片：${n} 个文件 → public/img/`);
} else {
  console.warn("⚠ 未找到 data/img/：题图已用占位替代（图片资源到手后重新构建即可恢复）");
}

const statsSrc = path.join(dataDir, "reports", "stats.json");
if (fs.existsSync(statsSrc)) {
  fs.copyFileSync(statsSrc, path.join(outData, "stats.json"));
  console.log("已复制 data/reports/stats.json");
} else {
  console.warn("⚠ 未找到 data/reports/stats.json：数据后台的流水线漏斗会留空");
}
