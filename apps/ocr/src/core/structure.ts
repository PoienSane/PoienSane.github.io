// 版面结构：表格、阅读顺序、段落缝合、标题/列表、页眉页脚
import { median, percentile } from './img'
import type { LineMasks } from './preprocess'
import { isEnWord } from './lexicon'
import { cls } from './post'
import type { Block, Box, Cell, Char, Line, Page, Para, Table } from './types'
import { lineText } from './types'

let uid = 0
export const nid = (p: string) => `${p}${(++uid).toString(36)}${Math.random().toString(36).slice(2, 5)}`
const sigmoid = (x: number) => 1 / (1 + Math.exp(-x))
const cxy = (b: Box) => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]

export function lineBoxFromChars(chars: Char[]): Box {
  let b: Box = [1e9, 1e9, -1e9, -1e9]
  for (const c of chars) { b = [Math.min(b[0], c.box[0]), Math.min(b[1], c.box[1]), Math.max(b[2], c.box[2]), Math.max(b[3], c.box[3])] }
  return b
}

/* ---------------- 线框表格 ---------------- */
interface Seg { a: number; b: number; pos: number; n: number } // 沿线范围 [a,b]，垂直位置 pos
function extractSegs(mask: Uint8Array, w: number, h: number, f: number, horizontal: boolean): Seg[] {
  const cw = Math.ceil(w / f), ch = Math.ceil(h / f)
  const outer = horizontal ? ch : cw, inner = horizontal ? cw : ch
  const at = (o: number, i: number) => {
    const x = horizontal ? i : o, y = horizontal ? o : i
    for (let dy = 0; dy < f; dy++) for (let dx = 0; dx < f; dx++) {
      const xx = x * f + dx, yy = y * f + dy
      if (xx < w && yy < h && mask[yy * w + xx]) return true
    }
    return false
  }
  const minLen = Math.max(8, Math.round((horizontal ? w : h) * 0.02 / f))
  const done: Seg[] = []
  let active: Seg[] = []
  for (let o = 0; o < outer; o++) {
    const runs: [number, number][] = []
    let i = 0
    while (i < inner) {
      if (!at(o, i)) { i++; continue }
      let s = i, last = i
      while (i < inner && i - last <= 1) { if (at(o, i)) last = i; i++ }
      if (last - s + 1 >= minLen) runs.push([s, last])
    }
    const next: Seg[] = []
    for (const r of runs) {
      const m = active.find((s) => Math.min(s.b, r[1]) - Math.max(s.a, r[0]) > 0.5 * Math.min(s.b - s.a, r[1] - r[0]))
      if (m) { m.a = Math.min(m.a, r[0]); m.b = Math.max(m.b, r[1]); m.pos = (m.pos * m.n + o) / (m.n + 1); m.n++; next.push(m); active = active.filter((x) => x !== m) }
      else next.push({ a: r[0], b: r[1], pos: o, n: 1 })
    }
    done.push(...active)
    active = next
  }
  done.push(...active)
  return done.filter((s) => s.n <= Math.max(6, 12 / f * 3))
}

