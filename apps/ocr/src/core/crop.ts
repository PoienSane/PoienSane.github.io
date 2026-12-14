import { otsu, toGray } from './img'
import type { Img } from './img'

/** Detect the foreground page region while ignoring sparse scanner noise. Coordinates use half-open bounds. */
export function smartCropBounds(img: Img): [number, number, number, number] {
  const { w, h } = img
  if (w < 64 || h < 64) return [0, 0, w, h]
  const gray = toGray(img)
  const threshold = Math.max(72, Math.min(205, otsu(gray) * 0.88))
  const step = Math.max(1, Math.floor(Math.max(w, h) / 1800))
  const nx = Math.ceil(w / step), ny = Math.ceil(h / step)
  const rows = new Uint32Array(ny), cols = new Uint32Array(nx)
  for (let y = 0, ry = 0; y < h; y += step, ry++) {
    const row = y * w
    for (let x = 0, cx = 0; x < w; x += step, cx++) {
      if (gray[row + x] < threshold) { rows[ry]++; cols[cx]++ }
    }
  }
  const rowMin = Math.max(1, Math.floor(nx * 0.0015))
  const colMin = Math.max(1, Math.floor(ny * 0.0015))
  let top = rows.findIndex((v) => v >= rowMin), bottom = rows.length - 1
  while (bottom >= 0 && rows[bottom] < rowMin) bottom--
  let left = cols.findIndex((v) => v >= colMin), right = cols.length - 1
  while (right >= 0 && cols[right] < colMin) right--
  if (top < 0 || left < 0 || bottom <= top || right <= left) return [0, 0, w, h]
  const padX = Math.max(8, Math.round(w * 0.012)), padY = Math.max(8, Math.round(h * 0.012))
  const x0 = Math.max(0, left * step - padX), y0 = Math.max(0, top * step - padY)
  const x1 = Math.min(w, (right + 1) * step + padX), y1 = Math.min(h, (bottom + 1) * step + padY)
  if (x1 - x0 < w * 0.35 || y1 - y0 < h * 0.35) return [0, 0, w, h]
  const minChange = Math.max(3, Math.round(Math.min(w, h) * 0.025))
  if (x0 < minChange && y0 < minChange && w - x1 < minChange && h - y1 < minChange) return [0, 0, w, h]
  return [x0, y0, x1, y1]
}
