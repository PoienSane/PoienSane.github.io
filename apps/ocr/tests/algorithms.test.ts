import test from 'node:test'
import assert from 'node:assert/strict'
import { ctcCollapse, Engine } from '../src/core/engine'
import { rankPagesForReview } from '../src/core/ranking'
import { virtualWindow } from '../src/core/virtualWindow'
import { splitDictText } from '../src/core/dictParser'
import { isMathLine, lineToLatex, toLatex } from '../src/core/math'
import { isTransferActive, monotonicProgress } from '../src/core/progress'
import { laplacianVariance } from '../src/core/preprocess'
import * as XLSX from 'xlsx'
import { smartCropBounds } from '../src/core/crop'
import type { Page } from '../src/core/types'

const page = (id: string, status: Page['status'] = 'done', flags: string[] = [], issueCount = 0): Page => ({
  id, srcId: id, srcIndex: 0, width: 100, height: 100, scale: 1, rotation: 0, source: 'ocr', status,
  blocks: [{ id: 'b', type: 'text', box: [0, 0, 100, 100], order: 0, paras: [], lines: [{
    id: 'l', box: [0, 0, 100, 20], angle: 0, script: 'cjk', e: 10, src: 'ocr',
    chars: [{ text: '字', box: [0, 0, 10, 10], conf: 0.5, alts: [], src: 'engineA', flags: flags as never }],
  }] }],
  issues: Array.from({ length: issueCount }, (_, i) => ({ kind: 'test', text: String(i), ok: false, msg: 'needs review' })),
  hasImage: false, imgVer: 0,
})

test('CTC collapse preserves repeats separated by blank and removes blank tokens', () => {
  assert.deepEqual(ctcCollapse([0, 3, 3, 0, 3, 0, 4, 4]), [
    { id: 3, t0: 1, t1: 2 }, { id: 3, t0: 4, t1: 4 }, { id: 4, t0: 6, t1: 7 },
  ])
})

test('CTC decoder handles both logits and normalized probabilities', () => {
  const decoder = new Engine(null)
  const dict = ['甲', '乙']
  const logits = new Float32Array([0, 4, -2, 0, 3, -2, 4, 0, -1, 0, -2, 4])
  const fromLogits = decoder.decode(logits, 0, 4, 3, dict, 'test', 'normal')
  assert.equal(fromLogits.chars.map((c) => c.text).join(''), '甲乙')
  const probs = new Float32Array([0.05, 0.9, 0.05, 0.05, 0.8, 0.15, 0.8, 0.1, 0.1, 0.05, 0.05, 0.9])
  const fromProbs = decoder.decode(probs, 0, 4, 3, dict, 'test', 'normal')
  assert.equal(fromProbs.chars.map((c) => c.text).join(''), '甲乙')
  assert(fromProbs.chars.every((c) => c.p >= 0 && c.p <= 1))
})

test('XLSX export treats OCR formula-looking text as literal and preserves merged cells', () => {
  const wb = XLSX.utils.book_new()
  const ws = XLSX.utils.aoa_to_sheet([['=HYPERLINK("https://example.invalid","click")', '识别文字']])
  ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 1 } }]
  XLSX.utils.book_append_sheet(wb, ws, '表1')
  assert.equal(ws.A1.t, 's')
  assert.equal(ws.A1.f, undefined)
  assert.deepEqual(ws['!merges'], [{ s: { r: 0, c: 0 }, e: { r: 0, c: 1 } }])
  const output = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })
  assert(output.byteLength > 100)
})

test('lazy dictionary parser handles CRLF and a final newline without a phantom class', () => {
  assert.deepEqual(splitDictText('甲\r\n乙\r\n'), ['甲', '乙'])
  assert.deepEqual(splitDictText('甲\n乙'), ['甲', '乙'])
})

test('virtual page window stays bounded and preserves total scroll geometry', () => {
  const view = virtualWindow(10000, 40000, 600, 80, 5)
  assert.equal(view.start, 495)
  assert.equal(view.end, 513)
  assert.equal(view.top + (view.end - view.start) * 80 + view.bottom, 10000 * 80)
  assert(view.end - view.start < 30)
  assert.deepEqual(virtualWindow(0, 0, 600), { start: 0, end: 0, top: 0, bottom: 0 })
})

