import type { AnnotationStroke } from './types'

export interface PdfAnnotationOp {
  start: { x: number; y: number }
  end?: { x: number; y: number }
  radius?: number
  color: [number, number, number]
  width: number
  opacity: number
}

/** Convert page-pixel freehand marks into PDF points (PDF's origin is bottom-left). */
export function toPdfAnnotationOps(strokes: AnnotationStroke[], scale: number, pageHeightPt: number): PdfAnnotationOp[] {
  const unit = scale > 0 ? scale : 1
  const ops: PdfAnnotationOp[] = []
  for (const stroke of strokes) {
    const match = /^#?([0-9a-f]{6})$/i.exec(stroke.color)
    const hex = match?.[1] ?? 'e11d48'
    const color: [number, number, number] = [0, 2, 4].map((offset) => parseInt(hex.slice(offset, offset + 2), 16) / 255) as [number, number, number]
    const points = stroke.points.map(([x, y]) => ({ x: x / unit, y: pageHeightPt - y / unit }))
    const common = { color, width: Math.max(0.5, stroke.width / unit), opacity: stroke.opacity ?? 1 }
    if (points.length === 1) ops.push({ start: points[0], radius: common.width / 2, ...common })
    for (let i = 1; i < points.length; i++) ops.push({ start: points[i - 1], end: points[i], ...common })
  }
  return ops
}

export type AnnotationPoint = [number, number]

function distanceSquared(a: AnnotationPoint, b: AnnotationPoint) {
  return (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2
}

function pointOn(a: AnnotationPoint, b: AnnotationPoint, t: number): AnnotationPoint {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
}

/** Return the pieces of one segment that remain outside an eraser's circular tip. */
function outsidePieces(a: AnnotationPoint, b: AnnotationPoint, center: AnnotationPoint, radius: number): [AnnotationPoint, AnnotationPoint][] {
  const dx = b[0] - a[0], dy = b[1] - a[1]
  const aa = dx * dx + dy * dy
  const fx = a[0] - center[0], fy = a[1] - center[1]
  const cc = fx * fx + fy * fy - radius * radius
  if (aa < 1e-10) return cc > 0 ? [[a, b]] : []
  const bb = 2 * (fx * dx + fy * dy)
  const discriminant = bb * bb - 4 * aa * cc
  if (discriminant < 0) return cc > 0 ? [[a, b]] : []
  const root = Math.sqrt(Math.max(0, discriminant))
  const t0 = (-bb - root) / (2 * aa)
  const t1 = (-bb + root) / (2 * aa)
  const enter = Math.max(0, t0), exit = Math.min(1, t1)
  if (exit <= 0 || enter >= 1 || enter >= exit) return cc > 0 ? [[a, b]] : []
  const pieces: [AnnotationPoint, AnnotationPoint][] = []
  if (enter > 1e-6) pieces.push([a, pointOn(a, b, enter)])
  if (exit < 1 - 1e-6) pieces.push([pointOn(a, b, exit), b])
  return pieces
}

/** Remove just the parts of a stroke touched by a circular eraser, keeping the untouched fragments. */
export function eraseAnnotationAt(strokes: AnnotationStroke[], center: AnnotationPoint, radius: number): AnnotationStroke[] {
  const r = Math.max(0, radius)
  const output: AnnotationStroke[] = []
  for (const stroke of strokes) {
    const points = stroke.points
    if (!points.length) continue
    const effectiveRadius = r + Math.max(0, stroke.width) / 2
    const effectiveRadiusSquared = effectiveRadius * effectiveRadius
    if (points.length === 1) {
      if (distanceSquared(points[0], center) > effectiveRadiusSquared) output.push(stroke)
      continue
    }
    const fragments: AnnotationPoint[][] = []
    let current: AnnotationPoint[] = []
    const flush = () => {
      if (current.length > 1) fragments.push(current)
      current = []
    }
    const append = (a: AnnotationPoint, b: AnnotationPoint) => {
      const last = current[current.length - 1]
      if (!last || distanceSquared(last, a) > 1e-6) {
        flush()
        current = [a]
      }
      if (distanceSquared(current[current.length - 1], b) > 1e-8) current.push(b)
    }
    for (let i = 1; i < points.length; i++) {
      const pieces = outsidePieces(points[i - 1], points[i], center, effectiveRadius)
      if (pieces.length === 1 && distanceSquared(pieces[0][0], points[i - 1]) < 1e-8 && distanceSquared(pieces[0][1], points[i]) < 1e-8) {
        append(...pieces[0])
      } else {
        flush()
        for (const piece of pieces) append(...piece)
        if (pieces.length && distanceSquared(pieces[pieces.length - 1][1], points[i]) > 1e-8) flush()
      }
    }
    flush()
    for (const fragment of fragments) output.push({ ...stroke, points: fragment })
  }
  return output
}

/** Erase along a pointer path; interpolate dabs to avoid gaps between sparse pointer events. */
export function eraseAnnotationsAlongPath(strokes: AnnotationStroke[], path: AnnotationPoint[], radius: number): AnnotationStroke[] {
  if (!path.length || !strokes.length) return strokes
  const dabSpacing = Math.max(1, Math.max(0, radius) * 0.45)
  let result = strokes
  for (let i = 0; i < path.length; i++) {
    if (i === 0) {
      result = eraseAnnotationAt(result, path[i], radius)
      continue
    }
    const a = path[i - 1], b = path[i]
    const steps = Math.max(1, Math.ceil(Math.sqrt(distanceSquared(a, b)) / dabSpacing))
    for (let step = 1; step <= steps; step++) result = eraseAnnotationAt(result, pointOn(a, b, step / steps), radius)
  }
  return result
}
