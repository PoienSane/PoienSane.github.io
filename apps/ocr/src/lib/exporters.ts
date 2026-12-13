// 导出：TXT / Markdown / JSON / CSV / XLSX / DOCX / 可搜索 PDF；脱敏
import { AlignmentType, Document, HeadingLevel, LeaderType, Packer, Paragraph, Tab, Table, TableCell, TableRow, TabStopType, TextRun, WidthType } from 'docx'
import { PDFDocument, PDFName, PDFString } from 'pdf-lib'
import * as XLSX from 'xlsx'
import { scanLine } from '../core/fields'
import { joinLines, paraText } from '../core/structure'
import type { Block, Cell, Line, Page } from '../core/types'
import { lineText } from '../core/types'
import { blobToImg, canvasToBlob, dropPageAssets, imgToCanvas, pageAssets, setPageImage, sources } from './sources'

export interface ExportOpts { pages: Page[]; dropHeaders: boolean; dpi: number; quality: number; scale: number; name: string }
export const saveBlob = (blob: Blob, name: string) => {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click()
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove() }, 2000)
}

/* ---------- 文本抽取 ---------- */
type Item =
  | { kind: 'para'; text: string; block: Block; para: Block['paras'][0]; line: Line; page: Page }
  | { kind: 'table'; rows: string[][]; cells: { r: number; c: number; rs: number; cs: number; text: string }[]; R: number; C: number; page: Page }
const cellText = (c: Cell) => c.lines.reduce((s, l) => joinLines(s, lineText(l)), '')
export function items(pages: Page[], dropHeaders: boolean): Item[] {
  const out: Item[] = []
  for (const page of pages) {
    for (const b of [...page.blocks].sort((a, b) => a.order - b.order)) {
      if (dropHeaders && (b.type === 'header' || b.type === 'footer')) continue
      if (b.table) {
        const rows: string[][] = Array.from({ length: b.table.rows }, () => Array(b.table!.cols).fill(''))
        const cells = b.table.cells.map((c) => ({ r: c.r, c: c.c, rs: c.rs, cs: c.cs, text: cellText(c) }))
        for (const c of cells) rows[c.r][c.c] = c.text
        out.push({ kind: 'table', rows, cells, R: b.table.rows, C: b.table.cols, page })
      } else for (const p of b.paras) out.push({ kind: 'para', text: paraText(b.lines, p), block: b, para: p, line: b.lines[p.start], page })
    }
  }
  return out
}
const esc = (s: string) => s.replace(/\|/g, '\\|').replace(/\n/g, ' ')

export function toTxt(o: ExportOpts): string {
  return o.pages.map((p) => items([p], o.dropHeaders).map((it) => (it.kind === 'para' ? it.text : it.rows.map((r) => r.join('\t')).join('\n'))).join('\n')).join('\n\f\n')
}
export function toMarkdown(o: ExportOpts): string {
  return o.pages.map((p) => items([p], o.dropHeaders).map((it) => {
    if (it.kind === 'table') {
      const head = it.rows[0] ?? []
      return ['| ' + head.map(esc).join(' | ') + ' |', '| ' + head.map(() => '---').join(' | ') + ' |', ...it.rows.slice(1).map((r) => '| ' + r.map(esc).join(' | ') + ' |')].join('\n')
    }
    if (it.para.kind === 'title' || it.block.type === 'title') return '## ' + it.text
    if (it.para.kind === 'list') return '- ' + it.text.replace(/^\s*([（(]?\d{1,3}[.)）、．]|[•·●○■□▪\-–—*])\s*/, '')
    return it.text
  }).join('\n\n')).join('\n\n---\n\n')
}
export function toJson(o: ExportOpts): string {
  return JSON.stringify({
    generator: 'OmniDoc Studio', version: 2, exportedAt: new Date().toISOString(),
    pages: o.pages.map((p, i) => ({
      index: i + 1, width: p.width, height: p.height, scale: p.scale, source: p.source, stats: p.stats, issues: p.issues,
      blocks: p.blocks.map((b) => ({
        id: b.id, type: b.type, order: b.order, bbox: b.box,
        lines: b.lines.map(lineJson), paras: b.paras,
        table: b.table ? { rows: b.table.rows, cols: b.table.cols, ruled: b.table.ruled, cells: b.table.cells.map((c) => ({ r: c.r, c: c.c, rowspan: c.rs, colspan: c.cs, bbox: c.box, text: cellText(c), lines: c.lines.map(lineJson) })) } : undefined,
      })),
    })),
  }, (_k, v) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : v), 1)
}
const lineJson = (l: Line) => ({
  id: l.id, text: lineText(l), bbox: l.box, angle: l.angle, em: l.e, bold: l.bold, source: l.src, engines: l.engines,
  chars: l.chars.map((c) => ({ t: c.text, box: c.box, conf: c.conf, alts: c.alts, src: c.src, flags: c.flags, fix: c.fix ? { kind: c.fix.kind, from: c.fix.from, to: c.fix.to, reason: c.fix.reason, gain: c.fix.gain, visP: c.fix.visP } : undefined })),
})

