// 文件来源：PDF / 图片 / TIFF / HEIC / DOCX 导入、渲染、原生文字层提取
import type { Img } from '../core/img'
import { lineBoxFromChars, nid } from '../core/structure'
import { loadLexicon } from '../core/lexicon'
import type { Box, Char, Line, Page, SourceFile } from '../core/types'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any
type PdfRuntime = typeof import('pdfjs-dist')
let pdfRuntime: Promise<PdfRuntime> | null = null
async function getPdfRuntime(): Promise<PdfRuntime> {
  if (!pdfRuntime) pdfRuntime = Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?worker'),
  ]).then(([pdfjs, worker]) => {
    try { pdfjs.GlobalWorkerOptions.workerPort = new worker.default() } catch { /* PDF.js may use its own worker fallback */ }
    return pdfjs
  }).catch((error) => { pdfRuntime = null; throw error })
  return pdfRuntime
}

interface SourceEntry { file: SourceFile; blob: Blob; pdf?: Any; frames?: Blob[]; docxText?: string[] }
export const sources = new Map<string, SourceEntry>()
export const pageAssets = new Map<string, { blob: Blob; url: string; enhBlob?: Blob; enhUrl?: string }>()

export interface DocumentOutlineEntry { title: string; pageIndex: number | null; children: DocumentOutlineEntry[] }
export async function getDocumentOutline(sourceId: string): Promise<DocumentOutlineEntry[]> {
  const pdf = sources.get(sourceId)?.pdf
  if (!pdf?.getOutline) return []
  const outline = await pdf.getOutline() as { title?: string; dest?: unknown; items?: unknown[] }[] | null
  if (!outline?.length) return []
  const visit = async (items: typeof outline): Promise<DocumentOutlineEntry[]> => Promise.all(items.map(async (item) => {
    let pageIndex: number | null = null
    try {
      const destination = typeof item.dest === 'string' ? await pdf.getDestination(item.dest) : item.dest
      const ref = Array.isArray(destination) ? destination[0] : null
      if (ref !== null && ref !== undefined) pageIndex = await pdf.getPageIndex(ref)
    } catch { /* PDF outline destinations are optional and may be malformed */ }
    return { title: item.title?.trim() || '未命名书签', pageIndex, children: await visit((item.items ?? []) as typeof outline) }
  }))
  return visit(outline)
}

export function setPageImage(pageId: string, blob: Blob, enh?: Blob) {
  const old = pageAssets.get(pageId)
  if (old) { URL.revokeObjectURL(old.url); if (old.enhUrl) URL.revokeObjectURL(old.enhUrl) }
  pageAssets.set(pageId, { blob, url: URL.createObjectURL(blob), enhBlob: enh, enhUrl: enh ? URL.createObjectURL(enh) : undefined })
}
export function dropPageAssets(pageId: string) {
  const old = pageAssets.get(pageId)
  if (old) { URL.revokeObjectURL(old.url); if (old.enhUrl) URL.revokeObjectURL(old.enhUrl); pageAssets.delete(pageId) }
}

const mkCanvas = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c }
export const canvasToBlob = (c: HTMLCanvasElement, type = 'image/jpeg', q = 0.9) => new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('toBlob 失败'))), type, q))
export function imgToCanvas(img: Img): HTMLCanvasElement {
  const c = mkCanvas(img.w, img.h)
  c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(img.data), img.w, img.h), 0, 0)
  return c
}
export const canvasToImg = (c: HTMLCanvasElement): Img => {
  const d = c.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, c.width, c.height)
  return { w: d.width, h: d.height, data: d.data }
}
export async function blobToImg(b: Blob): Promise<Img> {
  const bmp = await createImageBitmap(b)
  const c = mkCanvas(bmp.width, bmp.height)
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height)
  ctx.drawImage(bmp, 0, 0)
  bmp.close()
  return canvasToImg(c)
}

const newPage = (srcId: string, idx: number, w: number, h: number, scale: number, hasImage = true): Page => ({
  id: nid('p'), srcId, srcIndex: idx, width: w, height: h, scale, rotation: 0, source: 'ocr', status: 'idle',
  blocks: [], issues: [], hasImage, imgVer: 0,
})

