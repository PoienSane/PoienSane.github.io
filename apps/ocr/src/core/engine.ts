// ONNX 推理引擎：DBNet 检测 + CTC 识别（PP-OCR 系列），运行时通过依赖注入拿到 ort
import { Img, Quad, resizeImg } from './img'

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface RecChar { text: string; p: number; pRaw: number; alts: { text: string; p: number }[]; fc: number; t0: number; t1: number }
export interface RecHyp { chars: RecChar[]; T: number; mean: number; min: number; engine: string; view: string }
export interface DetBox extends Quad { score: number }

/** 标准 CTC 贪心解码：先折叠相邻重复，再去 blank（索引 0）。导出用于单元测试 */
export function ctcCollapse(idx: number[], blank = 0): { id: number; t0: number; t1: number }[] {
  const out: { id: number; t0: number; t1: number }[] = []
  let prev = -1
  for (let t = 0; t < idx.length; t++) {
    const k = idx[t]
    if (k !== prev && k !== blank) out.push({ id: k, t0: t, t1: t })
    else if (k === prev && k !== blank && out.length) out[out.length - 1].t1 = t
    prev = k
  }
  return out
}

export class Engine {
  ort: any
  det: any = null
  ori: any = null
  recs = new Map<string, { sess: any; dict: string[] }>()
  backend = 'wasm'
  temperature = 1.25
  constructor(ort: any) { this.ort = ort }

  async load(kind: 'det' | 'ori' | string, bytes: ArrayBuffer | Uint8Array, dict?: string[], providers: string[] = ['wasm']) {
    const buf = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
    const sess = await this.ort.InferenceSession.create(buf, { executionProviders: providers, graphOptimizationLevel: 'all' })
    if (kind === 'det') this.det = sess
    else if (kind === 'ori') this.ori = sess
    else this.recs.set(kind, { sess, dict: dict! })
    this.backend = providers[0]
  }
  has(kind: string) { return kind === 'det' ? !!this.det : kind === 'ori' ? !!this.ori : this.recs.has(kind) }

  /* ---------------- 方向 ---------------- */
  async orientation(img: Img): Promise<{ k: number; probs: number[] }> {
    if (!this.ori) return { k: 0, probs: [1, 0, 0, 0] }
    const s = 256 / Math.min(img.w, img.h)
    const r = resizeImg(img, Math.max(224, Math.round(img.w * s)), Math.max(224, Math.round(img.h * s)))
    const ox = (r.w - 224) >> 1, oy = (r.h - 224) >> 1
    const f = new Float32Array(3 * 224 * 224)
    const mean = [0.485, 0.456, 0.406], std = [0.229, 0.224, 0.225]
    for (let y = 0; y < 224; y++) for (let x = 0; x < 224; x++) {
      const i = ((y + oy) * r.w + (x + ox)) * 4
      for (let c = 0; c < 3; c++) f[c * 224 * 224 + y * 224 + x] = (r.data[i + c] / 255 - mean[c]) / std[c]
    }
    const out = await this.ori.run({ x: new this.ort.Tensor('float32', f, [1, 3, 224, 224]) })
    const o = out[this.ori.outputNames[0]].data as Float32Array
    const e = Array.from(o).map((v) => Math.exp(v - Math.max(...o)))
    const z = e.reduce((a, b) => a + b, 0)
    const probs = e.map((v) => v / z)
    return { k: probs.indexOf(Math.max(...probs)), probs }
  }

  /* ---------------- 检测 ---------------- */
  async detect(img: Img, opt: { limit?: number; thresh?: number; boxThresh?: number; unclip?: number; minSide?: number } = {}): Promise<{ boxes: DetBox[]; scale: number }> {
    const limit = opt.limit ?? 1600, thresh = opt.thresh ?? 0.3, boxThresh = opt.boxThresh ?? 0.55, unclip = opt.unclip ?? 1.6
    const maxSide = Math.max(img.w, img.h)
    let scale = Math.min(1, limit / maxSide)
    if (maxSide < 960) scale = Math.min(3, 1280 / maxSide)
    let nw = Math.max(32, Math.round((img.w * scale) / 32) * 32), nh = Math.max(32, Math.round((img.h * scale) / 32) * 32)
    const r = resizeImg(img, nw, nh)
    nw = r.w; nh = r.h
    const plane = nw * nh
    const f = new Float32Array(3 * plane)
    const mean = [0.406, 0.456, 0.485], std = [0.225, 0.224, 0.229] // BGR 顺序
    for (let i = 0, j = 0; i < plane; i++, j += 4) {
      f[i] = (r.data[j + 2] / 255 - mean[0]) / std[0]
      f[plane + i] = (r.data[j + 1] / 255 - mean[1]) / std[1]
      f[2 * plane + i] = (r.data[j] / 255 - mean[2]) / std[2]
    }
    const out = await this.det.run({ [this.det.inputNames[0]]: new this.ort.Tensor('float32', f, [1, 3, nh, nw]) })
    const prob = out[this.det.outputNames[0]].data as Float32Array
    const sx = img.w / nw, sy = img.h / nh
    const boxes = dbPostprocess(prob, nw, nh, thresh, boxThresh, unclip).map((b) => ({
      ...b, cx: b.cx * sx, cy: b.cy * sy, w: b.w * sx, h: b.h * sy,
    }))
    return { boxes, scale: 1 / sx }
  }