/* ---------- 表格：跨页拼接 → CSV / XLSX ---------- */
export function mergedTables(o: ExportOpts): { rows: string[][]; merges: { r: number; c: number; rs: number; cs: number }[]; pages: number[] }[] {
  const res: { rows: string[][]; merges: { r: number; c: number; rs: number; cs: number }[]; pages: number[] }[] = []
  let prevPage = -1, prevCols = 0
  o.pages.forEach((p, pi) => {
    const sorted = [...p.blocks].sort((a, b) => a.order - b.order)
    sorted.forEach((b, bi) => {
      if (!b.table) return
      const t = b.table
      const rows: string[][] = Array.from({ length: t.rows }, () => Array(t.cols).fill(''))
      const merges = t.cells.filter((c) => c.rs > 1 || c.cs > 1).map((c) => ({ r: c.r, c: c.c, rs: c.rs, cs: c.cs }))
      for (const c of t.cells) rows[c.r][c.c] = cellText(c)
      const last = res[res.length - 1]
      const topOfPage = sorted.slice(0, bi).every((x) => x.type === 'header')
      if (last && prevPage === pi - 1 && topOfPage && prevCols === t.cols) {
        const skip = JSON.stringify(rows[0]) === JSON.stringify(last.rows[0]) ? 1 : 0 // 表头重复
        const off = last.rows.length - skip
        last.rows.push(...rows.slice(skip)); last.merges.push(...merges.filter((m) => m.r >= skip).map((m) => ({ ...m, r: m.r + off }))); last.pages.push(pi + 1)
      } else res.push({ rows, merges, pages: [pi + 1] })
      prevPage = pi; prevCols = t.cols
    })
  })
  return res
}
export function toCsv(o: ExportOpts): string {
  const ts = mergedTables(o)
  return '\ufeff' + ts.map((t) => t.rows.map((r) => r.map((c) => (/[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(',')).join('\n')).join('\n\n')
}
export function toXlsx(o: ExportOpts): Blob {
  const wb = XLSX.utils.book_new()
  const ts = mergedTables(o)
  if (!ts.length) { XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['（未识别到表格）']]), 'Sheet1') }
  ts.forEach((t, i) => {
    const ws = XLSX.utils.aoa_to_sheet(t.rows)
    ws['!merges'] = t.merges.map((m) => ({ s: { r: m.r, c: m.c }, e: { r: m.r + m.rs - 1, c: m.c + m.cs - 1 } }))
    XLSX.utils.book_append_sheet(wb, ws, `表${i + 1}_p${t.pages[0]}${t.pages.length > 1 ? '-' + t.pages[t.pages.length - 1] : ''}`)
  })
  const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })
  return new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
}

/* ---------- DOCX ---------- */
export async function toDocx(o: ExportOpts): Promise<Blob> {
  const children: (Paragraph | Table)[] = []
  const toc = /^(.*?)[.·…]{3,}\s*(\d+)$/
  o.pages.forEach((page, pi) => {
    if (pi > 0) children.push(new Paragraph({ pageBreakBefore: true, children: [] }))
    for (const it of items([page], o.dropHeaders)) {
      if (it.kind === 'table') {
        const rowsC: TableRow[] = []
        for (let r = 0; r < it.R; r++) {
          const cs = it.cells.filter((c) => c.r === r)
          rowsC.push(new TableRow({
            children: cs.map((c) => new TableCell({
              columnSpan: c.cs > 1 ? c.cs : undefined, rowSpan: c.rs > 1 ? c.rs : undefined,
              width: { size: Math.floor(100 / it.C) * c.cs, type: WidthType.PERCENTAGE },
              children: [new Paragraph({ children: [new TextRun({ text: c.text, font: { ascii: 'Calibri', hAnsi: 'Calibri', eastAsia: '宋体' }, size: 21 })] })],
            })),
          }))
        }
        children.push(new Table({ rows: rowsC, width: { size: 100, type: WidthType.PERCENTAGE } }))
        children.push(new Paragraph({ children: [] }))
        continue
      }
      const e = it.line.e / (page.scale || 1)
      const size = Math.max(16, Math.min(72, Math.round(e * 2 * 0.95)))
      const em20 = e * 20 // 1em = e pt = e*20 twips
      const font = { ascii: 'Calibri', hAnsi: 'Calibri', eastAsia: '宋体', cs: 'Calibri' }
      const align = it.para.align === 'center' ? AlignmentType.CENTER : it.para.align === 'right' ? AlignmentType.RIGHT : it.para.align === 'justify' ? AlignmentType.BOTH : AlignmentType.LEFT
      const isTitle = it.para.kind === 'title' || it.block.type === 'title'
      const m = toc.exec(it.text)
      children.push(new Paragraph({
        heading: isTitle ? HeadingLevel.HEADING_1 : undefined,
        alignment: align,
        indent: { firstLine: Math.round(it.para.indentFirst * em20 * (it.para.indentFirst > 0.8 ? 1 : 0)), left: Math.round(it.para.indentLeft * em20) },
        spacing: { after: 100, line: 340 },
        tabStops: m ? [{ type: TabStopType.RIGHT, position: 8600, leader: LeaderType.DOT }] : undefined,
        children: m
          ? [new TextRun({ children: [m[1].trim(), new Tab(), m[2]], font, size })]
          : [new TextRun({ text: it.text, font, size, bold: it.line.bold || isTitle })],
      }))
    }
  })
  const doc = new Document({ creator: 'OmniDoc Studio', sections: [{ children }] })
  return Packer.toBlob(doc)
}