/* ---------------- 导入 ---------------- */
export async function importFile(file: File): Promise<{ source: SourceFile; pages: Page[]; textPages?: Page[] }> {
  const relativeName = file.webkitRelativePath || file.name
  const name = relativeName, lower = file.name.toLowerCase()
  const id = nid('s')
  try {
  if (lower.endsWith('.pdf') || file.type === 'application/pdf') {
    const pdfjs = await getPdfRuntime()
    const data = new Uint8Array(await file.arrayBuffer())
    const pdf = await pdfjs.getDocument({ data: data.slice(), isEvalSupported: false }).promise
    if (!pdf.numPages) { await pdf.destroy(); throw new Error('PDF 中没有可读取页面') }
    const src: SourceFile = { id, name, kind: 'pdf', size: file.size }
    sources.set(id, { file: src, blob: file, pdf })
    const pages: Page[] = []
    for (let i = 1; i <= pdf.numPages; i++) {
      const pg = await pdf.getPage(i)
      const vp = pg.getViewport({ scale: 2 })
      pages.push(newPage(id, i - 1, Math.round(vp.width), Math.round(vp.height), 2))
    }
    return { source: src, pages }
  }
  if (lower.endsWith('.docx')) {
    await loadLexicon()
    const mammoth: Any = (await import('mammoth/mammoth.browser.js')).default ?? (await import('mammoth/mammoth.browser.js'))
    const r = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() })
    const paras: string[] = String(r.value).split(/\n{2,}|\n/).map((s: string) => s.trim()).filter(Boolean)
    if (!paras.length) throw new Error('Word 文档中没有可读取的文字内容')
    const src: SourceFile = { id, name, kind: 'docx', size: file.size }
    const pages = docxPages(id, paras)
    if (!pages.length) throw new Error('Word 文档没有可显示的页面')
    sources.set(id, { file: src, blob: file, docxText: paras })
    return { source: src, pages }
  }
  // 图片
  let blob: Blob = file
  const isHeic = /\.(heic|heif)$/i.test(lower) || /image\/hei[cf]/.test(file.type)
  if (isHeic) {
    const conv: Any = (await import('heic2any')).default
    const out = await conv({ blob: file, toType: 'image/jpeg', quality: 0.92 })
    blob = Array.isArray(out) ? out[0] : out
  }
  const frames: Blob[] = []
  if (/\.tiff?$/i.test(lower) || file.type === 'image/tiff') {
    const UTIF: Any = (await import('utif')).default ?? (await import('utif'))
    const buf = await file.arrayBuffer()
    const ifds = UTIF.decode(buf)
    for (const ifd of ifds) {
      UTIF.decodeImage(buf, ifd)
      const rgba = new Uint8ClampedArray(UTIF.toRGBA8(ifd))
      const c = mkCanvas(ifd.width, ifd.height)
      c.getContext('2d')!.putImageData(new ImageData(rgba, ifd.width, ifd.height), 0, 0)
      frames.push(await canvasToBlob(c, 'image/png'))
    }
  } else frames.push(blob)
  if (!frames.length) throw new Error('图片中没有可解码的帧')
  const src: SourceFile = { id, name, kind: 'image', size: file.size }
  sources.set(id, { file: src, blob, frames })
  const pages: Page[] = []
  for (let i = 0; i < frames.length; i++) {
    const bmp = await createImageBitmap(frames[i])
    pages.push(newPage(id, i, bmp.width, bmp.height, 1))
    bmp.close()
  }
  return { source: src, pages }
  } catch (error) {
    const partial = sources.get(id)
    try { await partial?.pdf?.destroy?.() } catch { /* ignore cleanup error */ }
    sources.delete(id)
    throw error
  }
}

