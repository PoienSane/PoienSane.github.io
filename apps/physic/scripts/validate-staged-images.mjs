// Full raster decode, in addition to the importer's signature checks. Read-only.
// node scripts/validate-staged-images.mjs /path/to/stage [/path/to/report.json]
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import sharp from 'sharp';
import { validateBmp24 } from '../pipeline/bmp-validation.mjs';
const stage = process.argv[2];
if (!stage) throw Error('需要暂存目录');
const dir = path.join(path.resolve(stage), 'images');
const files = fs.readdirSync(dir);
// Reject unknown files instead of silently reporting a partial validation. BMP
// is accepted by the importer, so it must be decoded (or fail closed), too.
for (const name of files) {
  if (!/\.(?:png|jpe?g|gif|webp|bmp)$/i.test(name) || !fs.statSync(path.join(dir, name)).isFile())
    throw Error(`图片目录包含不支持的条目: ${name}`);
}
const failures = []; let cursor = 0;
await Promise.all(Array.from({length: 4}, async () => {
  while (cursor < files.length) {
    const name = files[cursor++];
    try {
      // A valid image with the wrong content-addressed name is still mismatched.
      const digest = crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, name))).digest('hex');
      if (!name.startsWith(digest + '.')) throw Error('图片内容摘要与文件名不一致');
      // Decode first image frame; reject warnings, giant dimensions and truncated data.
      if (/\.bmp$/i.test(name)) validateBmp24(fs.readFileSync(path.join(dir,name)));
      else await sharp(path.join(dir, name), { failOn: 'warning', limitInputPixels: 40_000_000 }).raw().toBuffer();
    } catch (error) { failures.push({ name, reason: String(error.message || error) }); }
  }
}));
const result = { checked: files.length, failed: failures.length, failures: failures.sort((a,b) => a.name.localeCompare(b.name)) };
if (process.argv[3]) fs.writeFileSync(process.argv[3], JSON.stringify(result, null, 2));
console.log(JSON.stringify({ checked:result.checked, failed:result.failed, examples:result.failures.slice(0,5) }, null, 2));
if (result.failed) process.exitCode = 1;