/* ---------- 可搜索 PDF ---------- */
const hex4 = (c: string) => { const cp = c.codePointAt(0)!; return cp > 0xffff ? '003F' : cp.toString(16).toUpperCase().padStart(4, '0') }
function invisibleText(page: Page, H: number, fontTag: string): string {
  const sc = page.scale || 1
  const ops: string[] = ['BT', `${fontTag} 1 Tf`, '3 Tr']
  for (const b of page.blocks) {
    const lines = [...b.lines, ...(b.table?.cells.flatMap((c) => c.lines) ?? [])]
    for (const l of lines) {
      const fs = Math.max(2, l.e / sc)
      for (const c of l.chars) {
        if (c.text === '\t' || !c.text.trim() && c.text !== ' ') continue
        const w = Math.max(0.5, (c.box[2] - c.box[0]) / sc)
        const gw = 1
        const tz = Math.max(10, Math.min(400, (100 * w) / (fs * gw)))
        const x = c.box[0] / sc, y = H - (c.box[3] - (c.box[3] - c.box[1]) * 0.18) / sc
        ops.push(`${fs.toFixed(2)} 0 0 ${fs.toFixed(2)} ${x.toFixed(2)} ${y.toFixed(2)} Tm ${tz.toFixed(1)} Tz <${hex4(c.text === '　' ? ' ' : c.text)}> Tj`)
      }
    }
  }
  ops.push('ET')
  return ops.join('\n')
}

