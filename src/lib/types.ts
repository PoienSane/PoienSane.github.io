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
  difficulty: number; difficulty_source: string; difficulty_score: number;
  tags: { unit_tags: string[]; topic_tags: string[]; method_tags: string[]; scene_tags: string[] };
  tag_confidence: string; answer_status: string; quality_flags: string[];
  has_img: boolean; images: { name: string; w: number; h: number }[];
  simhash: string; source_alt?: string[]; search: string;
}
export interface PaperItem { q: Q; score: number; no: number }
export interface PaperSection { title: string; type: string; items: PaperItem[]; each: number }
export interface PaperResult {
  meta: { preset: string; seed: number; title: string; total: number; minutes: number; grade: string; units: string[] };
  sections: PaperSection[];
  report: { ok: boolean; byType: Record<string, number>; byDomain: Record<string, number>; byLevel: Record<string, number>; avgDifficulty: number; duplicates: number; gaps: string[]; blueprint: string };
}
