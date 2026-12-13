// 纯 TS 图像工具：不依赖 DOM，可在 Worker / Node 中运行
export interface Img { w: number; h: number; data: Uint8ClampedArray } // RGBA
export interface Quad { cx: number; cy: number; w: number; h: number; ang: number } // w 沿文字方向

export const newImg = (w: number, h: number, fill = 255): Img => {
  const data = new Uint8ClampedArray(w * h * 4)
  if (fill) data.fill(fill)
  return { w, h, data }
}

export function toGray(img: Img): Uint8Array {
  const { w, h, data } = img
  const g = new Uint8Array(w * h)
  for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = (data[j] * 77 + data[j + 1] * 150 + data[j + 2] * 29) >> 8
  return g
}

export function grayToImg(g: Uint8Array, w: number, h: number): Img {
  const data = new Uint8ClampedArray(w * h * 4)
  for (let i = 0, j = 0; i < g.length; i++, j += 4) { data[j] = data[j + 1] = data[j + 2] = g[i]; data[j + 3] = 255 }
  return { w, h, data }
}

function halve(img: Img): Img {
  const nw = Math.max(1, img.w >> 1), nh = Math.max(1, img.h >> 1)
  const out = new Uint8ClampedArray(nw * nh * 4)
  const s = img.data
  for (let y = 0; y < nh; y++) {
    const y0 = Math.min(img.h - 1, y * 2), y1 = Math.min(img.h - 1, y * 2 + 1)
    for (let x = 0; x < nw; x++) {
      const x0 = Math.min(img.w - 1, x * 2), x1 = Math.min(img.w - 1, x * 2 + 1)
      const a = (y0 * img.w + x0) * 4, b = (y0 * img.w + x1) * 4, c = (y1 * img.w + x0) * 4, d = (y1 * img.w + x1) * 4
      const o = (y * nw + x) * 4
      for (let k = 0; k < 4; k++) out[o + k] = (s[a + k] + s[b + k] + s[c + k] + s[d + k] + 2) >> 2
    }
  }
  return { w: nw, h: nh, data: out }
}

export function resizeImg(src: Img, nw: number, nh: number): Img {
  nw = Math.max(1, Math.round(nw)); nh = Math.max(1, Math.round(nh))
  let img = src
  while (img.w >= nw * 2 && img.h >= nh * 2) img = halve(img)
  if (img.w === nw && img.h === nh) return img === src ? { w: src.w, h: src.h, data: new Uint8ClampedArray(src.data) } : img
  const out = new Uint8ClampedArray(nw * nh * 4)
  const sx = img.w / nw, sy = img.h / nh, d = img.data
  for (let y = 0; y < nh; y++) {
    const fy = Math.max(0, Math.min(img.h - 1, (y + 0.5) * sy - 0.5))
    const y0 = Math.floor(fy), y1 = Math.min(img.h - 1, y0 + 1), wy = fy - y0
    for (let x = 0; x < nw; x++) {
      const fx = Math.max(0, Math.min(img.w - 1, (x + 0.5) * sx - 0.5))
      const x0 = Math.floor(fx), x1 = Math.min(img.w - 1, x0 + 1), wx = fx - x0
      const a = (y0 * img.w + x0) * 4, b = (y0 * img.w + x1) * 4, c = (y1 * img.w + x0) * 4, e = (y1 * img.w + x1) * 4
      const o = (y * nw + x) * 4
      for (let k = 0; k < 3; k++) {
        const top = d[a + k] * (1 - wx) + d[b + k] * wx
        const bot = d[c + k] * (1 - wx) + d[e + k] * wx
        out[o + k] = top * (1 - wy) + bot * wy
      }
      out[o + 3] = 255
    }
  }
  return { w: nw, h: nh, data: out }
}

/** 旋转 90°*k（k>0 顺时针） */
export function rotate90(img: Img, k: number): Img {
  k = ((k % 4) + 4) % 4
  if (k === 0) return img
  const { w, h, data } = img
  if (k === 2) {
    const out = new Uint8ClampedArray(data.length)
    for (let i = 0; i < w * h; i++) { const j = (w * h - 1 - i) * 4; out[j] = data[i * 4]; out[j + 1] = data[i * 4 + 1]; out[j + 2] = data[i * 4 + 2]; out[j + 3] = 255 }
    return { w, h, data: out }
  }
  const out = new Uint8ClampedArray(data.length)
  const nw = h, nh = w
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const nx = k === 1 ? h - 1 - y : y
    const ny = k === 1 ? x : w - 1 - x
    const s = (y * w + x) * 4, t = (ny * nw + nx) * 4
    out[t] = data[s]; out[t + 1] = data[s + 1]; out[t + 2] = data[s + 2]; out[t + 3] = 255
  }
  return { w: nw, h: nh, data: out }
}

/** 任意角度旋转（弧度，顺时针为正），尺寸不变，白底填充 */
export function rotateImg(img: Img, ang: number): Img {
  const { w, h, data } = img
  const out = new Uint8ClampedArray(data.length); out.fill(255)
  const cos = Math.cos(ang), sin = Math.sin(ang), cx = w / 2, cy = h / 2
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = x - cx, dy = y - cy
      const sx = cos * dx + sin * dy + cx, sy = -sin * dx + cos * dy + cy
      if (sx < 0 || sy < 0 || sx >= w - 1 || sy >= h - 1) continue
      const x0 = sx | 0, y0 = sy | 0, wx = sx - x0, wy = sy - y0
      const a = (y0 * w + x0) * 4, b = a + 4, c = a + w * 4, e = c + 4, o = (y * w + x) * 4
      for (let k = 0; k < 3; k++) out[o + k] = (data[a + k] * (1 - wx) + data[b + k] * wx) * (1 - wy) + (data[c + k] * (1 - wx) + data[e + k] * wx) * wy
    }
  }
  return { w, h, data: out }
}

