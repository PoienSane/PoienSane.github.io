// OCR 主流水线：S1~S10
import { Engine, DetBox, RecHyp } from './engine'
import { Img, median, otsu, rotate90, sampleQuad, tick, toGray } from './img'
import { analyzePage, defaultPre, enhance, estimateSkew, deskewImg, PreOpts, sharpen } from './preprocess'
import { PostOpts, postprocessLine, defaultPost } from './post'
import { Hyp, rover, VotedChar } from './rover'
import { buildBlocks, detectGrids, lineBoxFromChars, mergeAdjacent, nid } from './structure'
import { scanPage } from './fields'
import type { Block, Box, Char, FieldIssue, Line, Page, PageStats } from './types'
import { isHan } from './types'

export interface RunOpts {
  mode: 'fast' | 'precise'
  useB: boolean; views: boolean; tau: number
  lang: 'auto' | 'zh' | 'en'
  pre: PreOpts; post: PostOpts
  maskBoxes?: Box[]
  keepRaw?: boolean
  keyA: string; keyB: string
  detLimit?: number
}
export const defaultRun: RunOpts = { mode: 'precise', useB: true, views: true, tau: 0.9, lang: 'auto', pre: defaultPre, post: defaultPost, keyA: 'A', keyB: 'B' }
export type Progress = (stage: string, frac: number) => void

export async function prepareBase(engine: Engine, img: Img, pre: PreOpts): Promise<{ img: Img; orient: number; skew: number; blank: boolean; crop: boolean }> {
  let orient = 0, skew = 0
  let cur = img
  if (pre.orient && engine.has('ori')) {
    const r = await engine.orientation(cur)
    if (r.k > 0 && r.probs[r.k] > 0.6) { cur = rotate90(cur, -r.k); orient = r.k }
  }
  if (pre.deskew) {
    const a = estimateSkew(cur)
    if (Math.abs(a) > (0.05 * Math.PI) / 180 && Math.abs(a) < (10 * Math.PI) / 180) { cur = deskewImg(cur, a); skew = a }
  }
  const an = analyzePage(cur)
  return { img: cur, orient, skew, blank: an.blank, crop: false }
}

const area = (b: DetBox) => b.w * b.h
const aabb = (b: DetBox): Box => {
  const c = Math.abs(Math.cos(b.ang)), s = Math.abs(Math.sin(b.ang))
  const hw = (b.w * c + b.h * s) / 2, hh = (b.w * s + b.h * c) / 2
  return [b.cx - hw, b.cy - hh, b.cx + hw, b.cy + hh]
}
/** L1：框 NMS（包含度 > 0.5 合并） */
export function nmsBoxes(bs: DetBox[]): DetBox[] {
  const sorted = [...bs].sort((a, b) => area(b) - area(a))
  const keep: DetBox[] = []
  for (const b of sorted) {
    const A = aabb(b)
    let dup = false
    for (const k of keep) {
      const K = aabb(k)
      const iw = Math.min(A[2], K[2]) - Math.max(A[0], K[0]), ih = Math.min(A[3], K[3]) - Math.max(A[1], K[1])
      if (iw > 0 && ih > 0 && (iw * ih) / Math.min((A[2] - A[0]) * (A[3] - A[1]), (K[2] - K[0]) * (K[3] - K[1])) > 0.5) { dup = true; break }
    }
    if (!dup) keep.push(b)
  }
  return keep
}

