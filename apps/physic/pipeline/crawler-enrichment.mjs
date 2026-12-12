// Optional additional topic suggestions; these are heuristic, not verified.
import * as cheerio from 'cheerio';
const TOPICS = [
  // Fine-grained concepts supplement, rather than replace, the broader topics.
  // Evidence is restricted to the question and options by the importer.
  ['同种电荷相斥、异种电荷相吸', /同种电荷|异种电荷|电荷间的相互作用/],
  ['摩擦起电', /摩擦起电|摩擦.{0,12}(带电|电荷)|摩擦过的.{0,8}(气球|塑料)/],
  ['电流方向与电荷移动', /电流方向|电荷的定向移动|电荷定向移动/],
  ['开路与短路', /开路|断路|短路/],
  ['电压表测量对象', /电压表.{0,15}(测量|测的是|两端|示数)|电压表测|电压表的示数/],
  ['电表量程与读数', /(?:电流表|电压表).{0,20}(?:量程|读数|示数)|(?:量程|示数).{0,12}(?:电流表|电压表)/],
  ['杠杆力臂与平衡', /杠杆.{0,15}平衡|动力臂|阻力臂|杠杆.{0,10}力臂/],
  ['光的折射与视深', /折射|看.{0,8}(?:池底|水底).{0,8}浅|池水.{0,8}(?:深|浅)/],
  ['声音音调与频率', /音调|振动频率|频率.{0,8}(?:高低|声音)/],
  ['天平调节与读数', /天平.{0,12}(?:平衡|游码|读数|砝码)|平衡螺母/],
  ['能量转化与转移', /能量转化|能量转移|转化为.{0,8}能|(?:动能|势能|内能).{0,8}转化/],
  ['燃料完全燃烧放热', /(?:燃料|木柴|煤油|汽油|酒精).{0,16}(?:热值|完全燃烧)|热值/],
  ['液体压强计', /液体压强计|压强计|U形管.{0,10}(?:液面|高度差)/],
];
export function enrichQuestion(row) {
  const html = row.stem + ' ' + row.options.map(x => x.html).join(' ');
  const text = cheerio.load(html, null, false).text().replace(/\s+/g, ' ');
  row.tags.topic_tags = [...new Set([...row.tags.topic_tags, ...TOPICS.filter(([,re]) => re.test(text)).map(([name]) => name)])];
  return row;
}

// Transparent estimates use task structure, not solution length, image presence,
// source category or raw occurrences of words such as “最大”. They remain
// suggestions: a diagram may carry information that text alone cannot assess.
export function estimateDifficulty(row) {
  const text = cheerio.load(row.stem + ' ' + row.options.map(o => o.html).join(' '), null, false).text().replace(/\s+/g, ' ');
  const features = [
    ['多状态变化', /(?:闭合|断开).{0,35}(?:再|然后|改为|变化|另一个|再次)|(?:滑片|活塞).{0,20}(?:移动|向左|向右|变化)/, 0.55],
    ['极值范围推理', /(?:求|计算|确定|分析|变化).{0,20}(?:最大|最小|范围|取值)|(?:最大|最小|范围|取值).{0,15}(?:求|计算|范围|阻值|功率)/, 0.55],
    ['实验设计或改进', /设计.{0,18}(?:实验|方案|电路)|改进.{0,12}(?:实验|装置|方案)|实验步骤/, 0.65],
    ['关系式或推导', /推导|表达式|关系式|用.{0,25}(?:表示|表达)/, 0.55],
    ['数据或图像分析', /(?:分析|比较|根据).{0,18}(?:数据|表格|图像|图象|图线)|(?:数据|图像|图象).{0,18}(?:分析|比较|得出)/, 0.45],
    ['解释原因', /解释|分析.{0,10}(?:原因|理由)|说明.{0,10}(?:原因|理由)/, 0.25],
    ['定量计算', /计算|求出|求得|求[：:]/, 0.2],
  ].filter(([,re]) => re.test(text));
  const base = {单选:1.25,多选:1.75,填空:1.35,作图:1.55,实验探究:2.05,计算:2.05,综合分析:1.75}[row.type] ?? 1.75;
  const subs = Math.min(Math.max(0, row.subs - 1) * 0.35, 1.4);
  const blanks = row.blanks_n >= 5 ? 0.35 : row.blanks_n >= 2 ? 0.15 : 0;
  // Diagram reading can add a small burden, but cannot establish its difficulty.
  const diagram = /<img\b/.test(row.stem) ? 0.2 : 0;
  const featureScore = Math.min(features.reduce((sum, [, , weight]) => sum + weight, 0), 1.6);
  const score = base + subs + blanks + diagram + featureScore;
  row.difficulty_score = +score.toFixed(2);
  row.difficulty = score < 1.5 ? 1 : score < 2.55 ? 2 : score < 3.2 ? 3 : score < 3.9 ? 4 : 5;
  row.difficulty_source = 'rule_heuristic';
  row.difficulty_reasons = [`题型：${row.type}`, ...(row.subs >= 2 ? [`${row.subs} 个连续小问`] : []), ...(row.blanks_n >= 5 ? [`${row.blanks_n} 个可见空`] : []), ...features.map(([name]) => name)];
  if (/<img\b/.test(row.stem)) row.difficulty_reasons.push('含图：规则无法理解图中信息，难度待核');
  return row;
}
