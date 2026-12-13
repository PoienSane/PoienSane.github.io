// Apply only reviews bound to the complete source record. This is deliberately
// separate from the heuristic importer so old published data remains reproducible.
import crypto from 'node:crypto';
import fs from 'node:fs';
import { UNITS, TOPICS, METHODS, SCENES } from './taxonomy.mjs';

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map(k => [k, canonical(value[k])]));
  return value;
}
export function reviewFingerprint(source) {
  return crypto.createHash('sha256').update(JSON.stringify(canonical(source))).digest('hex');
}
export function loadManualReviews(paths) {
  const reviews = new Map();
  for (const path of paths) for (const r of JSON.parse(fs.readFileSync(path, 'utf8'))) {
    if (!/^crawler_[a-f0-9]{32}$/.test(r.id) || reviews.has(r.id) || !/^[a-f0-9]{64}$/.test(r.source_record_sha256)) throw Error(`无效或重复人工审核：${r.id}`);
    reviews.set(r.id, r);
  }
  return reviews;
}
const MANUAL_TAG_GROUPS = {
  unit_tags: new Set(UNITS.map(x => x.name)),
  topic_tags: new Set(TOPICS.map(([name]) => name)),
  method_tags: new Set(METHODS.map(([name]) => name)),
  scene_tags: new Set(SCENES.map(([name]) => name)),
};
const MANUAL_TAG_ALIASES = {
  '欧姆定律': ['unit_tags', '欧姆定律'], '电流测量': ['unit_tags', '电路·电流·电压·电阻'], '安全用电': ['unit_tags', '家庭电路与安全用电'], '摩擦起电': ['topic_tags', '摩擦起电与电荷'], '电荷': ['topic_tags', '摩擦起电与电荷'], '电荷相互作用': ['topic_tags', '摩擦起电与电荷'], '同种电荷相斥': ['topic_tags', '摩擦起电与电荷'], '异种电荷相吸': ['topic_tags', '摩擦起电与电荷'],
  '电路识图': ['topic_tags', '电路识别与设计'], '实物电路识图': ['topic_tags', '电路识别与设计'], '电磁识图': ['topic_tags', '电路识别与设计'], '串联电路': ['topic_tags', '电路识别与设计'], '并联电路': ['topic_tags', '电路识别与设计'], '并联电路识别': ['topic_tags', '电路识别与设计'], '开关切换': ['method_tags', '多状态(开关/滑片)'],
  '电压表测量对象': ['topic_tags', '电表量程与读数'], '电压表读数': ['topic_tags', '电表量程与读数'], '电压表量程': ['topic_tags', '电表量程与读数'], '电压表连接': ['topic_tags', '电表量程与读数'], '电压表使用': ['topic_tags', '电表量程与读数'], '电流表量程': ['topic_tags', '电表量程与读数'], '电流表读数': ['topic_tags', '电表量程与读数'], '电流表接线': ['topic_tags', '电表量程与读数'], '电表量程': ['topic_tags', '电表量程与读数'], '电表量程与读数': ['topic_tags', '电表量程与读数'], '电学仪器': ['topic_tags', '电表量程与读数'], '量程和分度值': ['topic_tags', '电表量程与读数'], '分度值': ['topic_tags', '电表量程与读数'], '试触法': ['topic_tags', '电表量程与读数'], '3V量程': ['topic_tags', '电表量程与读数'],
  '滑动变阻器': ['topic_tags', '动态电路'], '开路与短路': ['topic_tags', '电路故障分析'], '家庭电路故障': ['topic_tags', '电路故障分析'],
  '杠杆平衡条件': ['topic_tags', '杠杆平衡'], '杠杆力臂与力的方向': ['topic_tags', '杠杆平衡'], '多力杠杆': ['topic_tags', '杠杆平衡'],
  '光的折射': ['topic_tags', '光的折射与视深'], '水中物体视深': ['topic_tags', '光的折射与视深'], '折射角与入射角': ['topic_tags', '光的折射与视深'], '光路可逆': ['topic_tags', '光的折射与视深'],
  '音调': ['topic_tags', '音调响度与音色'], '频率': ['topic_tags', '音调响度与音色'], '琴弦松紧': ['topic_tags', '音调响度与音色'], '声音特征': ['topic_tags', '音调响度与音色'], '声音音调': ['topic_tags', '音调响度与音色'],
  '燃料热值比较': ['topic_tags', '燃料热值'], '燃料热值': ['topic_tags', '燃料热值'], '热传递': ['topic_tags', '内能与改变内能'], '热量计算': ['topic_tags', '比热容与热量计算'], '比热容': ['topic_tags', '比热容与热量计算'],
  '重力势能': ['topic_tags', '机械能及其转化'], '动能': ['topic_tags', '机械能及其转化'], '弹性势能': ['topic_tags', '机械能及其转化'], '机械能': ['topic_tags', '机械能及其转化'], '机械能转化': ['topic_tags', '机械能及其转化'], '滑轮组': ['topic_tags', '滑轮组机械效率'], '滑轮组识图': ['topic_tags', '滑轮组机械效率'], '机械效率': ['topic_tags', '滑轮组机械效率'], '机械功计算': ['topic_tags', '功和功率'], '功率计算': ['topic_tags', '功和功率'],
  '固体压强': ['topic_tags', '压力与固体压强计算'], '液体压强': ['topic_tags', '液体压强计算与应用'], '液体压强计': ['topic_tags', '液体压强计算与应用'], '阿基米德原理': ['topic_tags', '阿基米德原理'], '浮力计算': ['topic_tags', '浮力称重法'],
  '控制变量': ['method_tags', '控制变量法'], '控制变量法': ['method_tags', '控制变量法'], '图像分析': ['method_tags', '图像法'], '实验数据分析': ['method_tags', '图表数据处理'], '实验数据纠错': ['method_tags', '图表数据处理'], '实验数据归纳': ['method_tags', '图表数据处理'], '单位换算': ['method_tags', '单位换算法'], '实验对照': ['method_tags', '对照实验法'],
  '家庭生活情境': ['scene_tags', '生活情境'], '航天情境': ['scene_tags', 'STSE/科技情境'],
};

