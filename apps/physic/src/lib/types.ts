export interface Q {
  id: string;
  source: {
    site: string; site_domain: string; url: string; fetched_at: string;
    exam_name: string | null; school: string | null; region: string | null; year: number | null; exam_type: string | null; tag_raw: string | null;
  };
  textbook: string[];
  grade: string; grade_rj: string | null; unit: string | null; unit_rj: string | null; unit_name: string | null; domain: string;
  type: string; score: number | null;
  stem: string;
  options: { key: string; html: string }[];
  answer: string; ans_text: string; choice_key: string | null; blanks_n: number; blank_answers: string[];
  analysis: string; subs: number;
  difficulty: number; difficulty_source: string; difficulty_score: number | null; difficulty_reasons?: string[];
  tags: { unit_tags: string[]; topic_tags: string[]; method_tags: string[]; scene_tags: string[] };
  tag_confidence: string; answer_status: string; quality_flags: string[]; quality_notes?: string[];
  has_img: boolean; images: { name: string; w: number; h: number }[];
  simhash: string; source_alt?: string[]; search: string;
  /** 导入时从题干尾部分离的来源预览，仅用于质量复核，不应出现在考试题干中。 */
  crawler_leaked_tail?: string | null;
}
export interface PaperItem {
  q: Q;
  score: number;
  /** 题号（大题号；填空大题内的各小问共用题号） */
  no: number;
  /** 填空题大题内的小问序号，1 起 */
  sub?: number;
  /** 该小问包含的空数 */
  blanks?: number;
}
export interface PaperGroup {
  no: number;
  items: PaperItem[];
  score: number;
  blanks: number;
}
export interface PaperSection {
  title: string;
  type: string;
  items: PaperItem[];
  each: number;
  /** 填空题等「一道大题含多个小问」的分组；其他题型为空 */
  groups?: PaperGroup[];
  /** blank = 每空分值，item = 每题分值 */
  unit?: "blank" | "item";
  blanks?: number;
}
export interface PaperResult {
  meta: { preset: string; seed: number; title: string; total: number; minutes: number; grade: string; units: string[] };
  sections: PaperSection[];
  report: {
    ok: boolean;
    byType: Record<string, number>;
    byDomain: Record<string, number>;
    byLevel: Record<string, number>;
    avgDifficulty: number;
    duplicates: number;
    gaps: string[];
    blueprint: string;
    structure: string;
    coverage: { units: number; unitTotal: number; topics: number; topicTotal: number; missing: string[] };
  };
}
