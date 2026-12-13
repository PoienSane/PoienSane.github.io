// 图像预处理工作台（纯 TS，无 OpenCV）
import { Img, boxBlur, otsu, rotateImg, toGray, grayToImg } from './img'

export interface PreOpts {
  orient: boolean; deskew: boolean; bgNorm: boolean; stamp: boolean
  watermark: boolean; showThrough: boolean; lines: boolean; denoise: boolean; smartSharp: boolean
}
export const defaultPre: PreOpts = { orient: true, deskew: true, bgNorm: true, stamp: true, watermark: false, showThrough: false, lines: true, denoise: false, smartSharp: true }

/** 投影方差最大化估计倾斜角（弧度，图像坐标系下文字行斜率角） */
export function estimateSkew(img: Img): number {
  const g = toGray(img)
  const f = Math.max(1, Math.floor(Math.max(img.w, img.h) / 1100))
  const w = Math.floor(img.w / f), h = Math.floor(img.h / f)
  const t = otsu(g) * 0.85
  const xs: number[] = [], ys: number[] = []
  const stride = 1
  for (let y = 0; y < h; y += stride) for (let x = 0; x < w; x++) {
    if (g[y * f * img.w + x * f] < t) { xs.push(x); ys.push(y) }
  }
  if (xs.length < 200) return 0
  const keep = Math.max(1, Math.floor(xs.length / 80000))
  const px: number[] = [], py: number[] = []
  for (let i = 0; i < xs.length; i += keep) { px.push(xs[i]); py.push(ys[i]) }
  const bins = Math.ceil(h + w * 0.4) + 8
  const score = (th: number) => {
    const c = Math.cos(th), s = Math.sin(th), hist = new Float64Array(bins), off = w * 0.2 + 2
    for (let i = 0; i < px.length; i++) { const yy = py[i] * c - px[i] * s + off; hist[Math.max(0, Math.min(bins - 1, yy | 0))]++ }
    let sum = 0
    for (let i = 1; i < bins; i++) { const d = hist[i] - hist[i - 1]; sum += d * d }
    return sum
  }
  let best = 0, bs = -1
  for (let a = -10; a <= 10.001; a += 0.5) { const s = score((a * Math.PI) / 180); if (s > bs) { bs = s; best = a } }
  let lo = best - 0.5, hi = best + 0.5
  for (let a = lo; a <= hi + 1e-9; a += 0.05) { const s = score((a * Math.PI) / 180); if (s > bs) { bs = s; best = a } }
  void lo; void hi
  return (best * Math.PI) / 180
}

export function deskewImg(img: Img, ang: number): Img {
  if (Math.abs(ang) < (0.05 * Math.PI) / 180) return img
  return rotateImg(img, -ang)
}

/** 背景估计后除法归一（去阴影、去泛黄） */
export function normalizeBackground(img: Img): Img {
  const g = toGray(img)
  const s = 8
  const sw = Math.ceil(img.w / s), sh = Math.ceil(img.h / s)
  const small = new Float32Array(sw * sh)
  for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
    let mx = 0
    for (let dy = 0; dy < s; dy += 2) for (let dx = 0; dx < s; dx += 2) {
      const yy = Math.min(img.h - 1, y * s + dy), xx = Math.min(img.w - 1, x * s + dx)
      const v = g[yy * img.w + xx]; if (v > mx) mx = v
    }
    small[y * sw + x] = mx
  }
  // 最大值滤波（半径 3）去掉文字，再模糊
  const dil = new Float32Array(sw * sh), r = 3
  const tmp = new Float32Array(sw * sh)
  for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) { let m = 0; for (let k = -r; k <= r; k++) m = Math.max(m, small[y * sw + Math.min(sw - 1, Math.max(0, x + k))]); tmp[y * sw + x] = m }
  for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) { let m = 0; for (let k = -r; k <= r; k++) m = Math.max(m, tmp[Math.min(sh - 1, Math.max(0, y + k)) * sw + x]); dil[y * sw + x] = m }
  const bg = boxBlur(dil, sw, sh, 2)
  const out = new Uint8ClampedArray(img.data.length)
  const d = img.data
  for (let y = 0; y < img.h; y++) {
    const fy = Math.min(sh - 1, Math.max(0, y / s - 0.5)), y0 = fy | 0, y1 = Math.min(sh - 1, y0 + 1), wy = fy - y0
    for (let x = 0; x < img.w; x++) {
      const fx = Math.min(sw - 1, Math.max(0, x / s - 0.5)), x0 = fx | 0, x1 = Math.min(sw - 1, x0 + 1), wx = fx - x0
      const b = (bg[y0 * sw + x0] * (1 - wx) + bg[y0 * sw + x1] * wx) * (1 - wy) + (bg[y1 * sw + x0] * (1 - wx) + bg[y1 * sw + x1] * wx) * wy
      const k = 255 / Math.max(90, b), o = (y * img.w + x) * 4
      out[o] = d[o] * k; out[o + 1] = d[o + 1] * k; out[o + 2] = d[o + 2] * k; out[o + 3] = 255
    }
  }
  return { w: img.w, h: img.h, data: out }
}