  /* ---------------- 识别 ---------------- */
  async recognize(key: string, crops: Img[], view = 'enh'): Promise<RecHyp[]> {
    const m = this.recs.get(key)
    if (!m) throw new Error('识别模型未加载: ' + key)
    const order = crops.map((_, i) => i).sort((a, b) => crops[a].w - crops[b].w)
    const results: RecHyp[] = new Array(crops.length)
    let i = 0
    while (i < order.length) {
      const batch: number[] = []
      let maxW = 0
      while (i < order.length && batch.length < 8) {
        const w = crops[order[i]].w
        if (batch.length && (w > maxW * 1.6 + 32 || (batch.length + 1) * w > 6000)) break
        maxW = Math.max(maxW, w); batch.push(order[i]); i++
      }
      const B = batch.length, H = 48, W = Math.max(16, maxW)
      const f = new Float32Array(B * 3 * H * W)
      batch.forEach((ci, bi) => {
        const c = crops[ci]
        const base = bi * 3 * H * W
        for (let y = 0; y < H; y++) for (let x = 0; x < c.w; x++) {
          const s = (y * c.w + x) * 4
          f[base + y * W + x] = (c.data[s + 2] / 255 - 0.5) / 0.5
          f[base + H * W + y * W + x] = (c.data[s + 1] / 255 - 0.5) / 0.5
          f[base + 2 * H * W + y * W + x] = (c.data[s] / 255 - 0.5) / 0.5
        }
      })
      const out = await m.sess.run({ [m.sess.inputNames[0]]: new this.ort.Tensor('float32', f, [B, 3, H, W]) })
      const o = out[m.sess.outputNames[0]]
      const [, T, C] = o.dims as number[]
      const data = o.data as Float32Array
      batch.forEach((ci, bi) => {
        const realT = Math.max(1, Math.min(T, Math.ceil((T * crops[ci].w) / W)))
        results[ci] = this.decode(data, bi * T * C, realT, C, m.dict, key, view)
      })
    }
    return results
  }

  decode(data: Float32Array, off: number, T: number, C: number, dict: string[], engine: string, view: string): RecHyp {
    // 兼容 logits：只保留每帧峰值，不缓存 T×C 的完整 softmax 矩阵。
    let s0 = 0
    for (let c = 0; c < C; c++) s0 += data[off + c]
    const needSoftmax = Math.abs(s0 - 1) > 0.05
    const idx = new Array<number>(T)
    const rowMax = new Float32Array(T)
    for (let t = 0; t < T; t++) {
      const base = off + t * C
      let bi = 0, mx = -Infinity
      for (let c = 0; c < C; c++) if (data[base + c] > mx) { mx = data[base + c]; bi = c }
      if (needSoftmax) {
        let z = 0
        for (let c = 0; c < C; c++) z += Math.exp(data[base + c] - mx)
        rowMax[t] = z > 0 ? 1 / z : 0
      } else rowMax[t] = mx
      idx[t] = bi
    }
    const topAt = (t: number): { c: number; p: number }[] => {
      const base = off + t * C
      let mx = -Infinity, z = 0
      if (needSoftmax) {
        for (let c = 0; c < C; c++) mx = Math.max(mx, data[base + c])
        for (let c = 0; c < C; c++) z += Math.exp(data[base + c] - mx)
      }
      const top: { c: number; p: number }[] = []
      for (let c = 1; c < C; c++) {
        const p = needSoftmax ? Math.exp(data[base + c] - mx) / Math.max(z, 1e-30) : data[base + c]
        if (p < 1e-4) continue
        if (top.length < 5 || p > top[top.length - 1].p) {
          top.push({ c, p }); top.sort((a, b) => b.p - a.p); if (top.length > 5) top.pop()
        }
      }
      return top
    }
    const runs = ctcCollapse(idx, 0)
    const chars: RecChar[] = []
    for (const r of runs) {
      let tp = r.t0
      for (let t = r.t0; t <= r.t1; t++) if (rowMax[t] > rowMax[tp]) tp = t
      const top = topAt(tp)
      const pRaw = rowMax[tp]
      // 温度缩放校准：对 Top-K + 其余质量做归一化
      const rest = Math.max(0, 1 - top.reduce((a, b) => a + b.p, 0))
      const tmp = top.map((x) => Math.pow(Math.max(1e-9, x.p), 1 / this.temperature))
      const restP = Math.pow(Math.max(1e-9, rest), 1 / this.temperature)
      const z = tmp.reduce((a, b) => a + b, 0) + restP
      const cal = tmp.map((x) => x / z)
      const chText = dict[r.id - 1] ?? (r.id === dict.length + 1 ? ' ' : '')
      const alts = top.map((x, k) => ({ text: dict[x.c - 1] ?? (x.c === dict.length + 1 ? ' ' : ''), p: cal[k] })).filter((a) => a.text !== '')
      chars.push({ text: chText, p: cal[0] ?? pRaw, pRaw, alts, fc: ((r.t0 + r.t1 + 1) / 2) / T, t0: r.t0, t1: r.t1 })
    }
    const confs = chars.filter((c) => c.text !== ' ').map((c) => c.p)
    return {
      chars, T, engine, view,
      mean: confs.length ? confs.reduce((a, b) => a + b, 0) / confs.length : 0,
      min: confs.length ? Math.min(...confs) : 0,
    }
  }
}