/** 从旋转矩形采样：输出高度 outH，宽度按比例；ss 为超采样倍数 */
export function sampleQuad(img: Img, q: Quad, outH: number, maxW = 4000, ss = 1): Img {
  const ratio = q.w / Math.max(1, q.h)
  const W = Math.max(8, Math.min(maxW, Math.round(outH * ratio)))
  const Ws = W * ss, Hs = outH * ss
  const cos = Math.cos(q.ang), sin = Math.sin(q.ang)
  const out = new Uint8ClampedArray(Ws * Hs * 4)
  const d = img.data, iw = img.w, ih = img.h
  for (let v = 0; v < Hs; v++) {
    const py = ((v + 0.5) / Hs - 0.5) * q.h
    for (let u = 0; u < Ws; u++) {
      const px = ((u + 0.5) / Ws - 0.5) * q.w
      const sx = q.cx + cos * px - sin * py, sy = q.cy + sin * px + cos * py
      const o = (v * Ws + u) * 4
      if (sx < 0 || sy < 0 || sx > iw - 1 || sy > ih - 1) { out[o] = out[o + 1] = out[o + 2] = 255; out[o + 3] = 255; continue }
      const x0 = sx | 0, y0 = sy | 0, x1 = Math.min(iw - 1, x0 + 1), y1 = Math.min(ih - 1, y0 + 1), wx = sx - x0, wy = sy - y0
      const a = (y0 * iw + x0) * 4, b = (y0 * iw + x1) * 4, c = (y1 * iw + x0) * 4, e = (y1 * iw + x1) * 4
      for (let k = 0; k < 3; k++) out[o + k] = (d[a + k] * (1 - wx) + d[b + k] * wx) * (1 - wy) + (d[c + k] * (1 - wx) + d[e + k] * wx) * wy
      out[o + 3] = 255
    }
  }
  let r: Img = { w: Ws, h: Hs, data: out }
  if (ss > 1) r = resizeImg(r, W, outH)
  return r
}

export function boxBlur(src: Float32Array | Uint8Array, w: number, h: number, r: number): Float32Array {
  const tmp = new Float32Array(w * h), out = new Float32Array(w * h)
  for (let y = 0; y < h; y++) {
    let s = 0; const row = y * w
    for (let x = -r; x <= r; x++) s += src[row + Math.min(w - 1, Math.max(0, x))]
    for (let x = 0; x < w; x++) {
      tmp[row + x] = s / (2 * r + 1)
      s += src[row + Math.min(w - 1, x + r + 1)] - src[row + Math.max(0, x - r)]
    }
  }
  for (let x = 0; x < w; x++) {
    let s = 0
    for (let y = -r; y <= r; y++) s += tmp[Math.min(h - 1, Math.max(0, y)) * w + x]
    for (let y = 0; y < h; y++) {
      out[y * w + x] = s / (2 * r + 1)
      s += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x]
    }
  }
  return out
}

export function otsu(g: Uint8Array | Uint8ClampedArray): number {
  const hist = new Float64Array(256)
  const step = g.length > 2e6 ? 3 : 1
  let n = 0
  for (let i = 0; i < g.length; i += step) { hist[g[i]]++; n++ }
  let sum = 0
  for (let i = 0; i < 256; i++) sum += i * hist[i]
  let wB = 0, sB = 0, best = 0, thr = 127
  for (let t = 0; t < 256; t++) {
    wB += hist[t]; if (!wB) continue
    const wF = n - wB; if (!wF) break
    sB += t * hist[t]
    const mB = sB / wB, mF = (sum - sB) / wF
    const v = wB * wF * (mB - mF) * (mB - mF)
    if (v > best) { best = v; thr = t }
  }
  return thr
}

/** 1D Otsu（用于间距聚类），返回阈值与类间可分度 */
export function otsu1d(vals: number[]): { thr: number; sep: number } | null {
  if (vals.length < 4) return null
  const s = [...vals].sort((a, b) => a - b)
  let best = -1, thr = 0, sep = 0
  for (let i = 1; i < s.length; i++) {
    if (s[i] === s[i - 1]) continue
    const a = s.slice(0, i), b = s.slice(i)
    const ma = a.reduce((x, y) => x + y, 0) / a.length, mb = b.reduce((x, y) => x + y, 0) / b.length
    const v = a.length * b.length * (ma - mb) ** 2
    if (v > best) { best = v; thr = (s[i - 1] + s[i]) / 2; sep = mb / Math.max(1e-6, ma + 1e-3) }
  }
  return { thr, sep }
}

export const median = (a: number[]): number => {
  if (!a.length) return 0
  const s = [...a].sort((x, y) => x - y), m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}
export const percentile = (a: number[], p: number): number => {
  if (!a.length) return 0
  const s = [...a].sort((x, y) => x - y)
  return s[Math.min(s.length - 1, Math.max(0, Math.round(p * (s.length - 1))))]
}
export const tick = () => new Promise<void>((r) => setTimeout(r, 0))
