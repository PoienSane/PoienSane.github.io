import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, 'dist');
const dest = path.resolve(root, '../../chess');
if (!fs.existsSync(path.join(src, 'index.html'))) throw new Error('请先构建 chess/dist');
// 发布后 CDN 可能暂时返回上一版 HTML：保留上一版入口资源及其字体，避免旧页面引用 404。
const retained = new Map();
const oldIndex = path.join(dest, 'index.html');
if (fs.existsSync(oldIndex)) {
  const html = fs.readFileSync(oldIndex, 'utf8');
  const names = [...html.matchAll(/\/chess\/assets\/([^"'?]+\.(?:js|css))/g)].map(m => m[1]);
  for (const name of names) {
    if (path.basename(name) !== name) continue;
    const file = path.join(dest, 'assets', name);
    if (!fs.existsSync(file)) continue;
    const bytes = fs.readFileSync(file); retained.set(name, bytes);
    for (const m of bytes.toString('utf8').matchAll(/\/chess\/assets\/([A-Za-z0-9_.-]+\.(?:woff2|wasm|js|css))/g)) {
      const dep = m[1]; if (path.basename(dep) !== dep) continue;
      const asset = path.join(dest, 'assets', dep); if (fs.existsSync(asset)) retained.set(dep, fs.readFileSync(asset));
    }
  }
}
fs.rmSync(dest, { recursive: true, force: true });
fs.cpSync(src, dest, { recursive: true });
for (const [name, bytes] of retained) { const file = path.join(dest, 'assets', name); if (!fs.existsSync(file)) fs.writeFileSync(file, bytes); }
console.log('棋弈大师已生成至 chess/');
