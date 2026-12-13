import assert from 'node:assert/strict';
import { UNITS, TOPICS, METHODS, SCENES } from '../pipeline/taxonomy.mjs';

const labels = [
  ...UNITS.map(x => x.name),
  ...TOPICS.map(x => x[0]),
  ...METHODS.map(x => x[0]),
  ...SCENES.map(x => x[0]),
];
assert(labels.length >= 95 && labels.length <= 110, `taxonomy should stay near 100 labels, got ${labels.length}`);
assert.equal(new Set(labels).size, labels.length, 'taxonomy labels must be unique');
assert(!labels.some(x => x.startsWith('来源分类：')), 'source category is metadata, not a canonical subject tag');
const byName = new Map([...TOPICS, ...METHODS, ...SCENES]);
const samples = new Map([
  ['浮力称重法', '用弹簧测力计测出金属块浸没时的示数'],
  ['摩擦力影响因素', '探究压力和接触面粗糙程度对摩擦力的影响'],
  ['液体压强计算与应用', '液体内部压强随深度的变化'],
  ['眼睛与视力矫正', '近视眼需要佩戴凹透镜矫正'],
  ['摩擦起电与电荷', '摩擦过的气球带电并吸引小纸片'],
  ['光的折射与视深', '池底看起来变浅是光的折射'],
  ['汽化与液化', '水沸腾时发生汽化'],
  ['电表量程与读数', '电压表量程与示数读数'],
]);
for (const [tag, text] of samples) assert(byName.get(tag).test(text), `${tag} should match its representative evidence`);
console.log(`canonical taxonomy OK: ${labels.length} labels (${UNITS.length} units, ${TOPICS.length} topics, ${METHODS.length} methods, ${SCENES.length} contexts)`);
