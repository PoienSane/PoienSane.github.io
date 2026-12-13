import { scanLine } from '../core/fields'
import type { Line, Page } from '../core/types'
import { blobToImg, canvasToBlob, imgToCanvas, pageAssets, setPageImage } from './sources'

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
  return removed
}