test('math OCR formatting preserves TeX, converts common glyphs and flags equations', () => {
  assert.equal(toLatex('v = 1.2 × 10³ kg/m³'), 'v=1.2 \\times 10^{3} kg/m^{3}')
  assert.equal(toLatex('F ≤ 5 N'), 'F \\le 5 N')
  assert.equal(toLatex('x=1/2'), 'x=\\dfrac{1}{2}')
  assert.equal(toLatex('a/b'), '\\dfrac{a}{b}')
  assert.equal(toLatex('\\frac{a+b}{c}'), '\\dfrac{a+b}{c}')
  assert.equal(toLatex('α₁+β²→γ'), '\\alpha _{1}+\\beta ^{2}\\rightarrow \\gamma')
  assert.equal(toLatex('√(a+b)'), '\\sqrt{a+b}')
  assert.equal(toLatex('√x'), '\\sqrt{x}')
  assert.equal(toLatex('\\mathrm{kg}\\times a'), '\\mathrm{kg}\\times a')
  const mathLine = { id: 'm', box: [0, 0, 20, 10] as [number, number, number, number], angle: 0, script: 'latin' as const, chars: [...'F=ma'].map((text, i) => ({ text, box: [i * 5, 0, i * 5 + 5, 10] as [number, number, number, number], conf: 1, alts: [], src: 'textlayer' as const, flags: [] })), e: 10, src: 'textlayer' as const }
  assert(isMathLine(mathLine))
  assert.equal(lineToLatex(mathLine), '$F=ma$')
  const italicVariable = { ...mathLine, italic: true, chars: [{ ...mathLine.chars[0], text: 'a' }] }
  assert.equal(lineToLatex(italicVariable), '$a$')
})

test('smart crop trims a document margin but leaves a blank or full-bleed page intact', () => {
  const w = 240, h = 300
  const make = () => new Uint8ClampedArray(w * h * 4).fill(255)
  const page = make()
  for (let y = 55; y < 245; y++) for (let x = 42; x < 198; x++) { const i = (y * w + x) * 4; page[i] = page[i + 1] = page[i + 2] = 20 }
  const box = smartCropBounds({ w, h, data: page })
  assert(box[0] > 0 && box[1] > 0 && box[2] < w && box[3] < h)
  assert(box[0] <= 42 && box[1] <= 55 && box[2] >= 198 && box[3] >= 245)
  assert.deepEqual(smartCropBounds({ w, h, data: make() }), [0, 0, w, h])
})

test('blur detector distinguishes sharp strokes from softened strokes and ignores blank scans', () => {
  const w = 64, h = 64, sharp = new Uint8Array(w * h).fill(255)
  for (let y = 10; y < 54; y++) sharp[y * w + 31] = sharp[y * w + 32] = 0
  const soft = new Uint8Array(sharp.length)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let sum = 0, n = 0
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const yy = y + dy, xx = x + dx; if (yy >= 0 && yy < h && xx >= 0 && xx < w) { sum += sharp[yy * w + xx]; n++ } }
    soft[y * w + x] = Math.round(sum / n)
  }
  assert(laplacianVariance(sharp, w, h) > laplacianVariance(soft, w, h))
  assert.equal(laplacianVariance(new Uint8Array(w * h).fill(255), w, h), 0)
})

test('download byte progress never regresses across mirror retries', () => {
  let progress = monotonicProgress(undefined, 43, 100)
  progress = monotonicProgress(progress, 44, 100)
  progress = monotonicProgress(progress, 43, 100)
  assert.deepEqual(progress, { l: 44, total: 100 })
  progress = monotonicProgress(progress, 48, 120)
  assert.deepEqual(progress, { l: 48, total: 120 })
})

test('failed model transfers are not left disabled as if they were still downloading', () => {
  assert.equal(isTransferActive({ l: 0, total: 100, note: '下载中' }), true)
  assert.equal(isTransferActive({ l: 0, total: 100, note: '下载失败，可重试' }), false)
  assert.equal(isTransferActive({ l: 100, total: 100, note: '已完成' }), false)
})

test('review ranking prioritizes errors and warnings, with stable tie order', () => {
  const rows = rankPagesForReview([
    page('clean'),
    page('warning', 'done', ['lowconf'], 1),
    page('failed', 'error'),
    page('same-warning', 'done', ['lowconf'], 1),
  ])
  assert.deepEqual(rows.map((x) => x.page.id), ['failed', 'warning', 'same-warning', 'clean'])
  assert.equal(rows[0].score, 100)
  assert.equal(rows[1].firstRisk?.lineId, 'l')
  assert(rows[1].unresolved > 0)
  const severity = rankPagesForReview([page('low', 'done', ['lowconf']), page('critical', 'done', ['invalid'])])
  assert.deepEqual(severity.map((row) => row.page.id), ['critical', 'low'])
})
