// Prepare a standalone static public directory from staged crawler data.
// This is deliberately not the site's production publish step.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import * as cheerio from 'cheerio';
const [stageArg, targetArg] = process.argv.slice(2);
if (!stageArg || !targetArg) throw Error('用法: node scripts/prepare-crawler-preview.mjs <暂存目录> <新的空目录>');
const stage = path.resolve(stageArg), target = path.resolve(targetArg);
if (stage === target || stage.startsWith(target + path.sep) || target.startsWith(stage + path.sep)) throw Error('输出与暂存目录不能重叠');
if (fs.existsSync(target) && fs.readdirSync(target).length) throw Error('输出目录必须为空');
const rows = JSON.parse(fs.readFileSync(path.join(stage, 'questions.json'), 'utf8'));
if (!Array.isArray(rows) || !rows.length) throw Error('暂存题库为空');
const unique = new Set(); let locations = 0;
function rewrite(html, id) {
  if (typeof html !== 'string') throw Error(`${id}: HTML 内容无效`);
  const $ = cheerio.load(html, null, false);
  $('img').each((_, el) => {
    const src = $(el).attr('src') || '';
    const match = /^\/api\/img\/([0-9a-f]{64}\.(?:png|jpg|gif|webp|bmp))$/.exec(src);
    if (!match) throw Error(`${id}: 未经验证的图片地址 ${src}`);
    const file = path.join(stage, 'images', match[1]);
    if (!fs.existsSync(file)) throw Error(`${id}: 图片缺失 ${match[1]}`);
    unique.add(match[1]); locations++;
    $(el).attr('src', `/physic/img/${match[1]}`);
  });
  return $.root().html() || '';
}
const ids = new Set();
for (const q of rows) {
  if (!/^crawler_[0-9a-f]{32}$/.test(q.id) || ids.has(q.id)) throw Error(`重复或无效 ID: ${q.id}`);
  ids.add(q.id);
  q.stem = rewrite(q.stem, q.id); q.answer = rewrite(q.answer, q.id); q.analysis = rewrite(q.analysis, q.id);
  for (const option of q.options) option.html = rewrite(option.html, q.id);
  delete q.crawler_leaked_tail; // The raw extracted answer preview stays only in staging.
}
// Validate content-addressed names, so neither stale nor swapped files can be published.
for (const name of unique) {
  const digest = crypto.createHash('sha256').update(fs.readFileSync(path.join(stage,'images',name))).digest('hex');
  if (!name.startsWith(digest + '.')) throw Error(`图片摘要不匹配: ${name}`);
}
fs.mkdirSync(path.join(target,'data'), { recursive:true });
fs.mkdirSync(path.join(target,'img'), { recursive:true });
for (const name of unique) fs.copyFileSync(path.join(stage,'images',name),path.join(target,'img',name));
const fullJson = JSON.stringify(rows);
fs.writeFileSync(path.join(target,'data','questions.json'), fullJson); // compatibility/export
// Content-versioned index + detail buckets prevent old clients from mixing releases.
const version = crypto.createHash('sha256').update(fullJson).digest('hex').slice(0,20);
const buckets = new Map();
const compact = rows.map(q => {
  const bucket = q.id.slice(8,10);
  if (!buckets.has(bucket)) buckets.set(bucket, []);
  buckets.get(bucket).push({id:q.id,answer:q.answer,analysis:q.analysis,ans_text:q.ans_text || '',images:q.images || []});
  // Keep a missing-answer-image sentinel so paper eligibility cannot hide it.
  const placeholder = /class\s*=\s*["'][^"']*\bimg-ph\b|题图(?:暂未导入|待核对)/i.test((q.answer||'')+' '+(q.analysis||''));
  // search 是题干+选项的拼接缓存，索引里不再重复存一份（客户端用题干/选项重建），省约 5MB。
  return {...q, answer:placeholder ? '<span class="img-ph">题图待核对</span>' : '', analysis:'', ans_text:'', images:[], search:''};
});
const detailDir = path.join(target,'data','details',version);
fs.mkdirSync(detailDir,{recursive:true});
for (const [bucket, details] of buckets) fs.writeFileSync(path.join(detailDir,`${bucket}.json`),JSON.stringify(details));
fs.writeFileSync(path.join(target,'data',`questions-index-${version}.json`),JSON.stringify(compact));
fs.writeFileSync(path.join(target,'data','questions-manifest.json'),JSON.stringify({format:1,version,count:rows.length}));
// Never reuse legacy-bank statistics when publishing the crawler bank.
const hasFlag = (q, name) => Array.isArray(q.quality_flags) && q.quality_flags.includes(name);
const topics = new Map();
for (const q of rows) for (const topic of q.tags?.topic_tags || []) topics.set(topic, (topics.get(topic) || 0) + 1);
const stats = {
  dataset: 'crawler', generated_at: new Date().toISOString(), total_in_bank: rows.length,
  parsed: rows.length, pages_cached: null, answer_missing_pending: rows.filter(q => q.answer_status === 'missing').length,
  dropped: {}, duplicates_merged: null,
  with_source_tag: rows.filter(q => q.source?.year != null).length,
  with_images: rows.filter(q => q.has_img).length,
  needs_review: rows.filter(q => (q.quality_flags || []).some(f => f.startsWith('needs_review_'))).length,
  broken_images: rows.filter(q => hasFlag(q, 'needs_review_image')).length,
  topics_under_15: [...topics].filter(([, count]) => count < 15).map(([topic]) => topic),
};
fs.writeFileSync(path.join(target,'data','stats.json'),JSON.stringify(stats));
console.log(JSON.stringify({ questions:rows.length, imageLocations:locations, uniqueImages:unique.size, output:target }, null, 2));