/** 红章分离：红色像素用 R 通道作灰度（红墨变亮，黑字保留），返回灰度图 */
export function stampToGray(img: Img, removeStamp: boolean): { gray: Uint8Array; stampPx: number } {
  const { w, h, data } = img
  const g = new Uint8Array(w * h)
  let stampPx = 0
  for (let i = 0, j = 0; i < g.length; i++, j += 4) {
    const r = data[j], gg = data[j + 1], b = data[j + 2]
    let v = (r * 77 + gg * 150 + b * 29) >> 8
    if (removeStamp && r - Math.max(gg, b) > 38 && r > 110) {
      stampPx++
      v = r <= 120 ? r : r >= 170 ? 255 : r + ((r - 120) / 50) * (255 - r)
    }
    g[i] = v
  }
  return { gray: g, stampPx }
}

function softLevels(g: Uint8Array, cut: number) {
  // 低于 cut 的保持，接近 cut 渐变到白；高于 cut 一律为白
  const knee = cut * 0.82
  for (let i = 0; i < g.length; i++) {
    const v = g[i]
    if (v >= cut) g[i] = 255
    else if (v > knee) g[i] = v + ((v - knee) / (cut - knee)) * (255 - v)
  }
}

export interface LineMasks { h: Uint8Array; v: Uint8Array; w: number; ht: number; count: number }

/** 提取并擦除长横/竖线；保留穿过线的字笔画 */
export function removeLines(g: Uint8Array, w: number, h: number, erase = true): LineMasks {
  const thr = Math.min(otsu(g), 170)
  const ink = (i: number) => g[i] < thr
  const hm = new Uint8Array(w * h), vm = new Uint8Array(w * h)
  const minH = Math.max(60, Math.round(w * 0.045)), minV = Math.max(60, Math.round(h * 0.03))
  for (let y = 0; y < h; y++) {
    let x = 0
    while (x < w) {
      if (!ink(y * w + x)) { x++; continue }
      let s = x, last = x
      while (x < w && x - last <= 2) { if (ink(y * w + x)) last = x; x++ }
      if (last - s + 1 >= minH) for (let k = s; k <= last; k++) hm[y * w + k] = 1
    }
  }
  for (let x = 0; x < w; x++) {
    let y = 0
    while (y < h) {
      if (!ink(y * w + x)) { y++; continue }
      let s = y, last = y
      while (y < h && y - last <= 2) { if (ink(y * w + x)) last = y; y++ }
      if (last - s + 1 >= minV) for (let k = s; k <= last; k++) vm[k * w + x] = 1
    }
  }
  // 过滤大块实心区域（非线条）：厚度过大的列/行
  const maxT = Math.max(10, Math.round(Math.min(w, h) * 0.012))
  let count = 0
  for (let x = 0; x < w; x++) {
    let y = 0
    while (y < h) {
      if (!hm[y * w + x]) { y++; continue }
      let s = y; while (y < h && hm[y * w + x]) y++
      const e = y - 1
      if (e - s + 1 > maxT) { for (let k = s; k <= e; k++) hm[k * w + x] = 0; continue }
      count++
      if (erase) {
        const up = ink(Math.max(0, s - 2) * w + x) || ink(Math.max(0, s - 3) * w + x), dn = ink(Math.min(h - 1, e + 2) * w + x) || ink(Math.min(h - 1, e + 3) * w + x)
        if (!(up && dn)) for (let k = Math.max(0, s - 1); k <= Math.min(h - 1, e + 1); k++) g[k * w + x] = 255
      }
    }
  }
  for (let y = 0; y < h; y++) {
    let x = 0
    while (x < w) {
      if (!vm[y * w + x]) { x++; continue }
      let s = x; while (x < w && vm[y * w + x]) x++
      const e = x - 1
      if (e - s + 1 > maxT) { for (let k = s; k <= e; k++) vm[y * w + k] = 0; continue }
      count++
      if (erase) {
        const lf = ink(y * w + Math.max(0, s - 2)) || ink(y * w + Math.max(0, s - 3)), rt = ink(y * w + Math.min(w - 1, e + 2)) || ink(y * w + Math.min(w - 1, e + 3))
        if (!(lf && rt)) for (let k = Math.max(0, s - 1); k <= Math.min(w - 1, e + 1); k++) g[y * w + k] = 255
      }
    }
  }
  return { h: hm, v: vm, w, ht: h, count }
}

