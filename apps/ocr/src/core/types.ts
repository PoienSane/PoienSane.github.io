// 统一文档模型 (IR)
export type Box = [number, number, number, number]
export type Flag = 'lowconf' | 'confusable' | 'dupcheck' | 'autofix' | 'locked' | 'protected' | 'invalid' | 'disagree' | 'user'
export interface Alt { text: string; p: number }
export type CharSrc = 'textlayer' | 'engineA' | 'engineB' | 'vote' | 'user' | 'space'
export interface Fix {
  kind: 'dedupe' | 'confusable' | 'lm' | 'space'
  from: string; to: string; reason: string; gain: number; visP: number
  restore?: Char // 去重时被删除的字符
}
export interface Char {
  text: string; box: Box; conf: number; alts: Alt[]; src: CharSrc; flags: Flag[]
  fix?: Fix; p?: number // 空格字符的概率
}
export type Script = 'cjk' | 'latin' | 'mixed'
export interface Para { start: number; end: number; indentFirst: number; indentLeft: number; align: 'left' | 'center' | 'right' | 'justify'; kind?: 'list' | 'title' | 'text' }
export interface Line {
  id: string; box: Box; angle: number; script: Script; chars: Char[]
  e: number // 1em 估计 (px)
  bold?: boolean; italic?: boolean
  src: 'textlayer' | 'ocr'; views?: number
  quad?: { cx: number; cy: number; w: number; h: number; ang: number }
  vertical?: boolean
  engines?: string[]
}
export interface Cell { r: number; c: number; rs: number; cs: number; box: Box; lines: Line[] }
export interface Table { rows: number; cols: number; cells: Cell[]; ruled: boolean }
export type BlockType = 'text' | 'table' | 'figure' | 'header' | 'footer' | 'title' | 'list'
export interface Block { id: string; type: BlockType; box: Box; order: number; lines: Line[]; paras: Para[]; table?: Table }
export interface FieldIssue { kind: string; text: string; ok: boolean; msg: string; lineId?: string; suggestions?: string[]; start?: number }
export interface PageStats { ms: number; lines: number; chars: number; lowconf: number; fixes: number; cascade: number; engine: string; backend: string; skew: number; orient: number; arm?: string }
export interface AnnotationStroke { points: [number, number][]; color: string; width: number; opacity?: number }
export type PageSource = 'textlayer' | 'ocr' | 'mixed'
export type PageStatus = 'idle' | 'queued' | 'running' | 'done' | 'error'
export interface Page {
  id: string; srcId: string; srcIndex: number // 来源文件与页索引
  width: number; height: number; scale: number // scale: px / pt
  rotation: number
  source: PageSource; status: PageStatus; error?: string
  blocks: Block[]
  issues: FieldIssue[]
  stats?: PageStats
  annotations?: AnnotationStroke[]
  bookmarked?: boolean
  blank?: boolean
  redacted?: boolean
  edited?: boolean
  hasImage: boolean
  imgVer: number
  textlayerCoverage?: number
  pageKind?: string
  skew?: number
}
export interface SourceFile { id: string; name: string; kind: 'pdf' | 'image' | 'docx'; size: number }
export interface Doc { id: string; name: string; pages: Page[]; sources: SourceFile[]; patchVersion: string }

export const lineText = (l: Line) => l.chars.map((c) => c.text).join('')
export function allLines(p: Page): Line[] {
  const out: Line[] = []
  for (const b of p.blocks) {
    for (const l of b.lines) out.push(l)
    if (b.table) for (const c of b.table.cells) for (const l of c.lines) out.push(l)
  }
  return out
}
export const isCJK = (c: string) => /[\u2e80-\u303f\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff\uff00-\uffef\uac00-\ud7af]/.test(c)
export const isHan = (c: string) => /[\u3400-\u9fff\uf900-\ufaff]/.test(c)
export const isLatinCh = (c: string) => /[A-Za-z0-9]/.test(c)
