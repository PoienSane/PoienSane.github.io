import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
const root = process.cwd();
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'physic-cache-test-'));
const crawl = path.join(root, 'crawler/crawl.mjs');
const build = path.join(root, 'pipeline/build.mjs');
const run = (...args) => spawnSync(process.execPath, args, { cwd: tmp, encoding: 'utf8', timeout: 10000 });
try {
  const cache = path.join(tmp, 'data/cache');
  fs.mkdirSync(path.join(cache, 'images'), { recursive: true });
  fs.writeFileSync(path.join(cache, 'README.md'), 'not a question');
  fs.writeFileSync(path.join(tmp, 'data/questions.json'), '[{"id":"sentinel"}]');
  const before = fs.readFileSync(path.join(tmp, 'data/questions.json'), 'utf8');
  const empty = run(build, '--replace-bank');
  assert.equal(empty.status, 1); assert.match(empty.stderr, /没有可用的原始题目 HTML/);
  const id = 'a'.repeat(32), target = 'b'.repeat(32);
  fs.writeFileSync(path.join(cache, `${id}.html`), `<a href="/czwl/shiti_id_${target}">综合实验压轴</a>`);
  const dry = run(crawl, '9000', '3', '--offline');
  assert.equal(dry.status, 0); assert.match(dry.stdout, /cache=1 frontier=1/); assert.match(dry.stdout, /其中 1 条带发现线索/); assert.match(dry.stdout, /未访问网络/);
  const protectedRun = run(build);
  assert.equal(protectedRun.status, 1); assert.match(protectedRun.stderr, /不是增量导入/);
  assert.equal(fs.readFileSync(path.join(tmp, 'data/questions.json'), 'utf8'), before);
  console.log('爬虫缓存过滤与整库覆盖保护通过');
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }
