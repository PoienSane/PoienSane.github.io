import test from 'node:test'
import assert from 'node:assert/strict'
import { ctcCollapse, Engine } from '../src/core/engine'
import { rankPagesForReview } from '../src/core/ranking'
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
})
