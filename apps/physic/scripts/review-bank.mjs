// Re-score and normalize the complete static question bank using the same auditable
// rule taxonomy used by the crawler. This is a machine pass, not a claim of manual
// validation; uncertain answers remain flagged and are never auto-graded.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeHtml, mathIssues } from '../pipeline/math-normalize.mjs';
import { UNITS, TOPICS, METHODS, SCENES } from '../pipeline/taxonomy.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bankPath = path.join(root, 'data/questions.json');
const reportPath = path.join(root, 'data/reports/review-bank-2026-12.json');
const bank = JSON.parse(fs.readFileSync(bankPath, 'utf8'));
const rubricVersion = 'rule_heuristic_v2';
const stat = { reviewed: bank.length, formulaEdits: 0, fillAnswersExtracted: 0, choiceKeysRecovered: 0, typeChanges: 0, tagsChanged: 0, unresolved: 0, difficulty: {}, types: {}, editsByKind: {} };
const allLabels = UNITS.length + TOPICS.length + METHODS.length + SCENES.length;

function textOf(html = '') {
  return String(html).replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ').trim();
}
function test(re, text) { re.lastIndex = 0; const yes = re.test(text); re.lastIndex = 0; return yes; }
function count(re, text) { re.lastIndex = 0; const n = [...text.matchAll(re)].length; re.lastIndex = 0; return n; }
function uniq(xs) { return [...new Set(xs)]; }
function getVisibleBlankCount(stem) {
  const s = textOf(stem);
  const underscores = count(/_{2,}|＿{2,}/g, s);
  const emptyParens = count(/[（(]\s*[＿_…·.]{0,4}\s*[）)]/g, s);
  return Math.max(underscores, emptyParens);
}
function parseAnswerBlanks(answer, expected) {
  if (!answer || !expected) return null;
  const plain = textOf(answer);
  const markers = [...plain.matchAll(/(?:故)?(?:本题)?答案(?:为)?\s*[：:]\s*/g)];
  if (!markers.length) return null;
  const start = markers.at(-1).index + markers.at(-1)[0].length;
  let value = plain.slice(start).split(/点评\s*[:：]?|考点|分析\s*[:：]?/)[0].trim();
  value = value.replace(/[。．.！!？?]+\s*$/, '').replace(/^解\s*[:：]?/, '').trim();
  // The final answer clause must be short and structured; otherwise leave it for self-check.
  if (!value || value.length > 180 || /(?:因为|所以|可得|因此|故|解得|计算得)/.test(value)) return null;
  const parts = value.split(/[；;、，,]/).map(x => x.trim().replace(/^[（(]|[）)]$/g, '').trim()).filter(Boolean);
  if (parts.length !== expected || parts.some(x => x.length > 60 || /\s{2,}/.test(x))) return null;
  return parts;
}
function classifyType(q, stem, validOptions, blankCount) {
  if (validOptions && q.choice_key) return q.choice_key.length > 1 ? '多选' : '单选';
  if (validOptions && !q.choice_key && ['单选', '多选'].includes(q.type)) return q.type;
  if (!validOptions && ['单选', '多选'].includes(q.type) && blankCount > 0) return '填空';
  if (!validOptions && ['单选', '多选'].includes(q.type) && /填空题|填空大题/.test(q.crawler_original_type || '') && blankCount > 0) return '填空';
  return q.type;
}
function estimateDifficulty(q, stem, topicCount, methodCount, visibleBlanks) {
  const typeBase = { '单选': .15, '多选': .55, '填空': .35, '作图': .55, '实验探究': .85, '计算': .9, '综合分析': .8 }[q.type] ?? .55;
  const subs = Math.max(0, Math.min(6, Number(q.subs) || count(/[（(]\s*[1-9]\s*[）)]/g, stem)));
  const blanks = Math.max(visibleBlanks, Number(q.blanks_n) || 0);
  const independent = [
    /最大|最小|取值范围|不超过|至少|至多|临界/.test(stem),
    /分析.{0,8}(原因|现象|变化)|说明.{0,8}(原因|理由)|解释.{0,8}(原因|现象)/.test(stem),
    /设计.{0,12}(实验|方案|电路)|改进.{0,8}(实验|装置)|实验步骤/.test(stem),
    /根据.{0,12}(图像|图象|表格|数据)|图像|图象|表格/.test(stem),
    /求.{0,8}(表达式|关系式)|推导|多种.{0,6}方法/.test(stem),
    /状态.{0,6}(变化|切换)|分别.{0,12}(当|时)|不同.{0,8}(情况下|状态)/.test(stem),
  ].filter(Boolean).length;
  let score = 1.05 + typeBase + Math.min(subs * .18, .9) + Math.min(Math.max(0, blanks - 1) * .10, .75)
    + Math.min(independent * .28, 1.2) + Math.min(Math.max(0, topicCount - 1) * .12, .48)
    + Math.min(Math.max(0, methodCount - 1) * .10, .3) + (/<img\b/i.test(q.stem) ? .2 : 0)
    + (stem.length > 500 ? .25 : stem.length > 220 ? .12 : 0);
  score = Math.max(1, Math.min(5, score));
  const level = score < 1.8 ? 1 : score < 2.45 ? 2 : score < 3.15 ? 3 : score < 3.9 ? 4 : 5;
  const reasons = [`题型权重：${q.type}`, `题干长度：${stem.length} 字`];
  if (subs) reasons.push(`识别到 ${subs} 个小问`);
  if (blanks) reasons.push(`识别到 ${blanks} 个空`);
  if (independent) reasons.push(`复杂任务信号 ${independent} 项`);
  if (/设计.{0,12}(实验|方案|电路)|改进.{0,8}(实验|装置)|实验步骤/.test(stem)) reasons.push('实验设计或改进');
  if (topicCount > 1) reasons.push(`跨专题线索 ${topicCount} 项`);
  if (/<img\b/i.test(q.stem)) reasons.push('含题图（图像信息需结合题图核验）');
  return { level, score: Number(score.toFixed(2)), reasons };
}

