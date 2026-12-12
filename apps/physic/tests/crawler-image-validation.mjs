import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const app = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'image-audit-'));
try {
  const dir = path.join(tmp, 'images'); fs.mkdirSync(dir);
  const run = () => spawnSync(process.execPath, [path.join(app, 'scripts/validate-staged-images.mjs'), tmp], { encoding: 'utf8' });
  fs.writeFileSync(path.join(dir, 'bad.bmp'), 'not an image');
  let result = run(); assert.notEqual(result.status, 0); assert.match(result.stdout, /"checked": 1/);
  fs.unlinkSync(path.join(dir, 'bad.bmp')); fs.writeFileSync(path.join(dir, 'unknown.xyz'), 'ignored?');
  result = run(); assert.notEqual(result.status, 0); assert.match(result.stderr, /不支持/);
  console.log('crawler image validation tests passed');
} finally { fs.rmSync(tmp, {recursive:true, force:true}); }