export interface Grid { box: Box; table: Table }
export function detectGrids(masks: LineMasks): Grid[] {
  const f = 4
  const H = extractSegs(masks.h, masks.w, masks.ht, f, true), V = extractSegs(masks.v, masks.w, masks.ht, f, false)
  const t = 3
  const par = [...Array(H.length + V.length).keys()]
  const find = (x: number): number => (par[x] === x ? x : (par[x] = find(par[x])))
  H.forEach((h, i) => V.forEach((v, j) => {
    if (v.pos >= h.a - t && v.pos <= h.b + t && h.pos >= v.a - t && h.pos <= v.b + t) par[find(i)] = find(H.length + j)
  }))
  const comps = new Map<number, { h: Seg[]; v: Seg[] }>()
  H.forEach((h, i) => { const r = find(i); (comps.get(r) ?? comps.set(r, { h: [], v: [] }).get(r)!).h.push(h) })
  V.forEach((v, j) => { const r = find(H.length + j); (comps.get(r) ?? comps.set(r, { h: [], v: [] }).get(r)!).v.push(v) })
  const grids: Grid[] = []
  const cluster = (vals: number[]) => {
    const s = [...vals].sort((a, b) => a - b), out: number[][] = []
    for (const v of s) { const l = out[out.length - 1]; if (l && v - l[l.length - 1] <= t + 1) l.push(v); else out.push([v]) }
    return out.map((g) => g.reduce((a, b) => a + b, 0) / g.length)
  }
  for (const { h, v } of comps.values()) {
    if (h.length < 2 || v.length < 2) continue
    const ys = cluster(h.map((s) => s.pos)), xs = cluster(v.map((s) => s.pos))
    if (ys.length < 2 || xs.length < 2) continue
    const R = ys.length - 1, C = xs.length - 1
    if (R * C < 2) continue
    if ((xs[C] - xs[0]) * f < 0.12 * masks.w || (ys[R] - ys[0]) * f < 0.03 * masks.ht) continue // 过小的线框不当作表格
    const vCover = (x: number, y0: number, y1: number) => {
      let cov = 0
      for (const s of v) if (Math.abs(s.pos - x) <= t + 1) cov += Math.max(0, Math.min(s.b, y1) - Math.max(s.a, y0))
      return cov / Math.max(1, y1 - y0)
    }
    const hCover = (y: number, x0: number, x1: number) => {
      let cov = 0
      for (const s of h) if (Math.abs(s.pos - y) <= t + 1) cov += Math.max(0, Math.min(s.b, x1) - Math.max(s.a, x0))
      return cov / Math.max(1, x1 - x0)
    }
    const id = (i: number, j: number) => i * C + j
    const p = [...Array(R * C).keys()]
    const fd = (x: number): number => (p[x] === x ? x : (p[x] = fd(p[x])))
    for (let i = 0; i < R; i++) for (let j = 0; j < C; j++) {
      if (j > 0 && vCover(xs[j], ys[i], ys[i + 1]) < 0.55) p[fd(id(i, j))] = fd(id(i, j - 1))
      if (i > 0 && hCover(ys[i], xs[j], xs[j + 1]) < 0.55) p[fd(id(i, j))] = fd(id(i - 1, j))
    }
    for (let it = 0; it < 4; it++) {
      const bb = new Map<number, [number, number, number, number]>()
      for (let i = 0; i < R; i++) for (let j = 0; j < C; j++) { const r = fd(id(i, j)), b = bb.get(r) ?? [i, j, i, j]; bb.set(r, [Math.min(b[0], i), Math.min(b[1], j), Math.max(b[2], i), Math.max(b[3], j)]) }
      for (const b of bb.values()) for (let i = b[0]; i <= b[2]; i++) for (let j = b[1]; j <= b[3]; j++) p[fd(id(i, j))] = fd(id(b[0], b[1]))
    }
    const bb = new Map<number, [number, number, number, number]>()
    for (let i = 0; i < R; i++) for (let j = 0; j < C; j++) { const r = fd(id(i, j)), b = bb.get(r) ?? [i, j, i, j]; bb.set(r, [Math.min(b[0], i), Math.min(b[1], j), Math.max(b[2], i), Math.max(b[3], j)]) }
    const cells: Cell[] = [...bb.values()].map((b) => ({ r: b[0], c: b[1], rs: b[2] - b[0] + 1, cs: b[3] - b[1] + 1, box: [xs[b[1]] * f, ys[b[0]] * f, xs[b[3] + 1] * f, ys[b[2] + 1] * f] as Box, lines: [] }))
    cells.sort((a, b) => a.r - b.r || a.c - b.c)
    grids.push({ box: [xs[0] * f, ys[0] * f, xs[C] * f, ys[R] * f], table: { rows: R, cols: C, cells, ruled: true } })
  }
  return grids
}

function subLine(l: Line, chars: Char[]): Line {
  const box = lineBoxFromChars(chars)
  return { ...l, id: nid('l'), chars, box }
}

