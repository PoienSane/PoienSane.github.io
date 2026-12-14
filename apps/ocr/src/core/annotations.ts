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