/* ---------------- DB 后处理（无 OpenCV） ---------------- */
function convexHull(pts: [number, number][]): [number, number][] {
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const cross = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  const lo: [number, number][] = [], up: [number, number][] = []
  for (const p of pts) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p) }
  for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p) }
  up.pop(); lo.pop()
  return lo.concat(up)
}

export function minAreaRect(hull: [number, number][]): Quad {
  let best: Quad = { cx: 0, cy: 0, w: 0, h: 0, ang: 0 }, bestA = Infinity
  const n = hull.length
  const eval_ = (th: number) => {
    const c = Math.cos(th), s = Math.sin(th)
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity
    for (const [x, y] of hull) {
      const u = x * c + y * s, v = -x * s + y * c
      if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v
    }
    const w = u1 - u0, h = v1 - v0, a = w * h
    if (a < bestA) {
      bestA = a
      const cu = (u0 + u1) / 2, cv = (v0 + v1) / 2
      best = { cx: cu * c - cv * s, cy: cu * s + cv * c, w, h, ang: th }
    }
  }
  if (n < 3) { const xs = hull.map((p) => p[0]), ys = hull.map((p) => p[1]); const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys); return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, w: x1 - x0 + 1, h: y1 - y0 + 1, ang: 0 } }
  for (let i = 0; i < n; i++) { const a = hull[i], b = hull[(i + 1) % n]; eval_(Math.atan2(b[1] - a[1], b[0] - a[0])) }
  const q = { ...best }
  if (q.h > q.w) { const t = q.w; q.w = q.h; q.h = t; q.ang += Math.PI / 2 }
  while (q.ang > Math.PI / 2) q.ang -= Math.PI
  while (q.ang <= -Math.PI / 2) q.ang += Math.PI
  return q
}

export function dbPostprocess(prob: Float32Array, w: number, h: number, thresh: number, boxThresh: number, unclip: number): DetBox[] {
  const seen = new Uint8Array(w * h)
  const stack = new Int32Array(w * h)
  const boxes: DetBox[] = []
  for (let s = 0; s < w * h; s++) {
    if (seen[s] || prob[s] <= thresh) continue
    let sp = 0, cnt = 0, sum = 0
    stack[sp++] = s; seen[s] = 1
    let miny = h, maxy = 0
    const pix: number[] = []
    while (sp) {
      const p = stack[--sp]
      pix.push(p); cnt++; sum += prob[p]
      const y = (p / w) | 0, x = p - y * w
      if (y < miny) miny = y; if (y > maxy) maxy = y
      if (x > 0 && !seen[p - 1] && prob[p - 1] > thresh) { seen[p - 1] = 1; stack[sp++] = p - 1 }
      if (x < w - 1 && !seen[p + 1] && prob[p + 1] > thresh) { seen[p + 1] = 1; stack[sp++] = p + 1 }
      if (y > 0 && !seen[p - w] && prob[p - w] > thresh) { seen[p - w] = 1; stack[sp++] = p - w }
      if (y < h - 1 && !seen[p + w] && prob[p + w] > thresh) { seen[p + w] = 1; stack[sp++] = p + w }
    }
    if (cnt < 12) continue
    const score = sum / cnt
    if (score < boxThresh) continue
    const rmin = new Int32Array(maxy - miny + 1).fill(1e9), rmax = new Int32Array(maxy - miny + 1).fill(-1)
    for (const p of pix) { const y = (p / w) | 0, x = p - y * w, r = y - miny; if (x < rmin[r]) rmin[r] = x; if (x > rmax[r]) rmax[r] = x }
    const pts: [number, number][] = []
    for (let r = 0; r < rmin.length; r++) if (rmax[r] >= 0) { pts.push([rmin[r], r + miny], [rmax[r] + 1, r + miny + 1]); pts.push([rmin[r], r + miny + 1], [rmax[r] + 1, r + miny]) }
    const q = minAreaRect(convexHull(pts))
    if (Math.min(q.w, q.h) < 3) continue
    const d = (q.w * q.h * unclip) / (2 * (q.w + q.h))
    boxes.push({ cx: q.cx, cy: q.cy, w: q.w + 2 * d, h: q.h + 2 * d, ang: q.ang, score })
  }
  return boxes
}