function assignGrid(grid: Grid, lines: Line[]): Line[] {
  const rest: Line[] = []
  const pad = 6
  const inside = (x: number, y: number) => x >= grid.box[0] - pad && x <= grid.box[2] + pad && y >= grid.box[1] - pad && y <= grid.box[3] + pad
  for (const l of lines) {
    const [x, y] = cxy(l.box)
    if (!inside(x, y)) { rest.push(l); continue }
    const buckets = new Map<Cell, Char[]>()
    for (const ch of l.chars) {
      const [px, py] = cxy(ch.box)
      let cell = grid.table.cells.find((c) => px >= c.box[0] && px < c.box[2] && py >= c.box[1] && py < c.box[3])
      if (!cell) {
        let bd = 1e18
        for (const c of grid.table.cells) { const d = Math.hypot(px - (c.box[0] + c.box[2]) / 2, py - (c.box[1] + c.box[3]) / 2); if (d < bd) { bd = d; cell = c } }
      }
      if (cell) (buckets.get(cell) ?? buckets.set(cell, []).get(cell)!).push(ch)
    }
    if (buckets.size === 1) { const [cell] = [...buckets.keys()]; cell.lines.push(l); continue }
    for (const [cell, chars] of buckets) {
      while (chars.length && cls(chars[0].text) === 'sp') chars.shift()
      while (chars.length && cls(chars[chars.length - 1].text) === 'sp') chars.pop()
      if (chars.length) cell.lines.push(subLine(l, chars))
    }
  }
  for (const c of grid.table.cells) c.lines.sort((a, b) => a.box[1] - b.box[1] || a.box[0] - b.box[0])
  return rest
}

/* ---------------- 无线表 ---------------- */
export function borderlessTables(lines: Line[], medE: number): { tables: Table[]; boxes: Box[]; rest: Line[] } {
  const sorted = [...lines].sort((a, b) => cxy(a.box)[1] - cxy(b.box)[1])
  const rows: Line[][] = []
  for (const l of sorted) {
    const r = rows[rows.length - 1]
    if (r && Math.abs(cxy(l.box)[1] - cxy(r[0].box)[1]) < 0.6 * medE) r.push(l); else rows.push([l])
  }
  rows.forEach((r) => r.sort((a, b) => a.box[0] - b.box[0]))
  const multi = rows.map((r) => r.length >= 2 && r.every((l, i) => i === 0 || l.box[0] - r[i - 1].box[2] > 1.5 * medE))
  const tables: Table[] = [], boxes: Box[] = [], used = new Set<Line>()
  let i = 0
  while (i < rows.length) {
    if (!multi[i]) { i++; continue }
    let j = i
    while (j + 1 < rows.length && multi[j + 1]) j++
    if (j - i + 1 >= 3) {
      const run = rows.slice(i, j + 1)
      const xs = run.flatMap((r) => r.map((l) => l.box[0])).sort((a, b) => a - b)
      const cl: number[][] = []
      for (const x of xs) { const l = cl[cl.length - 1]; if (l && x - l[l.length - 1] < 1.5 * medE) l.push(x); else cl.push([x]) }
      const cols = cl.filter((g) => g.length >= Math.max(2, run.length * 0.6)).map((g) => median(g))
      if (cols.length >= 2) {
        const T: Table = { rows: run.length, cols: cols.length, cells: [], ruled: false }
        const cellMap = new Map<string, Cell>()
        run.forEach((r, ri) => {
          const y0 = Math.min(...r.map((l) => l.box[1])), y1 = Math.max(...r.map((l) => l.box[3]))
          for (let ci = 0; ci < cols.length; ci++) cellMap.set(ri + ',' + ci, { r: ri, c: ci, rs: 1, cs: 1, box: [cols[ci] - 0.5 * medE, y0, (cols[ci + 1] ?? Math.max(...r.map((l) => l.box[2])) + 0.5 * medE) - 0.5 * medE, y1], lines: [] })
          for (const l of r) {
            let ci = 0
            for (let k = 0; k < cols.length; k++) if (l.box[0] >= cols[k] - 0.8 * medE) ci = k
            cellMap.get(ri + ',' + ci)!.lines.push(l); used.add(l)
          }
        })
        T.cells = [...cellMap.values()]
        tables.push(T)
        boxes.push([Math.min(...run.flat().map((l) => l.box[0])), Math.min(...run.flat().map((l) => l.box[1])), Math.max(...run.flat().map((l) => l.box[2])), Math.max(...run.flat().map((l) => l.box[3]))])
      }
    }
    i = j + 1
  }
  return { tables, boxes, rest: lines.filter((l) => !used.has(l)) }
}