export function applyManualReview(source, row, reviews) {
  const review = reviews.get(row.id);
  if (!review) return row;
  const flag = name => { if (!row.quality_flags.includes(name)) row.quality_flags.push(name); };
  if (review.source_record_sha256 !== reviewFingerprint(source)) {
    flag('needs_review_manual_stale');
    flag('needs_review_physics');
    row.choice_key = null;
    row.quality_notes.push('人工审核的源记录已变化，未应用原审核结果；暂停自动判分。');
    return row;
  }
  if (review.status !== 'manually_reviewed' || (review.issues || []).length) {
    flag('needs_review_physics');
    row.choice_key = null;
    row.quality_notes.push(...(review.issues || []).map(x => `人工审核发现：${x}`));
    return row;
  }
  if (!['填空','单选','多选','作图','实验探究','计算','综合分析'].includes(review.manual_type) ||
      !Number.isInteger(review.manual_difficulty) || review.manual_difficulty < 1 || review.manual_difficulty > 5 ||
      !Array.isArray(review.manual_tags) || !review.manual_tags.every(x => typeof x === 'string' && x.trim()) ||
      !Number.isInteger(review.manual_visible_blanks) || review.manual_visible_blanks < 0) throw Error(`人工审核字段无效：${row.id}`);
  row.type = review.manual_type;
  row.difficulty = review.manual_difficulty;
  row.difficulty_source = 'manual_review';
  row.difficulty_score = null;
  row.difficulty_reasons = [review.difficulty_evidence || review.reasoning];
  const manualUnmapped = [];
  for (const rawTag of review.manual_tags) {
    const tag = rawTag.trim();
    let target = MANUAL_TAG_ALIASES[tag] ?? null;
    if (!target) {
      for (const [group, labels] of Object.entries(MANUAL_TAG_GROUPS)) if (labels.has(tag)) { target = [group, tag]; break; }
    }
    if (!target || !MANUAL_TAG_GROUPS[target[0]]?.has(target[1])) { manualUnmapped.push(tag); continue; }
    row.tags[target[0]] = [...new Set([...(row.tags[target[0]] || []), target[1]])];
  }
  if (manualUnmapped.length) row.quality_notes.push(`人工审核细分线索（仅作备注，未加入统一筛选标签）：${[...new Set(manualUnmapped)].join('、')}`);
  if (row.blanks_n !== review.manual_visible_blanks) {
    // Do not silently invent or hide inputs: markup must be corrected separately.
    flag('needs_review_blank_count');
    row.quality_notes.push(`人工核对为${review.manual_visible_blanks}空；现有题干识别${row.blanks_n}空，须先核对可见空位。`);
  }
  row.quality_notes.push('题型、难度与统一标签已人工核对；来源答案状态及其他待核项保持不变。');
  return row;
}