function docxPages(srcId: string, paras: string[]): Page[] {
  const W = 794, H = 1123, M = 90, fs = 16, lh = 28
  const pages: Page[] = []
  let page: Page | null = null, y = M
  let lines: Line[] = []
  const flush = () => {
    if (!page) return
    page.blocks = [{ id: nid('b'), type: 'text', box: [M, M, W - M, y], order: 0, lines, paras: lines.map((_, i) => ({ start: i, end: i, indentFirst: 0, indentLeft: 0, align: 'left' as const, kind: 'text' as const })) }]
    pages.push(page)
  }
  for (const p of paras) {
    const per = Math.floor((W - 2 * M) / fs)
    for (let s = 0; s < p.length || s === 0; s += per) {
      if (!page || y + lh > H - M) { flush(); page = newPage(srcId, pages.length, W, H, 1, false); page.source = 'textlayer'; page.status = 'done'; lines = []; y = M }
      const seg = [...p.slice(s, s + per)]
      const chars: Char[] = seg.map((t, i) => ({ text: t, box: [M + i * fs, y, M + (i + 1) * fs, y + fs] as Box, conf: 1, alts: [], src: 'textlayer', flags: [] }))
      lines.push({ id: nid('l'), box: lineBoxFromChars(chars), angle: 0, script: 'mixed', chars, e: fs, src: 'textlayer' })
      y += lh
    }
    y += 8
  }
  flush()
  return pages
}

/* ---------------- 渲染 ---------------- */
export async function renderPage(page: Page, targetDpi: number | 'preview', maxSide = 4200): Promise<{ img: Img; scale: number; canvas: HTMLCanvasElement }> {
  const e = sources.get(page.srcId)!
  if (e.pdf) {
    const pg = await e.pdf.getPage(page.srcIndex + 1)
    const base = pg.getViewport({ scale: 1 })
    let scale = targetDpi === 'preview' ? 2 : targetDpi / 72
    scale = Math.min(scale, maxSide / Math.max(base.width, base.height))
    const vp = pg.getViewport({ scale })
    const c = mkCanvas(Math.round(vp.width), Math.round(vp.height))
    const ctx = c.getContext('2d', { willReadFrequently: true })!
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height)
    await pg.render({ canvasContext: ctx, canvas: c, viewport: vp } as Any).promise
    return { img: canvasToImg(c), scale, canvas: c }
  }
  const frames = e.frames!
  const bmp = await createImageBitmap(frames[page.srcIndex])
  let s = Math.min(1, maxSide / Math.max(bmp.width, bmp.height))
  if (targetDpi === 'preview') s = Math.min(1, 2400 / Math.max(bmp.width, bmp.height))
  const c = mkCanvas(Math.round(bmp.width * s), Math.round(bmp.height * s))
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height)
  ctx.drawImage(bmp, 0, 0, c.width, c.height)
  bmp.close()
  return { img: canvasToImg(c), scale: s, canvas: c }
}

/** 为尚无图像的页面生成预览（不做 OCR） */
export async function ensurePreview(page: Page): Promise<string | null> {
  if (!page.hasImage) return null
  const a = pageAssets.get(page.id)
  if (a) return a.url
  const { canvas } = await renderPage(page, 'preview')
  const blob = await canvasToBlob(canvas, 'image/jpeg', 0.85)
  setPageImage(page.id, blob)
  return pageAssets.get(page.id)!.url
}