/* ---------------- 同行合并（检测框被切开的行） ---------------- */
export function mergeAdjacent(lines: Line[]): Line[] {
  const ls = [...lines].sort((a, b) => cxy(a.box)[1] - cxy(b.box)[1] || a.box[0] - b.box[0])
  const out: Line[] = []
  const used = new Set<Line>()
  for (const l of ls) {
    if (used.has(l)) continue
    let cur = l
    for (;;) {
      const nx = ls.find((o) => !used.has(o) && o !== cur && Math.abs(cxy(o.box)[1] - cxy(cur.box)[1]) < 0.3 * Math.max(cur.e, o.e) &&
        o.box[0] - cur.box[2] >= -0.2 * cur.e && o.box[0] - cur.box[2] < 0.7 * cur.e && Math.min(cur.box[3], o.box[3]) - Math.max(cur.box[1], o.box[1]) > 0.6 * Math.min(cur.box[3] - cur.box[1], o.box[3] - o.box[1]))
      if (!nx) break
      used.add(nx)
      const chars = [...cur.chars, ...nx.chars]
      cur = { ...cur, chars, box: lineBoxFromChars(chars), e: Math.max(cur.e, nx.e) }
    }
    used.add(l); out.push(cur)
  }
  return out
}

/* ---------------- XY-cut ---------------- */
function xyCut(lines: Line[], medE: number, depth = 0): Line[][] {
  if (lines.length < 2 || depth > 14) return [lines]
  const byY = [...lines].sort((a, b) => a.box[1] - b.box[1])
  let best = -1, bestGap = 0, maxY = byY[0].box[3]
  for (let i = 1; i < byY.length; i++) { const g = byY[i].box[1] - maxY; if (g > bestGap) { bestGap = g; best = i } maxY = Math.max(maxY, byY[i].box[3]) }
  if (best > 0 && bestGap > 1.5 * medE) return [...xyCut(byY.slice(0, best), medE, depth + 1), ...xyCut(byY.slice(best), medE, depth + 1)]
  const byX = [...lines].sort((a, b) => a.box[0] - b.box[0])
  best = -1; bestGap = 0; let maxX = byX[0].box[2]
  for (let i = 1; i < byX.length; i++) { const g = byX[i].box[0] - maxX; if (g > bestGap) { bestGap = g; best = i } maxX = Math.max(maxX, byX[i].box[2]) }
  if (best > 0 && bestGap > 2.0 * medE) return [...xyCut(byX.slice(0, best), medE, depth + 1), ...xyCut(byX.slice(best), medE, depth + 1)]
  return [lines]
}

/* ---------------- 段落 ---------------- */
const LIST_RE = /^\s*([（(]?\d{1,3}[.)）、．]|[一二三四五六七八九十]+[、．.]|[（(][一二三四五六七八九十]+[)）]|[•·●○■□▪\-–—*]\s|[a-zA-Z][.)]\s)/
export const isListLine = (t: string) => LIST_RE.test(t)
const SENT_END = /[。！？.!?；;：:”」』）)]$/

