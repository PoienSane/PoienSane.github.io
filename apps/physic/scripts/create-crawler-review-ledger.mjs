// Produce a complete review queue, not a claim that automatic checks establish correctness.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
const [stageArg, outputArg] = process.argv.slice(2);
if (!stageArg || !outputArg) throw Error('用法: node scripts/create-crawler-review-ledger.mjs <暂存目录> <新审核文件.jsonl>');
const stage = path.resolve(stageArg), output = path.resolve(outputArg);
if (output === stage || output.startsWith(stage + path.sep)) throw Error('审核文件不能写入暂存目录');
const rows = JSON.parse(fs.readFileSync(path.join(stage,'questions.json'), 'utf8'));
if (!Array.isArray(rows) || !rows.length) throw Error('题库为空');
const seen = new Set();
const ledger = rows.map(q => {
  if (!q.id || seen.has(q.id)) throw Error(`重复或无效 ID: ${q.id}`);
  seen.add(q.id);
  const snapshot = {stem:q.stem, options:q.options, answer:q.answer, analysis:q.analysis, type:q.type, difficulty:q.difficulty, difficulty_reasons:q.difficulty_reasons, tags:q.tags, images:q.images, quality_flags:q.quality_flags};
  const fingerprint = crypto.createHash('sha256').update(JSON.stringify(snapshot)).digest('hex');
  return JSON.stringify({id:q.id, fingerprint, source_url:q.source?.url || null, automated_flags:q.quality_flags || [], suggested_type:q.type, suggested_difficulty:q.difficulty, suggested_tags:q.tags, review:{type:'pending', formulas:'pending', images:'pending', answer:'pending', tags:'pending', difficulty:'pending'}});
});
fs.writeFileSync(output, ledger.join('\n')+'\n', {flag:'wx'});
console.log(JSON.stringify({questions:rows.length, pending:rows.length, output},null,2));