export interface EnhanceResult { enh: Img; masks: LineMasks | null; stampPx: number; notes: string[] }

/** Variance of a sparse Laplacian sample: lower values indicate soft edges; blank pages stay near zero. */
export function laplacianVariance(gray: Uint8Array, w: number, h: number): number {
  let sum = 0, sumSq = 0, n = 0
  for (let y = 2; y < h - 2; y += 3) for (let x = 2; x < w - 2; x += 3) {
    const i = y * w + x, v = 4 * gray[i] - gray[i - 1] - gray[i + 1] - gray[i - w] - gray[i + w]
    sum += v; sumSq += v * v; n++
  }
  return n ? Math.max(0, sumSq / n - (sum / n) ** 2) : 0
}

export function enhance(base: Img, o: PreOpts): EnhanceResult {
  const notes: string[] = []
  let img = base
  if (o.bgNorm) { img = normalizeBackground(img); notes.push('背景归一') }
  const { gray, stampPx } = stampToGray(img, o.stamp)
  if (o.stamp && stampPx > 200) notes.push(`红章分离 ${stampPx}px`)
  if (o.watermark) { softLevels(gray, 205); notes.push('水印抑制') }
  if (o.showThrough) { softLevels(gray, Math.max(150, Math.min(205, otsu(gray) * 1.35))); notes.push('透字消除') }
  let masks: LineMasks | null = null
  if (o.lines) {
    masks = removeLines(gray, img.w, img.h, true)
    if (masks.count) notes.push(`擦除表格线 ${masks.count} 段`)
  }
  if (o.denoise) {
    const b = boxBlur(gray, img.w, img.h, 1)
    for (let i = 0; i < gray.length; i++) gray[i] = gray[i] * 0.4 + b[i] * 0.6
    notes.push('去噪')
  }
  if (o.smartSharp) {
    const score = laplacianVariance(gray, img.w, img.h)
    if (score > 2 && score < 90) {
      const blur = boxBlur(gray, img.w, img.h, 1)
      for (let i = 0; i < gray.length; i++) gray[i] = Math.max(0, Math.min(255, gray[i] + (gray[i] - blur[i]) * 0.65))
      notes.push(`模糊检测锐化（边缘方差 ${score.toFixed(0)}）`)
    }
  }
  return { enh: grayToImg(gray, img.w, img.h), masks, stampPx, notes }
}

/** 空白页检测 + 黑边裁剪 */
export function analyzePage(img: Img): { blank: boolean; inkRatio: number; crop: [number, number, number, number] } {
  const g = toGray(img)
  const { w, h } = img
  const t = Math.min(otsu(g), 150)
  let ink = 0
  const mx = Math.floor(w * 0.03), my = Math.floor(h * 0.03)
  for (let y = my; y < h - my; y += 2) for (let x = mx; x < w - mx; x += 2) if (g[y * w + x] < t * 0.85) ink++
  const ratio = ink / (((w - 2 * mx) * (h - 2 * my)) / 4)
  let x0 = 0, x1 = w, y0 = 0, y1 = h
  const rowMean = (y: number) => { let s = 0; for (let x = 0; x < w; x += 4) s += g[y * w + x]; return s / Math.ceil(w / 4) }
  const colMean = (x: number) => { let s = 0; for (let y = 0; y < h; y += 4) s += g[y * w + x]; return s / Math.ceil(h / 4) }
  while (y0 < h * 0.15 && rowMean(y0) < 70) y0++
  while (h - y1 < h * 0.15 && rowMean(y1 - 1) < 70) y1--
  while (x0 < w * 0.15 && colMean(x0) < 70) x0++
  while (w - x1 < w * 0.15 && colMean(x1 - 1) < 70) x1--
  return { blank: ratio < 0.0006, inkRatio: ratio, crop: [x0, y0, x1, y1] }
}

export function cropImg(img: Img, c: [number, number, number, number]): Img {
  const [x0, y0, x1, y1] = c
  const w = x1 - x0, h = y1 - y0
  const out = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++) out.set(img.data.subarray(((y + y0) * img.w + x0) * 4, ((y + y0) * img.w + x1) * 4), y * w * 4)
  return { w, h, data: out }
}

/** 轻度锐化（USM），用于小字视图 */
export function sharpen(img: Img, amount = 0.8): Img {
  const g = toGray(img)
  const b = boxBlur(g, img.w, img.h, 1)
  const o = new Uint8Array(g.length)
  for (let i = 0; i < g.length; i++) o[i] = Math.max(0, Math.min(255, g[i] + (g[i] - b[i]) * amount))
  return grayToImg(o, img.w, img.h)
}
