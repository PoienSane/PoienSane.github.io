import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const app = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'crawler-preview-'));
try {
  const stage = path.join(temp,'stage'), dest = path.join(temp,'public');
  fs.mkdirSync(path.join(stage,'images'),{recursive:true});
  const bytes = Buffer.from('image-test');
  const name = crypto.createHash('sha256').update(bytes).digest('hex') + '.png';
  fs.writeFileSync(path.join(stage,'images',name),bytes);
  const row = {id:'crawler_'+'a'.repeat(32),stem:`<p>题干 <img src="/api/img/${name}"></p>`, answer:'答案', analysis:'', options:[], crawler_leaked_tail:'泄露答案'};
  fs.writeFileSync(path.join(stage,'questions.json'),JSON.stringify([row]));
  execFileSync(process.execPath,[path.join(app,'scripts/prepare-crawler-preview.mjs'),stage,dest]);
  const output = JSON.parse(fs.readFileSync(path.join(dest,'data/questions.json'),'utf8'))[0];
  assert.match(output.stem, new RegExp(`/physic/img/${name}`));
  assert(!('crawler_leaked_tail' in output));
  const stats = JSON.parse(fs.readFileSync(path.join(dest,'data/stats.json'),'utf8')); assert.equal(stats.total_in_bank,1); assert.equal(stats.dataset,'crawler'); assert.equal(stats.pages_cached,null);
  assert.deepEqual(fs.readFileSync(path.join(dest,'img',name)),bytes);
  row.stem='<img src="https://example.test/x.png">';
  fs.writeFileSync(path.join(stage,'questions.json'),JSON.stringify([row]));
  const rejected=spawnSync(process.execPath,[path.join(app,'scripts/prepare-crawler-preview.mjs'),stage,path.join(temp,'bad')]);
  assert.notEqual(rejected.status,0); assert(!fs.existsSync(path.join(temp,'bad/data/questions.json')));
  console.log('crawler preview preparation tests passed');
} finally { fs.rmSync(temp,{recursive:true,force:true}); }