interface Refined { x0: number[]; x1: number[]; r0: number; r1: number; density: number; cnt: Uint16Array; bin: Uint8Array; W: number }
/** 墨迹精修：用列投影的谷值切分字符，得到紧致字框与真实字间距 */
export function refine(crop: Img, chars: { fc: number }[]): Refined {
  const g = toGray(crop), W = crop.w, H = crop.h
  const thr = Math.min(otsu(g), 200) * 0.92
  const bin = new Uint8Array(W * H)
  const cnt = new Uint16Array(W), rows = new Uint16Array(H)
  let inkPx = 0
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (g[y * W + x] < thr) { bin[y * W + x] = 1; cnt[x]++; rows[y]++; inkPx++ }
  let r0 = 0, r1 = H - 1
  while (r0 < H - 1 && rows[r0] < 2) r0++
  while (r1 > r0 && rows[r1] < 2) r1--
  const n = chars.length
  const bounds: number[] = [0]
  for (let i = 0; i < n - 1; i++) {
    const lo = chars[i].fc * W, hi = chars[i + 1].fc * W, d = hi - lo
    const a = Math.max(0, Math.floor(lo + 0.2 * d)), b = Math.min(W - 1, Math.ceil(hi - 0.2 * d)), mid = (lo + hi) / 2
    let bx = Math.round(mid), bs = 1e18
    for (let x = a; x <= b; x++) { const s = cnt[x] * 1000 + Math.abs(x - mid); if (s < bs) { bs = s; bx = x } }
    bounds.push(bx)
  }
  bounds.push(W)
  const x0: number[] = [], x1: number[] = []
  for (let i = 0; i < n; i++) {
    let a = -1, b = -1
    for (let x = bounds[i]; x < bounds[i + 1]; x++) if (cnt[x] > 0) { if (a < 0) a = x; b = x }
    if (a < 0) { const c = chars[i].fc * W; a = c - 1; b = c + 1 }
    x0.push(a); x1.push(b + 1)
  }
  const span = Math.max(1, (x1[n - 1] ?? 1) - (x0[0] ?? 0)) * Math.max(1, r1 - r0 + 1)
  return { x0, x1, r0, r1, density: inkPx / span, cnt, bin, W }
}

/** 己/已/巳 的笔画开口启发式（仅服务这一组高频混淆对） */
function strokeHint(rf: Refined, i: number, H: number): string | null {
  const a = rf.x0[i], b = rf.x1[i], w = b - a
  if (w < 6) return null
  const y0 = rf.r0, h = rf.r1 - rf.r0 + 1
  const band0 = Math.round(a + 0.8 * w), band1 = Math.min(rf.W - 1, Math.round(a + 0.95 * w))
  let have = 0, tot = 0
  for (let y = Math.round(y0 + 0.08 * h); y <= Math.round(y0 + 0.48 * h) && y < H; y++) {
    tot++
    for (let x = band0; x <= band1; x++) if (rf.bin[y * rf.W + x]) { have++; break }
  }
  if (!tot) return null
  const f = have / tot
  return f > 0.7 ? '巳' : f < 0.2 ? '己' : '已'
}

const RISK_CONF = new Set('己已巳末未日曰口目土士戊戌戍人入八大太犬办力干于千午牛天夫0O1lI5S'.split(''))

function suspicious(h: RecHyp, tau: number): boolean {
  if (h.chars.length === 0) return false
  if (h.min < tau) return true
  const t = h.chars.map((c) => c.text)
  for (let i = 0; i < t.length; i++) {
    if (RISK_CONF.has(t[i]) && h.chars[i].p < 0.97) return true
    if (i > 0 && t[i] === t[i - 1] && t[i] !== ' ') return true
  }
  if (/\d{6,}/.test(t.join(''))) return true
  return false
}

export interface PageOut { blocks: Block[]; issues: FieldIssue[]; stats: PageStats; enh?: Img; notes: string[]; lines: Line[]; raw?: Line[] }

