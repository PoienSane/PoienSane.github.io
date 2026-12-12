import type { Store } from './store';

/** Count each recorded question once. Mastered mistakes remain in history but
 * are not actionable recommendations. No claim of measured mastery. */
export function topicInsights(store: Pick<Store, 'rec' | 'mastered'>) {
  const mastered = new Set(store.mastered);
  const topics = new Map<string, { n: number; wrong: number; actionable: number }>();
  for (const [id, record] of Object.entries(store.rec)) {
    if (!record || !Array.isArray(record.topics) || (record.r !== 0 && record.r !== 1)) continue;
    for (const topic of new Set(record.topics.filter(t => typeof t === 'string' && t.trim()))) {
      const row = topics.get(topic) ?? {n:0, wrong:0, actionable:0};
      row.n++;
      if (record.r === 0) { row.wrong++; if (!mastered.has(id)) row.actionable++; }
      topics.set(topic, row);
    }
  }
  return [...topics].map(([topic, row]) => ({topic, ...row, priority: row.actionable * (row.wrong + 1) / (row.n + 2)}))
    .filter(row => row.actionable > 0)
    .sort((a,b) => b.priority - a.priority || b.actionable - a.actionable || a.topic.localeCompare(b.topic));
}
