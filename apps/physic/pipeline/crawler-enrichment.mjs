import * as cheerio from 'cheerio';
import { TOPICS } from './taxonomy.mjs';
import { scoreDifficulty, difficultyLevel } from './difficulty-rubric.mjs';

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

// Shared, explainable rule estimate: not a manual judgment or measured response rate.
export function estimateDifficulty(row) {
  const result = scoreDifficulty(row);
  row.difficulty_score = result.score;
  row.difficulty = difficultyLevel(result.score);
  row.difficulty_source = 'rule_heuristic_v3';
  row.difficulty_reasons = result.reasons;
  return row;
}
