import assert from 'node:assert/strict';
import { scoreDifficulty, difficultyLevel, assignDifficultyLevels, DIFFICULTY_CUTS } from '../pipeline/difficulty-rubric.mjs';

assert.deepEqual(DIFFICULTY_CUTS, [12, 19, 30, 44]);
assert.deepEqual([12, 12.1, 19, 19.1, 30, 30.1, 44, 44.1].map(difficultyLevel), [1, 2, 2, 3, 3, 4, 4, 5]);
const simple = { type: '单选', stem: '水的沸点是多少？', options: [] };
const multiple = { ...simple, type: '多选' };
const multistep = { type: '实验探究', subs: 4, blanks_n: 2, stem: '设计实验，分析图像数据，说明原因，并求出电阻的最大范围。', options: [] };
assert(scoreDifficulty(multiple).score > scoreDifficulty(simple).score);
assert(scoreDifficulty(multistep).score > scoreDifficulty(multiple).score);
assert.equal(scoreDifficulty({ ...simple, answer: '解析'.repeat(1000) }).score, scoreDifficulty(simple).score);
const rows = [
  { difficulty_score: 10, difficulty: 5, difficulty_source: 'rule_heuristic_v3' },
  { difficulty_score: 20, difficulty: 1, difficulty_source: 'rule_heuristic_v3' },
  { difficulty_score: null, difficulty: 4, difficulty_source: 'manual_review' },
];
assignDifficultyLevels(rows);
assert.deepEqual(rows.map(row => row.difficulty), [1, 3, 4]);
console.log('difficulty rubric tests passed');
