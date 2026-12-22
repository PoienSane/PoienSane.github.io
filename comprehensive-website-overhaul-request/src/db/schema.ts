import { pgTable, text, timestamp, primaryKey } from 'drizzle-orm/pg-core';
export const reports=pgTable('physics_reports',{
  question:text('question').notNull(),
  issue:text('issue').notNull(),
  submitted:timestamp('submitted',{withTimezone:true}).defaultNow().notNull()
},t=>[primaryKey({columns:[t.question,t.issue]})]);
