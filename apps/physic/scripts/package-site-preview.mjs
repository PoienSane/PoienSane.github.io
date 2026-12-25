// Assemble the published site shape without copying raw crawler/source files.
// This script is preview-only; it never touches the repository's published directories.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const app = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repo = path.resolve(app, '..', '..');
const [outArg, targetArg] = process.argv.slice(2);
if (!outArg || !targetArg) throw Error('用法: node scripts/package-site-preview.mjs <Next 静态 out> <仓库外空目录>');
const out = path.resolve(outArg), target = path.resolve(targetArg);
if (target === repo || target.startsWith(repo + path.sep)) throw Error('预览目标必须在仓库之外');
if (target === out || target.startsWith(out + path.sep) || out.startsWith(target + path.sep)) throw Error('构建输出与目标不能重叠');
if (fs.existsSync(target) && fs.readdirSync(target).length) throw Error('预览目标必须为空');
for (const required of [path.join(out, 'index.html'), path.join(out, 'data/questions.json'), path.join(repo, 'index.html'), path.join(repo, 'lake.jpg'), path.join(repo, 'review.txt'), path.join(repo, 'chess/index.html'), path.join(repo, 'markdown/index.html'), path.join(repo, 'apps/ocr/dist/index.html'), path.join(repo, 'lexis-product-engineering-plan/dist/index.html'), path.join(repo, 'build-supabase-cloud-drive/dist/index.html'), path.join(repo, 'build-supabase-cloud-drive/dist/config.js'), path.join(repo, 'steam-game-database-roadmap/dist/index.html'), path.join(repo, 'steam-game-database-roadmap/dist/data/meta.json'), path.join(repo, 'steam-game-database-roadmap/dist/data/core.json'), path.join(repo, 'steam-game-database-roadmap/dist/data/changes.json')]) {
  if (!fs.existsSync(required)) throw Error(`缺少必需文件: ${required}`);
}
// /chess/ 发布的是仓库内的构建产物；源码改了却没重新生成时在此报错，避免线上悄悄停留在旧版。
const builtChess = path.join(repo, 'apps/chess/dist/index.html');
if (fs.existsSync(builtChess) && fs.readFileSync(builtChess, 'utf8') !== fs.readFileSync(path.join(repo, 'chess/index.html'), 'utf8')) {
  throw Error('chess/ 与 apps/chess 源码构建结果不一致；请在 apps/chess 运行 npm run build:site 并提交 chess/');
}
fs.mkdirSync(target, {recursive:true});
for (const file of ['index.html','lake.jpg','review.txt']) fs.copyFileSync(path.join(repo,file),path.join(target,file));
fs.cpSync(path.join(repo,'chess'),path.join(target,'chess'),{recursive:true});
fs.cpSync(path.join(repo,'markdown'),path.join(target,'markdown'),{recursive:true});
fs.cpSync(path.join(repo,'apps/ocr/dist'),path.join(target,'ocr'),{recursive:true});
fs.cpSync(path.join(repo,'lexis-product-engineering-plan/dist'),path.join(target,'lexis'),{recursive:true});
fs.cpSync(path.join(repo,'build-supabase-cloud-drive/dist'),path.join(target,'pan'),{recursive:true});
fs.cpSync(path.join(repo,'steam-game-database-roadmap/dist'),path.join(target,'playpulse'),{recursive:true});
fs.cpSync(out,path.join(target,'physic'),{recursive:true});
fs.writeFileSync(path.join(target,'.nojekyll'),'');

