// 把 `next build` 的静态产物 (out/) 同步到仓库根目录的 physic/，供 GitHub Pages 托管。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const appDir = path.resolve(here, "..");
const outDir = path.join(appDir, "out");
const target = path.resolve(appDir, "..", "..", "physic");

if (!fs.existsSync(path.join(outDir, "index.html"))) {
  console.error("未找到 out/index.html，请先运行 next build。");
  process.exit(1);
}

const size = (dir) => {
  let total = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) total += size(p);
    else total += fs.statSync(p).size;
  }
  return total;
};

fs.rmSync(target, { recursive: true, force: true });
fs.mkdirSync(target, { recursive: true });
fs.cpSync(outDir, target, { recursive: true });
fs.writeFileSync(path.join(target, ".nojekyll"), "");

const mb = (size(target) / 1024 / 1024).toFixed(2);
console.log(`已发布到 ${path.relative(process.cwd(), target)}（${mb} MB）`);