export async function toPdf(o: ExportOpts, progress?: (f: number) => void): Promise<Blob> {
  const pdf = await PDFDocument.create({ updateMetadata: false })
  pdf.setProducer(''); pdf.setCreator(''); pdf.setTitle(''); pdf.setAuthor('')
  const ctx = pdf.context
  // 无字形字体 + Identity-H + ToUnicode（OCRmyPDF / Tesseract 做法）：不嵌入 CJK 字库，复制/搜索仍准确
  const used = new Set<number>()
  for (const p of o.pages) for (const b of p.blocks) for (const l of [...b.lines, ...(b.table?.cells.flatMap((c) => c.lines) ?? [])]) for (const c of l.chars) { const cp = c.text === '　' ? 32 : c.text.codePointAt(0)!; if (cp <= 0xffff && c.text.trim() || c.text === ' ') used.add(cp) }
  const cps = [...used].sort((a, b) => a - b)
  let tu = '/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n'
  for (let i = 0; i < cps.length; i += 100) {
    const ch = cps.slice(i, i + 100)
    tu += `${ch.length} beginbfchar\n` + ch.map((c) => `<${c.toString(16).toUpperCase().padStart(4, '0')}> <${c.toString(16).toUpperCase().padStart(4, '0')}>`).join('\n') + '\nendbfchar\n'
  }
  tu += 'endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend'
  const desc = ctx.register(ctx.obj({ Type: 'FontDescriptor', FontName: 'GlyphLessFont', Flags: 4, FontBBox: [0, -200, 1000, 900], ItalicAngle: 0, Ascent: 880, Descent: -120, CapHeight: 700, StemV: 80 }))
  const cid = ctx.register(ctx.obj({ Type: 'Font', Subtype: 'CIDFontType2', BaseFont: 'GlyphLessFont', CIDSystemInfo: { Registry: PDFString.of('Adobe'), Ordering: PDFString.of('Identity'), Supplement: 0 }, FontDescriptor: desc, DW: 1000, CIDToGIDMap: 'Identity' }))
  const toUni = ctx.register(ctx.stream(tu))
  const font = ctx.register(ctx.obj({ Type: 'Font', Subtype: 'Type0', BaseFont: 'GlyphLessFont', Encoding: 'Identity-H', DescendantFonts: [cid], ToUnicode: toUni }))
  const srcDocs = new Map<string, PDFDocument>()
  let n = 0
  for (const p of o.pages) {
    n++; progress?.(n / o.pages.length)
    const src = sources.get(p.srcId)
    const hasText = p.blocks.some((b) => b.lines.length || b.table)
    if (src?.pdf && p.source === 'textlayer' && !p.redacted && !p.edited) {
      let sd = srcDocs.get(p.srcId)
      if (!sd) { sd = await PDFDocument.load(await src.blob.arrayBuffer(), { ignoreEncryption: true }); srcDocs.set(p.srcId, sd) }
      const [cp] = await pdf.copyPages(sd, [p.srcIndex]); pdf.addPage(cp); continue
    }
    const wPt = p.width / (p.scale || 1), hPt = p.height / (p.scale || 1)
    const page = pdf.addPage([wPt, hPt])
    const a = pageAssets.get(p.id)
    if (a) {
      let blob = a.blob
      if (o.scale < 1 || o.quality < 0.9) {
        const img = await blobToImg(a.blob)
        const c = document.createElement('canvas'); c.width = Math.round(img.w * o.scale); c.height = Math.round(img.h * o.scale)
        c.getContext('2d')!.drawImage(imgToCanvas(img), 0, 0, c.width, c.height)
        blob = await canvasToBlob(c, 'image/jpeg', o.quality)
      }
      const jpg = await pdf.embedJpg(new Uint8Array(await blob.arrayBuffer()))
      page.drawImage(jpg, { x: 0, y: 0, width: wPt, height: hPt })
    }
    if (hasText) {
      const fontName = page.node.newFontDictionary('F0', font).toString()
      const stream = ctx.stream(invisibleText(p, hPt, fontName))
      page.node.addContentStream(ctx.register(stream))
    }
  }
  void PDFName
  const bytes = await pdf.save({ useObjectStreams: true })
  return new Blob([bytes as BlobPart], { type: 'application/pdf' })
}

/* ---------- F31 脱敏：删除文字与像素 ---------- */
export async function redactPage(page: Page, kinds: string[]): Promise<number> {
  const rects: [number, number, number, number][] = []
  let removed = 0
  const handle = (l: Line) => {
    const { spans } = scanLine(l)
    const kill = new Set<number>()
    for (const s of spans) if (s.redact && kinds.includes(s.kind)) for (let i = s.s; i < s.e; i++) kill.add(i)
    if (!kill.size) return
    // 合并连续字符的框
    let run: number[] = []
    const flush = () => {
      if (!run.length) return
      const bs = run.map((i) => l.chars[i].box)
      rects.push([Math.min(...bs.map((b) => b[0])) - 2, Math.min(...bs.map((b) => b[1])) - 2, Math.max(...bs.map((b) => b[2])) + 2, Math.max(...bs.map((b) => b[3])) + 2]); run = []
    }
    for (let i = 0; i < l.chars.length; i++) { if (kill.has(i)) run.push(i); else flush() }
    flush()
    removed += kill.size
    l.chars = l.chars.filter((_, i) => !kill.has(i))
    l.box = l.chars.length ? [Math.min(...l.chars.map((c) => c.box[0])), Math.min(...l.chars.map((c) => c.box[1])), Math.max(...l.chars.map((c) => c.box[2])), Math.max(...l.chars.map((c) => c.box[3]))] : l.box
  }
  for (const b of page.blocks) { b.lines.forEach(handle); b.table?.cells.forEach((c) => c.lines.forEach(handle)) }
  const a = pageAssets.get(page.id)
  if (a && rects.length) {
    const img = await blobToImg(a.blob)
    const c = imgToCanvas(img); const g = c.getContext('2d')!
    g.fillStyle = '#000'; for (const r of rects) g.fillRect(r[0], r[1], r[2] - r[0], r[3] - r[1])
    setPageImage(page.id, await canvasToBlob(c, 'image/jpeg', 0.92), undefined)
  }
  if (removed) { page.redacted = true; page.edited = true; page.imgVer++ }
  void dropPageAssets
  return removed
}
