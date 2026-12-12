// Prepare the static site from the checked-in crawler corpus, without guessing images.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const app = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repo = path.resolve(app, '../..');
const source = path.resolve(process.argv[2] || path.join(repo, 'physics-crawler/output'));
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'physics-site-'));
const stage = path.join(temp, 'stage'), pub = path.join(temp, 'public');
function run(script, args) {
  const p = spawnSync(process.execPath, [path.join(app, 'scripts', script), ...args], { cwd:app, stdio:'inherit' });
  if (p.status !== 0) throw Error(`${script} 失败 (${p.status ?? p.signal})`);
}
try {
  if (!fs.existsSync(path.join(source, 'all_questions.jsonl'))) throw Error(`爬虫数据不存在: ${source}`);
  run('stage-crawler.mjs', [source, stage]);
  run('validate-crawler-roundtrip.mjs', [source, stage]);
  run('validate-staged-images.mjs', [stage]);
  if (!fs.readFileSync(path.join(stage,'questions.json')).equals(fs.readFileSync(path.join(app,'data/questions.json'))))
    throw Error('暂存库与已提交题库不一致；请检查来源和规则后更新 data/questions.json');
  run('prepare-crawler-preview.mjs', [stage, pub]);
  // Only generated data/img are overlaid; existing user files are never deleted.
  fs.cpSync(pub, path.join(app,'public'), {recursive:true});
  console.log('爬虫题库与图片已准备到 public；下一步运行 Next 静态构建。');
} finally { fs.rmSync(temp, {recursive:true, force:true}); }
