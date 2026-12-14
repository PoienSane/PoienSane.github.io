import test from 'node:test'
import assert from 'node:assert/strict'
import type { AnnotationStroke } from '../src/core/types'
import { eraseAnnotationAt, eraseAnnotationsAlongPath, toPdfAnnotationOps } from '../src/core/annotations'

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

test('eraser trims only the touched middle and preserves pen style on both remaining pieces', () => {
  const original: AnnotationStroke = { points: [[0, 5], [10, 5]], color: '#123456', width: 2, opacity: 0.7 }
  const erased = eraseAnnotationAt([original], [5, 5], 1)
  assert.equal(erased.length, 2)
  assert.deepEqual(erased.map((stroke) => stroke.points), [[[0, 5], [3, 5]], [[7, 5], [10, 5]]])
  assert.ok(erased.every((stroke) => stroke.color === original.color && stroke.width === original.width && stroke.opacity === original.opacity))
})

test('eraser path interpolates between pointer samples and leaves untouched strokes alone', () => {
  const crossing: AnnotationStroke = { points: [[5, 0], [5, 10]], color: '#111111', width: 2 }
  const untouched: AnnotationStroke = { points: [[20, 0], [20, 10]], color: '#222222', width: 2 }
  const erased = eraseAnnotationsAlongPath([crossing, untouched], [[0, 5], [10, 5]], 1)
  assert.ok(erased.length >= 2)
  assert.ok(erased.filter((stroke) => stroke.color === '#222222').length === 1)
  for (const stroke of erased.filter((item) => item.color === '#111111')) {
    assert.ok(stroke.points.every(([x, y]) => Math.hypot(x - 5, y - 5) >= 0.99))
  }
})

test('eraser removes a tap-sized dot and does not modify distant annotations', () => {
  const dot: AnnotationStroke = { points: [[2, 3]], color: '#ff0000', width: 6 }
  const far: AnnotationStroke = { points: [[20, 20]], color: '#00ff00', width: 3 }
  assert.deepEqual(eraseAnnotationAt([dot, far], [2, 3], 3), [far])
  assert.deepEqual(eraseAnnotationAt([far], [0, 0], 1), [far])
})
