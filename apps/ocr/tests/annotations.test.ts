import test from 'node:test'
import assert from 'node:assert/strict'
import type { AnnotationStroke } from '../src/core/types'
import { toPdfAnnotationOps } from '../src/core/annotations'

test('freehand annotations convert from page pixels to PDF coordinates and retain style', () => {
  const strokes: AnnotationStroke[] = [
    { points: [[20, 30], [80, 90], [140, 50]], color: '#e11d48', width: 4 },
    { points: [[50, 180]], color: '#2563eb', width: 16, opacity: 0.28 },
  ]
  const ops = toPdfAnnotationOps(strokes, 2, 300)
  assert.equal(ops.length, 3)
  assert.deepEqual(ops[0].start, { x: 10, y: 285 })
  assert.deepEqual(ops[0].end, { x: 40, y: 255 })
  assert.equal(ops[0].width, 2)
  assert.deepEqual(ops[0].color, [225 / 255, 29 / 255, 72 / 255])
  assert.equal(ops[2].radius, 4)
  assert.equal(ops[2].opacity, 0.28)
})

test('malformed annotation colors fall back to a safe visible color', () => {
  const ops = toPdfAnnotationOps([{ points: [[0, 0]], color: 'not-a-color', width: 1 }], 0, 100)
  assert.deepEqual(ops[0].color, [225 / 255, 29 / 255, 72 / 255])
  assert.deepEqual(ops[0].start, { x: 0, y: 100 })
})