// Catch the most common GitHub Pages 404 regression before creating an artifact:
// the package must include the root landing page and both standalone apps,
// and their local entry assets must exist in the copied tree.
const publishedOcr = path.join(target, 'ocr');
const publishedOcrIndex = path.join(publishedOcr, 'index.html');
if (!fs.existsSync(path.join(target, 'index.html')) || !fs.existsSync(publishedOcrIndex)) {
  throw Error('发布包缺少站点首页或 /ocr/index.html；请检查 Pages 打包路径');
}
const ocrHtml = fs.readFileSync(publishedOcrIndex, 'utf8');
const assetRefs = [...ocrHtml.matchAll(/(?:src|href)=["'](\.?\.?\/[^"']+)["']/g)].map((match) => match[1]);
for (const ref of assetRefs) {
  const assetPath = path.resolve(publishedOcr, ref);
  if (!assetPath.startsWith(publishedOcr + path.sep) || !fs.existsSync(assetPath)) {
    throw Error(`OCR 发布包引用了缺失或越界资源: ${ref}`);
  }
}
if (!/href=["']ocr\/["']/.test(fs.readFileSync(path.join(target, 'index.html'), 'utf8'))) {
  throw Error('站点首页缺少指向 /ocr/ 的导航链接');
}
const publishedPan = path.join(target, 'pan');
const publishedPanIndex = path.join(publishedPan, 'index.html');
const publishedPanConfig = path.join(publishedPan, 'config.js');
if (!fs.existsSync(publishedPanIndex) || !fs.existsSync(publishedPanConfig) || !fs.existsSync(path.join(publishedPan, 'sw.js'))) throw Error('发布包缺少 /pan/index.html、config.js 或 sw.js');
if (!/CLOUD_ONLY:\s*true/.test(fs.readFileSync(publishedPanConfig, 'utf8'))) throw Error('/pan/config.js 必须启用 CLOUD_ONLY，禁止正式站点回退到本机空间');
const panHtml = fs.readFileSync(publishedPanIndex, 'utf8');
const panRefs = [...panHtml.matchAll(/(?:src|href)=["']((?:\.\.\/|\.\/)[^"'#]+)["']/g)].map((match) => match[1]);
for (const ref of panRefs) {
  const assetPath = path.resolve(publishedPan, ref);
  if (!assetPath.startsWith(publishedPan + path.sep) || !fs.existsSync(assetPath)) throw Error(`Pan 发布包引用了缺失或越界资源: ${ref}`);
}
if (!/href=["']pan\/["']/.test(fs.readFileSync(path.join(target, 'index.html'), 'utf8'))) throw Error('站点首页缺少指向 /pan/ 的导航链接');

const publishedLexis = path.join(target, 'lexis');
const publishedLexisIndex = path.join(publishedLexis, 'index.html');
if (!fs.existsSync(publishedLexisIndex)) throw Error('发布包缺少 /lexis/index.html');
const lexisHtml = fs.readFileSync(publishedLexisIndex, 'utf8');
const lexisRefs = [...lexisHtml.matchAll(/(?:src|href)=["']([^"'#]+)["']/g)]
  .map((match) => match[1])
  .filter((ref) => !/^(?:[a-z][a-z\d+.-]*:|\/\/|\/)/i.test(ref));
for (const ref of lexisRefs) {
  const assetPath = path.resolve(publishedLexis, ref);
  if (!assetPath.startsWith(publishedLexis + path.sep) || !fs.existsSync(assetPath)) {
    throw Error(`Lexis 发布包引用了缺失或越界资源: ${ref}`);
  }
}
if (!/href=["']lexis\/["']/.test(fs.readFileSync(path.join(target, 'index.html'), 'utf8'))) {
  throw Error('站点首页缺少指向 /lexis/ 的导航链接');
}
const publishedPlaypulse = path.join(target, 'playpulse');
if (!fs.existsSync(path.join(publishedPlaypulse, 'index.html')) || !fs.existsSync(path.join(publishedPlaypulse, 'data/meta.json')) || !fs.existsSync(path.join(publishedPlaypulse, 'data/core.json')) || !fs.existsSync(path.join(publishedPlaypulse, 'data/changes.json'))) throw Error('发布包缺少 /playpulse/index.html 或 data/meta.json、core.json、changes.json');
if (!/href=["']playpulse\//.test(fs.readFileSync(path.join(target, 'index.html'), 'utf8'))) throw Error('站点首页缺少指向 /playpulse/ 的导航链接');
console.log(`站点预览打包并通过路由检查：/、/ocr/、/lexis/、/pan/、/playpulse/；检查 ${assetRefs.length} 个 OCR 和 ${lexisRefs.length} 个 Lexis 入口资源，并确认 Pan 使用云端专用配置。`);