/* ---------------- PDF 原生文字层 ---------------- */
export interface TextLayerResult {
  lines: Line[]; chars: number; garbage: number; boxes: Box[]; reliable: boolean
}
const NARROW = /[ilj1I|.,:;!'`]/, WIDE = /[mwMW@]/
function charW(c: string): number {
  if (/[\u2e80-\uffef]/.test(c)) return 1
  if (c === ' ') return 0.3
  return NARROW.test(c) ? 0.35 : WIDE.test(c) ? 0.85 : 0.55
}

export async function extractTextLayer(page: Page, scale: number): Promise<TextLayerResult> {
  const pdfjs = await getPdfRuntime()
  const e = sources.get(page.srcId)
  if (!e?.pdf) return { lines: [], chars: 0, garbage: 0, boxes: [], reliable: false }
  const pg = await e.pdf.getPage(page.srcIndex + 1)
  const vp = pg.getViewport({ scale })
  const tc = await pg.getTextContent()
  type It = { s: string; x: number; y: number; w: number; fs: number; font: string }
  let items: It[] = []
  for (const it of tc.items as Any[]) {
    if (!it.str || !it.str.trim() && it.str.length === 0) continue
    const m = pdfjs.Util.transform(vp.transform, it.transform)
    const fs = Math.hypot(m[2], m[3]) || Math.hypot(m[0], m[1])
    if (!fs) continue
    items.push({ s: it.str, x: m[4], y: m[5], w: it.width * scale, fs, font: String(it.fontName ?? '') })
  }
  // L4：伪粗体 / 阴影字（同字形 + 位置距离 < 0.08em）
  const kept: It[] = []
  for (const it of items) {
    const dup = kept.find((k) => k.s === it.s && Math.abs(k.x - it.x) < 0.08 * it.fs && Math.abs(k.y - it.y) < 0.08 * it.fs)
    if (!dup) kept.push(it)
  }
  items = kept
  let total = 0, garbage = 0
  for (const it of items) for (const ch of it.s) { if (ch.trim()) { total++; if (/[\ue000-\uf8ff\ufffd\u0000-\u0008]/.test(ch)) garbage++ } }
  // 分行：按基线聚类
  items.sort((a, b) => a.y - b.y || a.x - b.x)
  const rows: It[][] = []
  for (const it of items) {
    const r = rows.find((row) => Math.abs(row[0].y - it.y) < 0.4 * Math.min(row[0].fs, it.fs))
    if (r) r.push(it); else rows.push([it])
  }
  const lines: Line[] = []
  const boxes: Box[] = []
  for (const row of rows) {
    row.sort((a, b) => a.x - b.x)
    let cur: Char[] = [], curE = 0, lastX1 = -1e9, curBold = false, curItalic = false
    const flush = () => {
      while (cur.length && cur[cur.length - 1].text === ' ') cur.pop()
      if (cur.length) lines.push({ id: nid('l'), box: lineBoxFromChars(cur), angle: 0, script: 'mixed', chars: cur, e: curE, src: 'textlayer', bold: curBold, italic: curItalic })
      cur = []; curE = 0; curBold = false; curItalic = false
    }
    for (const it of row) {
      const gap = it.x - lastX1
      if (cur.length && gap > 2.2 * it.fs) flush()
      const family = String((tc.styles as Any)?.[it.font]?.fontFamily ?? it.font).toLowerCase()
      curBold ||= /bold|black|heavy|demi|semibold/.test(family)
      curItalic ||= /italic|oblique|math|cmmi|stix/.test(family)
      if (cur.length && gap > 0.18 * it.fs && cur[cur.length - 1].text !== ' ' && !it.s.startsWith(' ')) cur.push({ text: ' ', box: [lastX1, it.y - it.fs * 0.88, it.x, it.y + it.fs * 0.2], conf: 1, alts: [], src: 'space', flags: [] })
      const cs = [...it.s]
      const ws = cs.map(charW), sw = ws.reduce((a, b) => a + b, 0) || 1
      let x = it.x
      for (let i = 0; i < cs.length; i++) {
        const w = (ws[i] / sw) * it.w
        cur.push({ text: cs[i], box: [x, it.y - it.fs * 0.88, x + w, it.y + it.fs * 0.2], conf: 1, alts: [], src: cs[i] === ' ' ? 'space' : 'textlayer', flags: ['locked'] })
        x += w
      }
      curE = Math.max(curE, it.fs); lastX1 = it.x + it.w
    }
    flush()
  }
  for (const l of lines) boxes.push(l.box)
  return { lines, chars: total, garbage, boxes, reliable: total >= 8 && garbage / Math.max(1, total) < 0.15 }
}

/** 页面类型判定：原生文字 / 纯扫描 / 混合 */
export function inkOutside(img: Img, boxes: Box[], scaleRatio = 1): number {
  const { w, h, data } = img
  const mask = new Uint8Array(w * h)
  for (const b of boxes) {
    const x0 = Math.max(0, Math.floor(b[0] * scaleRatio) - 3), x1 = Math.min(w, Math.ceil(b[2] * scaleRatio) + 3), y0 = Math.max(0, Math.floor(b[1] * scaleRatio) - 3), y1 = Math.min(h, Math.ceil(b[3] * scaleRatio) + 3)
    for (let y = y0; y < y1; y++) mask.fill(1, y * w + x0, y * w + x1)
  }
  let ink = 0
  for (let i = 0; i < w * h; i++) if (!mask[i] && data[i * 4 + 1] < 190) ink++
  return ink / (w * h)
}
