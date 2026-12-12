import assert from 'node:assert/strict';
import crypto from 'node:crypto';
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
  fs.unlinkSync(path.join(dir, 'unknown.xyz'));
  // One complete white 24-bit pixel and its three padding bytes.
  const bmp=Buffer.alloc(58); bmp.write('BM'); bmp.writeUInt32LE(58,2); bmp.writeUInt32LE(54,10); bmp.writeUInt32LE(40,14); bmp.writeInt32LE(1,18); bmp.writeInt32LE(1,22); bmp.writeUInt16LE(1,26); bmp.writeUInt16LE(24,28); bmp.fill(255,54,57);
  const name=crypto.createHash('sha256').update(bmp).digest('hex')+'.bmp';
  fs.writeFileSync(path.join(dir,name),bmp);
  result=run(); assert.equal(result.status,0,result.stderr);
  fs.writeFileSync(path.join(dir,name),bmp.subarray(0,57));
  result=run(); assert.notEqual(result.status,0); assert.match(result.stdout,/"failed": 1/);
  console.log('crawler image validation tests passed');
} finally { fs.rmSync(tmp, {recursive:true, force:true}); }
