// Build the production bank from the pinned main crawler, without guessing images.
// Old source material stays intact; only generated public/data and public/img are overlaid.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const app = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repo = path.resolve(app, '../..');
const source = path.resolve(process.argv[2] || path.join(repo, 'physics-exam-question-crawler/physics-crawler/output'));
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'physics-site-'));
const stage = path.join(temp, 'stage'), pub = path.join(temp, 'public');
const reports = ['exam-main-manual-first-15.json','exam-main-manual-16-30.json','exam-main-manual-31-45.json'].map(x => path.join(app, 'data/reports', x));
const env = { ...process.env, CRAWLER_ENRICH:'1', CRAWLER_REQUIRE_COMPLETE:'1', CRAWLER_MANUAL_REVIEWS:JSON.stringify(reports) };
function run(program, args, extraEnv = {}) {
  const p = spawnSync(program, args, { cwd:app, stdio:'inherit', env:{...env,...extraEnv} });
  if (p.status !== 0) throw Error(`${path.basename(program)} 失败 (${p.status ?? p.signal})`);
}
function script(name, args) { run(process.execPath, [path.join(app, 'scripts', name), ...args]); }
try {
  const input = path.join(source, 'all_questions.jsonl');
  if (!fs.existsSync(input)) throw Error(`完整爬虫数据不存在: ${input}；不会退回旧题库`);
  const digest = crypto.createHash('sha256').update(fs.readFileSync(input)).digest('hex');
  if (digest !== '592bcb6fd9bfbf872dced9d573bb764d998e29d324be013a9b6c70bf24373191') throw Error('爬虫题目快照发生变化；请重新清点并审核后更新固定摘要');
  script('stage-crawler.mjs', [source, stage]);
  const stats = JSON.parse(fs.readFileSync(path.join(stage, 'stats.json'), 'utf8'));
  if (stats.total !== 30005) throw Error(`完整题库应为30005题，实际${stats.total}题`);
  script('validate-crawler-roundtrip.mjs', [source, stage]);
  script('validate-staged-images.mjs', [stage]);
  run(path.join(app, 'node_modules/.bin/tsx'), [path.join(app, 'tests/crawler-paper.ts')], { STAGED_QUESTIONS:path.join(stage,'questions.json') });
  script('prepare-crawler-preview.mjs', [stage, pub]);
  // Existing images are retained; only freshly generated files are overwritten.
  fs.cpSync(pub, path.join(app,'public'), {recursive:true});
  console.log('完整爬虫题库与经校验图片已准备到 public；下一步运行 Next 静态构建。');
} finally { fs.rmSync(temp, {recursive:true, force:true}); }