export function buildParas(lines: Line[], refLeft: number, pageLeft: number, medE: number): Para[] {
  if (!lines.length) return []
  const e = Math.max(...lines.map((l) => l.e), 4)
  const L = refLeft
  const R = percentile(lines.map((l) => l.box[2]), 0.9)
  const gaps: number[] = []
  for (let i = 0; i + 1 < lines.length; i++) gaps.push(lines[i + 1].box[1] - lines[i].box[3])
  const medGap = Math.max(1, median(gaps))
  const paras: Para[] = []
  let start = 0
  const texts = lines.map(lineText)
  const mk = (s: number, en: number): Para => {
    const ls = lines.slice(s, en + 1)
    const left = ls.map((l) => l.box[0] - L), right = ls.map((l) => R - l.box[2])
    let align: Para['align'] = 'left'
    const ctr = ls.every((_l, i) => Math.abs(left[i] - right[i]) < 0.8 * e) && left.every((v) => v > 1.5 * e)
    if (ctr) align = 'center'
    else if (ls.length >= 1 && right.every((v) => v < 0.6 * e) && left.every((v) => v > 4 * e)) align = 'right'
    else if (ls.length >= 4 && ls.slice(0, -1).every((_x, i) => right[i] < 0.6 * e)) align = 'justify'
    const kind = isListLine(texts[s]) ? 'list' : 'text'
    return { start: s, end: en, indentFirst: Math.max(0, (ls[0].box[0] - L) / e), indentLeft: Math.max(0, (Math.min(...ls.slice(1).map((l) => l.box[0]), ls[0].box[0]) - pageLeft) / e), align, kind }
  }
  for (let i = 0; i + 1 < lines.length; i++) {
    const a = lines[i], b = lines[i + 1]
    const indentB = (b.box[0] - L) / e
    const f1 = (R - a.box[2]) / e
    const gapRatio = (b.box[1] - a.box[3]) / medGap
    const z = 2.2 - 0.9 * Math.min(f1, 6) - 3.0 * Math.min(Math.max(indentB, 0), 2.5) / 2 - (SENT_END.test(texts[i]) ? 1.3 : 0) +
      (/^[a-z]/.test(texts[i + 1]) ? 2.5 : 0) - 1.6 * Math.min(Math.max(gapRatio - 1, 0), 2) - (isListLine(texts[i + 1]) ? 3 : 0) - ((a.box[2] - a.box[0]) < 0.7 * (R - L) ? 1.0 : 0) - (Math.abs(b.e - a.e) > 0.25 * a.e ? 2 : 0)
    void medE
    if (sigmoid(z) < 0.5) { paras.push(mk(start, i)); start = i + 1 }
  }
  paras.push(mk(start, lines.length - 1))
  return paras
}

/** 合并同段多行为文本：中文直连，英文补空格，行尾连字符修复 */
export function joinLines(a: string, b: string): string {
  if (!a) return b
  if (!b) return a
  const cjkEnd = /[\u3000-\u303f\u3400-\u9fff\uff00-\uffef]$/.test(a), cjkStart = /^[\u3000-\u303f\u3400-\u9fff\uff00-\uffef]/.test(b)
  if (cjkEnd || cjkStart) return a + b
  if (/[A-Za-z]-$/.test(a) && /^[a-z]/.test(b)) {
    const L = a.match(/([A-Za-z]+)-$/)![1], R = b.match(/^[a-z]+/)![0]
    return isEnWord(L + R) ? a.slice(0, -1) + b : a + b
  }
  return a + ' ' + b
}
export function paraText(lines: Line[], p: Para): string {
  let s = ''
  for (let i = p.start; i <= p.end; i++) s = joinLines(s, lineText(lines[i]))
  return s
}