for (const q of bank) {
  const priorTags = JSON.stringify(q.tags);
  let changedFormula = false;
  const norm = (s) => {
    const out = normalizeHtml(s || '');
    if (out.changed) {
      changedFormula = true;
      stat.formulaEdits += out.edits.length;
      for (const edit of out.edits) stat.editsByKind[edit.kind] = (stat.editsByKind[edit.kind] || 0) + 1;
    }
    return out.html;
  };
  q.stem = norm(q.stem);
  q.answer = norm(q.answer);
  q.analysis = norm(q.analysis);
  for (const o of q.options || []) o.html = norm(o.html);

  const stemText = textOf(q.stem);
  const evidence = [stemText, ...(q.options || []).map(o => textOf(o.html))].join(' ');
  const blankCount = getVisibleBlankCount(q.stem);
  const optionKeys = (q.options || []).map(o => String(o.key || '').toUpperCase());
  const validOptions = optionKeys.length >= 2 && optionKeys.every(k => /^[A-F]$/.test(k)) && new Set(optionKeys).size === optionKeys.length;
  if (q.choice_key) {
    const key = String(q.choice_key).toUpperCase().replace(/[^A-F]/g, '').split('').sort().join('');
    q.choice_key = key && [...new Set(key)].length === key.length && (!validOptions || [...key].every(k => optionKeys.includes(k))) ? key : null;
  }
  if (!q.choice_key && validOptions && ['单选', '多选'].includes(q.type)) {
    const answerText = textOf(q.answer + ' ' + q.ans_text);
    const match = [...answerText.matchAll(/(?:故)?(?:本题)?(?:答案|应选|选)\s*(?:为|是)?\s*[：:]?\s*([A-F]{1,6})(?![A-Za-z])/g)].at(-1);
    if (match) {
      const candidate = [...new Set(match[1].split('').sort())].join('');
      if (candidate && [...candidate].every(k => optionKeys.includes(k))) { q.choice_key = candidate; stat.choiceKeysRecovered++; }
    }
  }
  const oldType = q.type;
  q.type = classifyType(q, stemText, validOptions, blankCount);
  if (q.type !== oldType) stat.typeChanges++;
  if (['单选', '多选'].includes(q.type) && q.choice_key && q.choice_key.length > 1) q.type = '多选';
  if (q.type === '填空') {
    if (!Number.isInteger(q.blanks_n) || q.blanks_n < 1 || (blankCount > 0 && Math.abs(q.blanks_n - blankCount) > 1)) {
      if (blankCount > 0) q.blanks_n = blankCount;
    }
    const extracted = parseAnswerBlanks(q.answer, Number(q.blanks_n) || blankCount);
    if ((!Array.isArray(q.blank_answers) || q.blank_answers.length === 0) && extracted) {
      q.blank_answers = extracted;
      stat.fillAnswersExtracted++;
    }
  }
  q.blanks_n = Number.isInteger(q.blanks_n) ? Math.max(0, Math.min(20, q.blanks_n)) : 0;

  const unitHits = UNITS.map(unit => ({ unit, n: count(unit.re, evidence) })).filter(x => x.n > 0).sort((a,b) => b.n - a.n);
  const maxUnit = unitHits[0]?.n || 0;
  const unitTags = unitHits.filter(x => x.n >= Math.max(1, maxUnit * .5)).slice(0, 4).map(x => x.unit.name);
  const topicTags = TOPICS.filter(([, re]) => test(re, evidence)).map(([name]) => name);
  const methodTags = METHODS.filter(([, re]) => test(re, evidence)).map(([name]) => name);
  const sceneTags = SCENES.filter(([, re]) => test(re, evidence)).map(([name]) => name);
  q.tags = { unit_tags: uniq(unitTags), topic_tags: uniq(topicTags), method_tags: uniq(methodTags), scene_tags: uniq(sceneTags) };
  if (JSON.stringify(q.tags) !== priorTags) stat.tagsChanged++;
  q.tag_confidence = maxUnit >= 4 ? 'high' : maxUnit >= 2 ? 'mid' : 'low';

  const diff = estimateDifficulty(q, stemText, topicTags.length, methodTags.length, blankCount);
  q.difficulty = diff.level;
  q.difficulty_source = rubricVersion;
  q.difficulty_score = diff.score;
  q.difficulty_reasons = diff.reasons;
  q.ans_text = textOf(q.answer + ' ' + q.analysis);

  q.quality_flags = Array.isArray(q.quality_flags) ? q.quality_flags : [];
  const flag = (name) => { if (!q.quality_flags.includes(name)) q.quality_flags.push(name); };
  const clear = (name) => { q.quality_flags = q.quality_flags.filter(x => x !== name); };
  const formulaText = [q.stem, q.answer, q.analysis, ...(q.options || []).map(o => o.html)].join(' ');
  if (mathIssues(textOf(formulaText)).length) flag('needs_review_power_notation');
  else clear('needs_review_power_notation');
  if (changedFormula) {
    q.quality_notes = Array.isArray(q.quality_notes) ? q.quality_notes : [];
    if (!q.quality_notes.some(x => x.startsWith('自动公式排版修正'))) q.quality_notes.push('自动公式排版修正：规范了高置信度变量、单位及上下标；未判断公式的物理正确性。');
  }
  if (['单选', '多选'].includes(q.type) && !q.choice_key) flag('needs_review_choice_answer');
  if (['单选', '多选'].includes(q.type) && !validOptions) flag('needs_review_choice_structure');
  if (q.type === '填空' && (!q.blanks_n || blankCount && Math.abs(q.blanks_n - blankCount) > 1)) flag('needs_review_blank_count');
  if (q.type === '填空' && q.blanks_n && (!q.blank_answers || q.blank_answers.length !== q.blanks_n)) flag('needs_review_blank_answer');
  // Repeated Latin capitals can be OCR duplication, but are not safe to delete automatically.
  clear('needs_review_ocr_duplicate');
  if (/\b([A-Z])\1\b/.test(textOf(q.stem)) && /[=<>+×/]/.test(textOf(q.stem))) flag('needs_review_ocr_duplicate');
  if (!q.tags.unit_tags.length) flag('needs_review_unit');
  else clear('needs_review_unit');
  stat.difficulty[`L${q.difficulty}`] = (stat.difficulty[`L${q.difficulty}`] || 0) + 1;
  stat.types[q.type] = (stat.types[q.type] || 0) + 1;
  if (q.quality_flags.some(x => x.startsWith('needs_review'))) stat.unresolved++;
}

