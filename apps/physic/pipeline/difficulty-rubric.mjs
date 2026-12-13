import * as cheerio from 'cheerio';

const TYPE_POINTS = {
  '单选': 0,
  '多选': 3,
  '填空': 2,
  '作图': 3,
  '实验探究': 5,
  '计算': 5,
  '综合分析': 7,
};

const TASK_SIGNALS = [
  ['实验设计', 9, /设计.{0,16}(实验|方案|电路)|改进.{0,10}(实验|装置)|实验步骤|实验方案/],
  ['数据推理', 6, /根据.{0,18}(图像|图象|表格|数据)|图像|图象|表格/],
  ['关系式推导', 9, /推导|求.{0,8}(表达式|关系式)|导出.{0,8}(公式|表达式)/],
  ['因果解释', 5, /为什么|原因|分析.{0,10}(原因|现象|变化)|解释.{0,10}(原因|现象)|说明.{0,10}(原因|理由)/],
  ['多条件推理', 6, /分别.{0,12}(当|时)|不同.{0,10}(情况下|状态)|两种情况下|若.{0,16}则|先.{0,12}再/],
  ['比较与极值', 5, /比较|最大|最小|取值范围|不超过|至少|至多|临界/],
];

function plain(html) {
  return cheerio.load(html || '', null, false).text().replace(/\s+/g, ' ').trim();
}
function count(re, text) {
  re.lastIndex = 0;
  const n = [...text.matchAll(re)].length;
  re.lastIndex = 0;
  return n;
}

// Score visible question demands—not answer/explanation length, source tier, or OCR flags.
// Image contents are not interpreted; relevant figures add only a small uncertainty-aware cue.
export function scoreDifficulty(row) {
  const stemText = plain(row.stem);
  const optionText = (row.options || []).map(option => plain(option.html)).join(' ');
  const text = `${stemText} ${optionText}`.trim();
  const typePoints = TYPE_POINTS[row.type] ?? 3;
  const subparts = Math.max(0, Math.min(7, Number(row.subs) || count(/(?:[（(][1-9][）)]|⑴|⑵|⑶|⑷|⑸|⑹|⑺)/g, stemText)));
  const visibleBlanks = count(/_{2,}|＿{2,}/g, stemText);
  const blanks = Math.max(visibleBlanks, Number(row.blanks_n) || 0);
  const signals = TASK_SIGNALS.filter(([, , pattern]) => pattern.test(text));
  const calculationSteps = Math.min(5, count(/计算|求出|求得|求解|算出|是多少|多大/g, text));
  const numericInputs = Math.min(6, count(/[+-]?\d+(?:\.\d+)?\s*(?:km\/h|m\/s|cm|mm|km|kg|g|mg|kN|N|kJ|J|kW|W|V|A|Ω|kPa|Pa|℃|°C|mL|L|cm²|m²|cm³|m³|N\/kg|kg\/m³)/gi, text));
  const formulaCues = Math.min(5, count(/=|≈|≤|≥|×|\\times|\\frac/g, text));
  const topicCount = new Set(row.tags?.topic_tags || []).size;
  const imageEvidence = /<img\b/i.test(row.stem || '') && /如图|图中|图像|图象/.test(stemText);
  const lengthPoints = text.length > 600 ? 3 : text.length > 350 ? 2 : text.length > 180 ? 1 : 0;

  let score = 6 + typePoints
    + Math.min(15, Math.max(0, subparts - 1) * 2.5)
    + Math.min(9, Math.max(0, blanks - 1) * 1.5)
    + signals.reduce((sum, [, points]) => sum + points, 0)
    + calculationSteps * 2.5
    + numericInputs * 0.8
    + formulaCues * 0.8
    + Math.min(6, Math.max(0, topicCount - 1) * 2)
    + (imageEvidence ? 2 : 0)
    + lengthPoints;
  score = Math.max(0, Math.min(100, score));

  const reasons = [`基准分：6`, `题型基准：${row.type} +${typePoints}`, `综合复杂度分：${score.toFixed(1)}`];
  if (subparts > 1) reasons.push(`多小问：+${Math.min(15, (subparts - 1) * 2.5).toFixed(1)}（${subparts} 问）`);
  if (blanks > 1) reasons.push(`多空任务：+${Math.min(9, (blanks - 1) * 1.5).toFixed(1)}（${blanks} 空）`);
  if (signals.length) reasons.push(...signals.map(([name, points]) => `${name}：+${points}`));
  if (calculationSteps) reasons.push(`计算/求解指令：+${(calculationSteps * 2.5).toFixed(1)}（${calculationSteps} 项）`);
  if (numericInputs) reasons.push(`题干给定量：+${(numericInputs * 0.8).toFixed(1)}（${numericInputs} 项）`);
  if (formulaCues) reasons.push(`公式/关系符号：+${(formulaCues * 0.8).toFixed(1)}（${formulaCues} 项）`);
  if (topicCount > 1) reasons.push(`跨专题线索：+${Math.min(6, (topicCount - 1) * 2).toFixed(1)}（${topicCount} 项）`);
  if (imageEvidence) reasons.push('题图参与作答：+2（图像内容未由难度模型解读）');
  if (lengthPoints) reasons.push(`可读题干长度信号：+${lengthPoints}（仅弱特征）`);
  return { score: Number(score.toFixed(1)), reasons };
}

// Fixed, interpretable score bands; unchanged when the bank grows or its mix shifts.
// They are rubric estimates, not empirical response-rate calibrations.
export const DIFFICULTY_CUTS = [12, 19, 30, 44];
export function difficultyLevel(score) {
  return 1 + DIFFICULTY_CUTS.filter(cut => score > cut).length;
}

// Manual difficulty judgments are never overwritten by an automatic rubric.
export function assignDifficultyLevels(rows) {
  for (const row of rows) {
    if (row.difficulty_source !== 'manual_review' && Number.isFinite(row.difficulty_score)) {
      row.difficulty = difficultyLevel(row.difficulty_score);
    }
  }
  return [...DIFFICULTY_CUTS];
}