export async function ocrImage(engine: Engine, base: Img, o: RunOpts, progress: Progress = () => {}): Promise<PageOut> {
  const t0 = performance.now()
  const notes: string[] = []
  progress('图像预处理', 0.05)
  const pre = enhance(base, o.mode === 'fast' ? { ...o.pre, lines: o.pre.lines } : o.pre)
  notes.push(...pre.notes)
  const enh = pre.enh
  if (o.maskBoxes) for (const b of o.maskBoxes) {
    const x0 = Math.max(0, Math.floor(b[0])), x1 = Math.min(enh.w, Math.ceil(b[2])), y0 = Math.max(0, Math.floor(b[1])), y1 = Math.min(enh.h, Math.ceil(b[3]))
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * enh.w + x) * 4; enh.data[i] = enh.data[i + 1] = enh.data[i + 2] = 255 }
  }
  await tick()
  progress('文本检测', 0.15)
  const limit = o.detLimit ?? (o.mode === 'fast' ? 1280 : 1920)
  let det = await engine.detect(enh, { limit })
  if (!det.boxes.length) det = await engine.detect(base, { limit })
  const boxes = nmsBoxes(det.boxes).sort((a, b) => a.cy - b.cy || a.cx - b.cx)
  notes.push(`检测 ${det.boxes.length} → NMS ${boxes.length}`)
  await tick()

  /* S5 第一引擎 */
  const mk = (src: Img, q: DetBox, ss?: number) => sampleQuad(src, q, 48, 3200, ss ?? (q.h > 96 ? 2 : 1))
  const cropsEnh = boxes.map((q) => mk(enh, q))
  const hypsA: RecHyp[] = []
  const CH = 24
  for (let i = 0; i < cropsEnh.length; i += CH) {
    progress('第一引擎识别', 0.2 + 0.4 * (i / Math.max(1, cropsEnh.length)))
    hypsA.push(...(await engine.recognize(o.keyA, cropsEnh.slice(i, i + CH), 'enh')))
    await tick()
  }

  /* S6 级联复核 */
  const hasB = o.useB && engine.has(o.keyB)
  const sus: number[] = []
  if (o.mode === 'precise') hypsA.forEach((h, i) => { if (suspicious(h, o.tau)) sus.push(i) })
  const extra: Hyp[][] = boxes.map(() => [])
  if (sus.length) {
    progress('级联复核', 0.62)
    const jobs: { key: string; view: string; w: number; crops: Img[]; idx: number[] }[] = []
    const origCrops = sus.map((i) => mk(base, boxes[i]))
    const sharpCrops = sus.map((i) => sharpen(cropsEnh[i], 0.9))
    const wideCrops = sus.map((i) => mk(enh, { ...boxes[i], h: boxes[i].h * 1.2, w: boxes[i].w + boxes[i].h * 0.3 }))
    if (o.views) {
      jobs.push({ key: o.keyA, view: 'orig', w: 0.8, crops: origCrops, idx: sus })
      jobs.push({ key: o.keyA, view: 'sharp', w: 0.8, crops: sharpCrops, idx: sus })
      jobs.push({ key: o.keyA, view: 'wide', w: 0.8, crops: wideCrops, idx: sus })
    }
    if (hasB) {
      jobs.push({ key: o.keyB, view: 'enh', w: 1.15, crops: sus.map((i) => cropsEnh[i]), idx: sus })
      if (o.views) jobs.push({ key: o.keyB, view: 'orig', w: 0.9, crops: origCrops, idx: sus })
    }
    let jn = 0
    for (const j of jobs) {
      const res = await engine.recognize(j.key, j.crops, j.view)
      res.forEach((h, k) => extra[j.idx[k]].push({ chars: h.chars, w: j.w, engine: j.key === o.keyB ? 'engineB' : 'engineA', view: j.view }))
      progress('级联复核', 0.62 + 0.2 * (++jn / jobs.length))
      await tick()
    }
  }

  /* S7 字符级重建 */
  progress('字符重建与后处理', 0.85)
  const lines: Line[] = []
  const densities: number[] = []
  boxes.forEach((q, li) => {
    const hA = hypsA[li]
    if (!hA.chars.length) return
    let voted: VotedChar[]
    const engines = new Set<string>(['engineA'])
    if (extra[li].length) {
      const hyps: Hyp[] = [{ chars: hA.chars, w: 1, engine: 'engineA', view: 'enh' }, ...extra[li]]
      hyps.forEach((h) => engines.add(h.engine))
      voted = rover(hyps)
    } else voted = hA.chars.map((c) => ({ ...c, agree: 1, n: 1, disagree: false, srcEngine: 'engineA', voted: false }))
    voted = voted.filter((c) => c.text !== '')
    if (!voted.length) return
    const crop = cropsEnh[li]
    const rf = refine(crop, voted)
    const Wc = crop.w, sx = q.w / Wc, sy = q.h / 48
    const cos = Math.cos(q.ang), sin = Math.sin(q.ang)
    const toPage = (u: number, v: number) => { const px = (u - Wc / 2) * sx, py = (v - 24) * sy; return [q.cx + cos * px - sin * py, q.cy + sin * px + cos * py] }
    const inkH = (rf.r1 - rf.r0 + 1) * sy
    const hanW = voted.map((c, i) => (isHan(c.text) ? (rf.x1[i] - rf.x0[i]) * sx : 0)).filter((v) => v > 0)
    const e = hanW.length >= 3 ? 0.5 * (median(hanW) / 0.93 + inkH) : Math.max(6, inkH * 1.05)
    const chars: Char[] = voted.map((c, i) => {
      const pts = [toPage(rf.x0[i], rf.r0), toPage(rf.x1[i], rf.r0), toPage(rf.x0[i], rf.r1 + 1), toPage(rf.x1[i], rf.r1 + 1)]
      const box: Box = [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))]
      let alts = c.alts
      if (c.text !== ' ' && c.p < 0.9 && '己已巳'.includes(c.text)) {
        const hint = strokeHint(rf, i, crop.h)
        if (hint) alts = alts.map((a) => (a.text === hint ? { ...a, p: Math.min(0.95, a.p + 0.08) } : a))
      }
      const flags: Char['flags'] = c.disagree ? ['disagree'] : []
      return { text: c.text, box, conf: c.p, alts: alts.map((a) => ({ text: a.text, p: a.p })), src: c.voted ? 'vote' : c.srcEngine === 'engineB' ? 'engineB' : 'engineA', flags }
    })
    densities.push(rf.density)
    const line: Line = {
      id: nid('l'), box: lineBoxFromChars(chars), angle: q.ang, script: 'mixed', chars, e,
      src: 'ocr', views: 1 + extra[li].length, quad: { cx: q.cx, cy: q.cy, w: q.w, h: q.h, ang: q.ang },
      vertical: Math.abs(q.ang) > 1.0, engines: [...engines],
    }
    ;(line as Line & { _d?: number })._d = rf.density
    lines.push(line)
  })
  const medD = median(densities)
  for (const l of lines) { const d = (l as Line & { _d?: number })._d ?? 0; l.bold = l.chars.length >= 3 && medD > 0 && d > 1.35 * medD; delete (l as Line & { _d?: number })._d }

  /* S8 后处理 + S9 结构 */
  const merged = mergeAdjacent(lines)
  const raw = o.keepRaw ? (JSON.parse(JSON.stringify(merged)) as Line[]) : undefined
  const post = o.lang === 'en' ? { ...o.post, lm: false } : o.post
  for (const l of merged) postprocessLine(l, post)
  const grids = pre.masks ? detectGrids(pre.masks) : []
  const blocks = buildBlocks(merged, base.w, base.h, grids)
  const page = { blocks, width: base.w, height: base.h } as unknown as Page
  const issues = scanPage(page)
  let lowconf = 0, fixes = 0, chars = 0
  for (const l of merged) for (const c of l.chars) { chars++; if (c.flags.includes('lowconf')) lowconf++; if (c.fix) fixes++ }
  const stats: PageStats = { ms: performance.now() - t0, lines: merged.length, chars, lowconf, fixes, cascade: sus.length, engine: hasB ? 'A+B' : 'A', backend: engine.backend, skew: 0, orient: 0 }
  progress('完成', 1)
  return { blocks, issues, stats, enh, notes, lines: merged, raw }
}

export { defaultPost }
