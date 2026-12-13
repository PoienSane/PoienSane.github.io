import * as cheerio from 'cheerio';
import { TOPICS } from './taxonomy.mjs';

// The same closed, canonical topic set is shared by every import path. Enrichment
// only rechecks question-stem evidence; answers and explanations never add tags.
export function enrichQuestion(row) {
  const html = row.stem + ' ' + row.options.map(x => x.html).join(' ');
  const text = cheerio.load(html, null, false).text().replace(/\s+/g, ' ');
  const tags = TOPICS.filter(([, re]) => {
    re.lastIndex = 0;
    const found = re.test(text);
    re.lastIndex = 0;
    return found;
  }).map(([name]) => name);
  row.tags.topic_tags = [...new Set(tags)];
  return row;
}

// Shared, explainable v2 difficulty estimate. This is a rule-based estimate,
// not a manual judgment or a measured item-difficulty statistic.
export function estimateDifficulty(row) {
  const text = cheerio.load(row.stem + ' ' + row.options.map(o => o.html).join(' '), null, false).text().replace(/\s+/g, ' ');
  const typeBase = { '单选': .15, '多选': .55, '填空': .35, '作图': .55, '实验探究': .85, '计算': .9, '综合分析': .8 }[row.type] ?? .55;
  const subs = Math.max(0, Math.min(6, Number(row.subs) || 0));
  const visibleBlanks = (text.match(/_{2,}|＿{2,}/g) || []).length;
  const blanks = Math.max(visibleBlanks, Number(row.blanks_n) || 0);
  const features = [
    ['多状态变化', /状态.{0,6}(变化|切换)|分别.{0,12}(当|时)|不同.{0,8}(情况下|状态)/],
    ['极值范围推理', /最大|最小|取值范围|不超过|至少|至多|临界/],
    ['实验设计或改进', /设计.{0,12}(实验|方案|电路)|改进.{0,8}(实验|装置)|实验步骤/],
    ['关系式或推导', /求.{0,8}(表达式|关系式)|推导|多种.{0,6}方法/],
    ['数据或图像分析', /根据.{0,12}(图像|图象|表格|数据)|图像|图象|表格/],
    ['解释原因', /分析.{0,8}(原因|现象|变化)|说明.{0,8}(原因|理由)|解释.{0,8}(原因|现象)/],
  ].filter(([, re]) => re.test(text));
  const topics = new Set(row.tags?.topic_tags || []).size;
  const methods = new Set(row.tags?.method_tags || []).size;
  let score = 1.05 + typeBase + Math.min(subs * .18, .9) + Math.min(Math.max(0, blanks - 1) * .10, .75)
    + Math.min(features.length * .28, 1.2) + Math.min(Math.max(0, topics - 1) * .12, .48)
    + Math.min(Math.max(0, methods - 1) * .10, .3) + (/<img\b/.test(row.stem) ? .2 : 0)
    + (text.length > 500 ? .25 : text.length > 220 ? .12 : 0);
  score = Math.max(1, Math.min(5, score));
  row.difficulty_score = Number(score.toFixed(2));
  row.difficulty = score < 1.8 ? 1 : score < 2.45 ? 2 : score < 3.15 ? 3 : score < 3.9 ? 4 : 5;
  row.difficulty_source = 'rule_heuristic_v2';
  row.difficulty_reasons = [`题型权重：${row.type}`, `题干长度：${text.length} 字`];
  if (subs) row.difficulty_reasons.push(`识别到 ${subs} 个小问`);
  if (blanks) row.difficulty_reasons.push(`识别到 ${blanks} 个空`);
  if (features.length) row.difficulty_reasons.push(...features.map(([name]) => name));
  if (topics > 1) row.difficulty_reasons.push(`跨专题线索 ${topics} 项`);
  if (/<img\b/.test(row.stem)) row.difficulty_reasons.push('含题图（图像信息需结合题图核验）');
  return row;
}