/* ---------------- 页面结构 ---------------- */
export function buildBlocks(allLines: Line[], W: number, H: number, grids: Grid[]): Block[] {
  let lines = allLines
  const blocks: Block[] = []
  const medE = Math.max(6, median(lines.map((l) => l.e)) || 12)
  for (const g of grids) {
    lines = assignGrid(g, lines)
    blocks.push({ id: nid('b'), type: 'table', box: g.box, order: 0, lines: [], paras: [], table: g.table })
  }
  if (lines.length >= 6) {
    const bt = borderlessTables(lines, medE)
    bt.tables.forEach((t, i) => blocks.push({ id: nid('b'), type: 'table', box: bt.boxes[i], order: 0, lines: [], paras: [], table: t }))
    lines = bt.rest
  }
  const groups = xyCut(lines, medE)
  const textBlocks: Block[] = groups.map((g) => {
    const ls = [...g].sort((a, b) => cxy(a.box)[1] - cxy(b.box)[1] || a.box[0] - b.box[0])
    const box = ls.reduce<Box>((b, l) => [Math.min(b[0], l.box[0]), Math.min(b[1], l.box[1]), Math.max(b[2], l.box[2]), Math.max(b[3], l.box[3])], [1e9, 1e9, -1e9, -1e9])
    return { id: nid('b'), type: 'text' as const, box, order: 0, lines: ls, paras: [] }
  })
  const pageLeft = percentile(lines.map((l) => l.box[0]), 0.05)
  for (const b of textBlocks) {
    const bw = b.box[2] - b.box[0]
    const peers = textBlocks.filter((o) => Math.min(o.box[2], b.box[2]) - Math.max(o.box[0], b.box[0]) > 0.5 * Math.min(bw, o.box[2] - o.box[0]))
    const refLeft = percentile(peers.flatMap((o) => o.lines.map((l) => l.box[0])), 0.1)
    b.paras = buildParas(b.lines, Math.min(refLeft, b.box[0] + 1e-3), pageLeft, medE)
    const bl = b.lines.length
    const txt = b.lines.map(lineText)
    const bigE = median(b.lines.map((l) => l.e))
    const centered = Math.abs((b.box[0] + b.box[2]) / 2 - W / 2) < 0.08 * W
    if (bl <= 2 && txt.join('').length <= 40 && (bigE >= 1.3 * medE || (bigE >= 1.12 * medE && (b.lines[0].bold || centered)))) { b.type = 'title'; b.paras.forEach((p) => (p.kind = 'title')) }
    else if (b.paras.filter((p) => p.kind === 'list').length >= Math.max(1, b.paras.length * 0.6)) b.type = 'list'
    const cy = (b.box[1] + b.box[3]) / 2
    if (bl <= 2 && (cy < H * 0.06 || cy > H * 0.94) && bigE <= 1.1 * medE) b.type = cy < H * 0.5 ? 'header' : 'footer'
    if (cy > H * 0.9 && bl === 1 && /^[-–—\s]*(第\s*)?\d{1,4}(\s*页)?[-–—\s]*$/.test(txt[0])) b.type = 'footer'
  }
  const all = [...blocks, ...textBlocks]
  // 阅读顺序：表格按其纵向位置插入
  const ordered: Block[] = []
  const tb = all.filter((b) => b.type === 'table').sort((a, b) => a.box[1] - b.box[1])
  const nonT = textBlocks
  let ti = 0
  for (const b of nonT) {
    while (ti < tb.length && tb[ti].box[1] < b.box[1] && tb[ti].box[0] < b.box[2]) ordered.push(tb[ti++])
    ordered.push(b)
  }
  while (ti < tb.length) ordered.push(tb[ti++])
  ordered.forEach((b, i) => (b.order = i))
  return ordered
}

/** 跨页重复文本识别页眉页脚 */
export function markHeadersFooters(pages: Page[]) {
  const key = (b: Block) => b.lines.map(lineText).join('').replace(/\d+/g, '#').replace(/\s/g, '')
  const cnt = new Map<string, number>()
  const cands: [Page, Block, string][] = []
  for (const p of pages) for (const b of p.blocks) {
    if (b.type === 'table' || !b.lines.length || b.lines.length > 2) continue
    const cy = (b.box[1] + b.box[3]) / 2
    if (cy < p.height * 0.09 || cy > p.height * 0.91) { const k = key(b); cands.push([p, b, k]); cnt.set(k, (cnt.get(k) || 0) + 1) }
  }
  const need = Math.max(2, Math.ceil(pages.length * 0.5))
  for (const [p, b, k] of cands) if (pages.length >= 2 && (cnt.get(k) || 0) >= need && k.length > 0) b.type = (b.box[1] + b.box[3]) / 2 < p.height / 2 ? 'header' : 'footer'
}
