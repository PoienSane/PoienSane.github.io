import { pgTable, text, integer, boolean, jsonb, index } from "drizzle-orm/pg-core";

export const questions = pgTable(
  "questions",
  {
    id: text("id").primaryKey(),
    grade: text("grade").notNull(),
    unitName: text("unit_name"),
    domain: text("domain").notNull(),
    type: text("type").notNull(),
    difficulty: integer("difficulty").notNull(),
    year: integer("year"),
    region: text("region"),
    examType: text("exam_type"),
    hasImg: boolean("has_img").notNull().default(false),
    simhash: text("simhash"),
    topicTags: text("topic_tags").array().notNull(),
    unitTags: text("unit_tags").array().notNull(),
    methodTags: text("method_tags").array().notNull(),
    sceneTags: text("scene_tags").array().notNull(),
    search: text("search").notNull(),
    data: jsonb("data").notNull(),
  },
  (t) => [index("q_grade_idx").on(t.grade), index("q_type_idx").on(t.type), index("q_diff_idx").on(t.difficulty)],
);

export const bankMeta = pgTable("bank_meta", {
  k: text("k").primaryKey(),
  v: text("v").notNull(),
});
