// Staging only: never replace data/questions.json or published output.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { convertQuestion, makeImageResolver } from '../pipeline/crawler-import.mjs';
import { loadManualReviews, applyManualReview } from '../pipeline/crawler-manual-review.mjs';
import { enrichQuestion, estimateDifficulty } from '../pipeline/crawler-enrichment.mjs';
import { assignDifficultyLevels } from '../pipeline/difficulty-rubric.mjs';
import { UNITS, TOPICS, METHODS, SCENES } from '../pipeline/taxonomy.mjs';
import { mathEditStats, resetMathEditStats } from '../pipeline/math-normalize.mjs';
const [inputArg, outputArg] = process.argv.slice(2);
if (!inputArg || !outputArg) throw Error('用法: node scripts/stage-crawler.mjs <physics-crawler/output> <新的空目录>');
const input = path.resolve(inputArg), output = path.resolve(outputArg);
if (output === input || output.startsWith(input + path.sep) || input.startsWith(output + path.sep)) throw Error('暂存目录不得与来源目录重叠');
if (fs.existsSync(output) && fs.readdirSync(output).length) throw Error('暂存目录必须为空，避免覆盖现有文件');
fs.mkdirSync(output, { recursive: true });
const resolve = makeImageResolver(input, path.join(output, 'images'));
// Optional explicit review files; source hashes prevent stale annotations.
const reviewPaths = process.env.CRAWLER_MANUAL_REVIEWS ? JSON.parse(process.env.CRAWLER_MANUAL_REVIEWS) : [];
const manualReviews = loadManualReviews(reviewPaths);
const rows = [], ids = new Set(), stats = { total:0, type:{}, qualityFlags:{}, copiedImages:0 };
resetMathEditStats();
const lines = readline.createInterface({ input: fs.createReadStream(path.join(input,'all_questions.jsonl')), crlfDelay:Infinity });
for await (const line of lines) {
  if (!line.trim()) continue;
  const q = JSON.parse(line);
  if (!/^[0-9a-f]{32}$/.test(q.id || '') || ids.has(q.id)) throw Error(`题目 ID 无效或重复: ${q.id}`);
  ids.add(q.id);
  const row = convertQuestion(q, resolve);
  if (process.env.CRAWLER_ENRICH === '1') { enrichQuestion(row); estimateDifficulty(row); }
  applyManualReview(q, row, manualReviews); rows.push(row); stats.total++;
  stats.type[row.type] = (stats.type[row.type] || 0) + 1;
  for (const f of row.quality_flags) stats.qualityFlags[f] = (stats.qualityFlags[f] || 0) + 1;
  stats.topicTagCount = stats.topicTagCount || {};
  const n = row.tags.topic_tags.length;
  stats.topicTagCount[n] = (stats.topicTagCount[n] || 0) + 1;
}
stats.copiedImages = fs.existsSync(path.join(output,'images')) ? fs.readdirSync(path.join(output,'images')).length : 0;
// Build-time guard: catch regressions in taxonomy, type mapping, difficulty scale,
// or accidental publication of the legacy 5k bank before any output is copied.
if (process.env.CRAWLER_REQUIRE_COMPLETE === '1') {
  const allowedTypes = new Set(['单选','多选','填空','作图','实验探究','计算','综合分析']);
  const validTags = {
    unit_tags: new Set(UNITS.map(x => x.name)), topic_tags: new Set(TOPICS.map(x => x[0])),
    method_tags: new Set(METHODS.map(x => x[0])), scene_tags: new Set(SCENES.map(x => x[0])),
  };
  const problems = [];
  for (const row of rows) {
    const bad = !allowedTypes.has(row.type) || !Number.isInteger(row.difficulty) || row.difficulty < 1 || row.difficulty > 5 ||
      (row.difficulty_score != null && (!Number.isFinite(row.difficulty_score) || row.difficulty_score < 0 || row.difficulty_score > 100)) ||
      !row.difficulty_source || !Array.isArray(row.difficulty_reasons) ||
      !row.tags || Object.entries(validTags).some(([field, labels]) => !Array.isArray(row.tags[field]) || row.tags[field].some(tag => typeof tag !== 'string' || !labels.has(tag)));
    if (bad && problems.length < 20) problems.push({id:row.id,type:row.type,difficulty:row.difficulty,tags:row.tags});
  }
  if (rows.length !== 30005 || problems.length) throw Error(`完整题库校验失败：count=${rows.length}, invalid=${problems.length}; examples=${JSON.stringify(problems)}`);
  stats.completeBankSchema = '30,005 records · canonical type/taxonomy tags · L1-L5 difficulty ✓';
}
// Fixed rubric bands keep ranks stable across imports; manual review values survive.
stats.difficultyCuts = assignDifficultyLevels(rows);
stats.difficulty = {};
for (const r of rows) if (Number.isInteger(r.difficulty)) stats.difficulty[r.difficulty] = (stats.difficulty[r.difficulty] || 0) + 1;
// 公式排版改写统计：只统计自动修复的处数，不代表全部公式已人工核对。
stats.mathEdits = mathEditStats();
fs.writeFileSync(path.join(output,'questions.json'), JSON.stringify(rows));
fs.writeFileSync(path.join(output,'stats.json'), JSON.stringify(stats,null,2));
// Per-question audit list: flags are evidence of review needs, not a claim
// that unflagged records have been manually checked.
const review = rows.filter(q => q.quality_flags.length).map(q => JSON.stringify({ id:q.id, url:q.source.url, original_type:q.crawler_original_type, original_topic:q.crawler_original_topic, flags:q.quality_flags }));
fs.writeFileSync(path.join(output,'review.jsonl'), review.join('\n') + (review.length ? '\n' : ''));
console.log(JSON.stringify(stats,null,2));
