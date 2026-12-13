// Staging only: never replace data/questions.json or published output.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { convertQuestion, makeImageResolver } from '../pipeline/crawler-import.mjs';
import { loadManualReviews, applyManualReview } from '../pipeline/crawler-manual-review.mjs';
import { enrichQuestion, estimateDifficulty } from '../pipeline/crawler-enrichment.mjs';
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
// 难度分级按全库分数分布切档（30/30/22/12/6）：只做排序，不会让更难的题得到更低的等级。
// 原始分仍保留在 difficulty_score，便于复核规则是否合理。
const scores = rows.map(r => r.difficulty_score).sort((a, b) => a - b);
const quantile = (p) => scores[Math.min(scores.length - 1, Math.max(0, Math.round(p * (scores.length - 1))))];
const cuts = [quantile(0.30), quantile(0.60), quantile(0.82), quantile(0.94)];
for (const r of rows) r.difficulty = 1 + cuts.filter(c => r.difficulty_score > c).length;
stats.difficulty = {};
for (const r of rows) stats.difficulty[r.difficulty] = (stats.difficulty[r.difficulty] || 0) + 1;
stats.difficultyCuts = cuts.map(c => +c.toFixed(2));
// 公式排版改写统计：只统计自动修复的处数，不代表全部公式已人工核对。
stats.mathEdits = mathEditStats();
fs.writeFileSync(path.join(output,'questions.json'), JSON.stringify(rows));
fs.writeFileSync(path.join(output,'stats.json'), JSON.stringify(stats,null,2));
// Per-question audit list: flags are evidence of review needs, not a claim
// that unflagged records have been manually checked.
const review = rows.filter(q => q.quality_flags.length).map(q => JSON.stringify({ id:q.id, url:q.source.url, original_type:q.crawler_original_type, original_topic:q.crawler_original_topic, flags:q.quality_flags }));
fs.writeFileSync(path.join(output,'review.jsonl'), review.join('\n') + (review.length ? '\n' : ''));
console.log(JSON.stringify(stats,null,2));
