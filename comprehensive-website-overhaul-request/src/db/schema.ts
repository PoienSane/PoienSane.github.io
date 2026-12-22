import { pgTable, varchar, timestamp, primaryKey, check } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

const issueTypes = ['难度偏高', '难度偏低', '单元或标签有误', '题干或配图异常', '答案有误'] as const;
const issueSql = sql.raw(issueTypes.map((issue) => `'${issue}'`).join(', '));

export const reports = pgTable('physics_reports', {
  question: varchar('question', { length: 40 }).notNull(),
  issue: varchar('issue', { length: 16 }).notNull(),
  submitted: timestamp('submitted', { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  primaryKey({ columns: [table.question, table.issue] }),
  check('physics_reports_question_id_check', sql`${table.question} ~ '^crawler_[a-f0-9]{32}$'`),
  check('physics_reports_issue_check', sql`${table.issue} in (${issueSql})`),
]);
