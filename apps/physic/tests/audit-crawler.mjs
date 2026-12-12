import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const app = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'physics-audit-'));
try {
  const url = 'https://example.test/figure.png';
  const hash = crypto.createHash('sha1').update(url).digest('hex');
  const rel = `images/${hash.slice(0, 2)}/${hash}.png`;
  fs.mkdirSync(path.join(dir, path.dirname(rel)), { recursive: true });
  fs.writeFileSync(path.join(dir, rel), Buffer.concat([Buffer.from('GIF89a'), Buffer.alloc(40)]));
  const q = { id: 'test', type: '选择题', source: '', stem: `<img src="${url}"> $x$`, options: [], answer: 'D', images: [{ url, local: rel }] };
  fs.writeFileSync(path.join(dir, 'all_questions.jsonl'), JSON.stringify(q) + '\n');
  const result = JSON.parse(execFileSync(process.execPath, [path.join(app, 'scripts/audit-crawler.mjs'), dir], { encoding: 'utf8' }));
  assert.equal(result.total, 1);
  assert.equal(result.flags.image_tag_uses_original_url, 1);
  assert.equal(result.flags.image_extension_mismatch, 1);
  assert.equal(result.flags.choice_without_three_options, 1);
  assert.equal(result.flags.missing_source, 1);
  assert.equal(result.flags.invalid_katex, undefined);
  q.images[0].url = 'https://example.test/another.png';
  fs.writeFileSync(path.join(dir, 'all_questions.jsonl'), JSON.stringify(q) + '\n');
  const mismatch = JSON.parse(execFileSync(process.execPath, [path.join(app, 'scripts/audit-crawler.mjs'), dir], { encoding: 'utf8' }));
  assert.equal(mismatch.flags.url_hash_mismatch, 1);
  assert.equal(mismatch.flags.image_tag_not_in_manifest, 1);
  console.log('crawler audit tests passed');
} finally { fs.rmSync(dir, { recursive: true, force: true }); }