const tally = (values) => {
  const out = {};
  for (const value of values) if (value !== null && value !== undefined && value !== '') out[value] = (out[value] || 0) + 1;
  return Object.fromEntries(Object.entries(out).sort((a,b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh')));
};
const tallyTags = (field) => {
  const out = {};
  for (const q of bank) for (const value of new Set(q.tags[field] || [])) out[value] = (out[value] || 0) + 1;
  return Object.fromEntries(Object.entries(out).sort((a,b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh')));
};
const statsPath = path.join(root, 'data/reports/stats.json');
const currentStats = fs.existsSync(statsPath) ? JSON.parse(fs.readFileSync(statsPath, 'utf8')) : {};
Object.assign(currentStats, {
  generated_at: new Date().toISOString(), total_in_bank: bank.length,
  by_grade: tally(bank.map(q => q.grade)), by_type: tally(bank.map(q => q.type)),
  by_level: tally(bank.map(q => `L${q.difficulty}`)), by_domain: tally(bank.map(q => q.domain)),
  by_unit: tallyTags('unit_tags'), by_topic: tallyTags('topic_tags'), by_method: tallyTags('method_tags'), by_scene: tallyTags('scene_tags'),
  by_year: tally(bank.map(q => q.source?.year)), by_region: tally(bank.map(q => q.source?.region)),
  by_exam_type: tally(bank.map(q => q.source?.exam_type)), by_school: tally(bank.map(q => q.source?.school)),
  with_source_tag: bank.filter(q => q.source?.exam_name || q.source?.tag_raw).length,
  with_images: bank.filter(q => q.has_img || q.images?.length).length,
  labels: { unit: UNITS.length, topic: TOPICS.length, method: METHODS.length, scene: SCENES.length, total: allLabels },
  topics_under_15: Object.entries(tallyTags('topic_tags')).filter(([,n]) => n < 15).map(([name]) => name),
  difficulty_rubric: rubricVersion,
});
fs.writeFileSync(statsPath, JSON.stringify(currentStats, null, 2) + '\n');
fs.writeFileSync(bankPath, JSON.stringify(bank));
let previousReview = {};
try { previousReview = JSON.parse(fs.readFileSync(reportPath, 'utf8')); } catch { /* first run */ }
const correctionSummary = previousReview.correction_summary ?? { questions_rescored: bank.length, formula_markup_edits: stat.formulaEdits, questions_with_formula_markup_edits: 0, fill_answers_recovered: stat.fillAnswersExtracted, choice_keys_recovered: stat.choiceKeysRecovered, type_reclassifications: stat.typeChanges, tag_assignments_changed: stat.tagsChanged, difficulty_levels_changed: 0 };
const report = { generated_at: new Date().toISOString(), rubric: rubricVersion, label_count: allLabels, label_system: { unit: UNITS.length, topic: TOPICS.length, method: METHODS.length, scene: SCENES.length }, changes_this_run: stat, correction_summary: correctionSummary,
  current_corpus: { auto_gradable_blanks: bank.filter(q => q.type === '填空' && q.blank_answers?.length === q.blanks_n && q.blanks_n > 0).length, fill_questions: bank.filter(q => q.type === '填空').length, choice_questions_without_key: bank.filter(q => ['单选','多选'].includes(q.type) && !q.choice_key).length, questions_needing_review: bank.filter(q => q.quality_flags?.some(x => x.startsWith('needs_review'))).length, repeated_capital_tokens_flagged: bank.filter(q => q.quality_flags?.includes('needs_review_ocr_duplicate')).length },
  limitations: ['全库重新运行了可复现的规则分类、公式排版归一和难度估计，不等同于逐题人工审校。', '选择答案只有在选项结构和答案文本明确匹配时才恢复；图片内选项/答案继续标记待复核。', '填空答案仅从明确的“答案为”结尾按可见空数严格提取，含歧义或不匹配时保留自评。', 'OCR 重复大写字母只标记复核，不自动删字，以免改变有效物理符号。'] };
fs.writeFileSync(reportPath, JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({ questions: bank.length, labels: report.label_system, stats: { formulaEdits: stat.formulaEdits, fillAnswersExtracted: stat.fillAnswersExtracted, choiceKeysRecovered: stat.choiceKeysRecovered, typeChanges: stat.typeChanges, tagsChanged: stat.tagsChanged, difficulty: stat.difficulty, unresolved: stat.unresolved } }, null, 2));
