// 后处理链：防重复 → 汉字受限仲裁 → 空格决策 → 标记风险
import { median, otsu1d } from './img'
import { confGroups, inSameGroup, isEnWord, lmContextScore, lmKnown } from './lexicon'
import type { Char, Line, Box } from './types'
import { isHan } from './types'

export interface PostOpts {
  lambda: number; delta: number; lock: number; low: number; arb: number
  spaceMode: 'fidelity' | 'normalize'; spacedTitle: 'merge' | 'keep'
  w: { a: number; b: number; c: number; d: number }
  userDict: string[]; protectedTexts: string[]
  confBias: Record<string, number>
  dedupe: boolean; lm: boolean
}
export const defaultPost: PostOpts = {
  lambda: 0.25, delta: 0.4, lock: 0.98, low: 0.8, arb: 0.9,
  spaceMode: 'fidelity', spacedTitle: 'merge',
  w: { a: 1.0, b: 1.4, c: 1.2, d: 0 },
  userDict: [], protectedTexts: [], confBias: {}, dedupe: true, lm: true,
}

type Cls = 'cjk' | 'cp' | 'la' | 'di' | 'lp' | 'sp'
export function cls(t: string): Cls {
  if (t === ' ' || t === '　' || t === '\t') return 'sp'
  if (/[\u3400-\u9fff\uf900-\ufaff\u3040-\u30ff\uac00-\ud7af\uff10-\uff19\uff21-\uff3a\uff41-\uff5a]/.test(t)) return 'cjk'
  if (/[\u3000-\u303f\uff00-\uffef\u2014\u2026\u00b7\u2018\u2019\u201c\u201d]/.test(t)) return 'cp'
  if (/[A-Za-z]/.test(t)) return 'la'
  if (/[0-9]/.test(t)) return 'di'
  return 'lp'
}
const CLOSE = new Set('.,;:!?)]}%'.split(''))
const OPEN = new Set('([{'.split(''))
const NARROW = new Set('ilj1I|.,:;!\''.split(''))
const SEMI = new Set('frt'.split(''))
const WIDE = new Set('mwMW'.split(''))

const sigmoid = (x: number) => 1 / (1 + Math.exp(-x))
const cx = (b: Box) => (b[0] + b[2]) / 2
const iou = (a: Box, b: Box) => {
  const ix = Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])), iy = Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]))
  const i = ix * iy, u = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - i
  return u > 0 ? i / u : 0
}
export const unionBox = (a: Box, b: Box): Box => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]

const advanceCache = new WeakMap<Line, { chars: Char[]; byClass: Map<Cls, number> }>()
function advanceOf(line: Line, c: string): number {
  const k = cls(c)
  let cached = advanceCache.get(line)
  if (!cached || cached.chars !== line.chars) {
    const byClass = new Map<Cls, number>()
    const cs = line.chars.filter((x) => cls(x.text) !== 'sp')
    for (const kind of ['cjk', 'cp', 'la', 'di', 'lp'] as Cls[]) {
      const ds: number[] = []
      for (let i = 0; i + 1 < cs.length; i++) {
        if (cls(cs[i].text) === kind && cls(cs[i + 1].text) === kind && cs[i].text !== cs[i + 1].text)
          ds.push(cx(cs[i + 1].box) - cx(cs[i].box))
      }
      byClass.set(kind, ds.length >= 2 ? median(ds) : kind === 'cjk' || kind === 'cp' ? line.e * 0.95 : line.e * 0.5)
    }
    cached = { chars: line.chars, byClass }; advanceCache.set(line, cached)
  }
  let adv = cached.byClass.get(k) ?? line.e * 0.5
  if (k === 'la' || k === 'di' || k === 'lp') adv *= NARROW.has(c) ? 0.4 : SEMI.has(c) ? 0.7 : WIDE.has(c) ? 1.3 : 1
  return Math.max(adv, 2)
}

/** L3 几何验证 + L7 异常检测 */
export function dedupeLine(line: Line) {
  const out: Char[] = []
  for (const ch of line.chars) {
    const prev = out[out.length - 1]
    if (prev && prev.text === ch.text && cls(ch.text) !== 'sp' && cls(ch.text) !== 'cp') {
      const adv = advanceOf(line, ch.text)
      const cd = Math.abs(cx(ch.box) - cx(prev.box))
      const gap = ch.box[0] - prev.box[2]
      const ov = iou(prev.box, ch.box)
      if (ov > 0.3 || (cd < 0.6 * adv && gap <= 0.04 * line.e)) {
        const keep = ch.conf > prev.conf ? ch : prev
        const merged: Char = { ...keep, box: unionBox(prev.box, ch.box), flags: [...new Set([...keep.flags, 'autofix' as const])] }
        merged.fix = { kind: 'dedupe', from: prev.text + ch.text, to: keep.text, visP: Math.min(prev.conf, ch.conf), gain: 0, restore: { ...(keep === ch ? prev : ch) }, reason: `重复字符几何不成立：中心距 ${cd.toFixed(1)}px < 0.6×步进 ${(0.6 * adv).toFixed(1)}px 且无墨迹间隙（IoU ${ov.toFixed(2)}）` }
        out[out.length - 1] = merged
        continue
      }
      if (cd < 0.85 * adv || gap < 0.06 * line.e) { prev.flags.push('dupcheck'); ch.flags.push('dupcheck') }
    }
    out.push(ch)
  }
  // L7：同字连续 ≥3
  let i = 0
  while (i < out.length) {
    let j = i
    while (j + 1 < out.length && out[j + 1].text === out[i].text && cls(out[i].text) !== 'sp') j++
    if (j - i >= 2 && !/[.\-—=*_…·]/.test(out[i].text)) for (let k = i; k <= j; k++) if (!out[k].flags.includes('dupcheck')) out[k].flags.push('dupcheck')
    i = j + 1
  }
  line.chars = out
}

export function markProtected(line: Line, o: PostOpts) {
  const text = line.chars.map((c) => c.text).join('')
  const mark = (s: number, e: number) => { for (let i = s; i < e && i < line.chars.length; i++) if (!line.chars[i].flags.includes('protected')) line.chars[i].flags.push('protected') }
  for (const m of text.matchAll(/[A-Za-z0-9][A-Za-z0-9@._:/\-+%¥$#,]*[0-9@][A-Za-z0-9@._:/\-+%¥$#,]*/g)) if (m[0].length >= 3) mark(m.index!, m.index! + m[0].length)
  for (const m of text.matchAll(/https?:\/\/[^\s\u3000-\u9fff]+/g)) mark(m.index!, m.index! + m[0].length)
  for (const w of o.protectedTexts) { if (!w) continue; let p = text.indexOf(w); while (p >= 0) { mark(p, p + w.length); p = text.indexOf(w, p + w.length) } }
}

/** 汉字消歧：候选只来自 Top-K；LM 只作裁判 */
export function arbitrate(line: Line, o: PostOpts) {
  const cs = line.chars
  for (let i = 0; i < cs.length; i++) {
    const c = cs[i]
    if (c.conf >= o.lock) { if (!c.flags.includes('locked')) c.flags.push('locked'); continue }
    if (c.flags.includes('protected') || cls(c.text) === 'sp') continue
    if (confGroups(c.text).length && c.conf < o.arb) c.flags.push('confusable')
    if (c.conf >= o.arb || !o.lm) continue
    if (!isHan(c.text) && !c.alts.some((a) => isHan(a.text))) continue
    const prev = cs[i - 1] && isHan(cs[i - 1].text) ? cs[i - 1].text : undefined
    const next = cs[i + 1] && isHan(cs[i + 1].text) ? cs[i + 1].text : undefined
    if (!prev && !next) continue
    // 只有当 LM 认识原字时才有资格裁判；候选需与原字视觉概率同量级
    if (!lmKnown(c.text)) continue
    const cands = [{ text: c.text, p: Math.max(c.conf, 1e-4) }, ...c.alts.filter((a) => a.text !== c.text && a.p >= 0.05 && a.p >= 0.5 * c.conf && isHan(a.text) && lmKnown(a.text))]
    if (cands.length < 2) continue
    const cur = lmContextScore(prev, c.text, next)
    const score = (t: string, p: number) => {
      // LM 增益封顶 ±4 nat，避免罕见搭配一票否决视觉证据
      const lm = Math.max(-4, Math.min(4, lmContextScore(prev, t, next) - cur)) + cur
      let s = Math.log(p) + o.lambda * lm
      // 用户词库：构成词则加分
      const around = (prev ?? '') + t + (next ?? '')
      for (const w of o.userDict) if (w.length > 1 && w.includes(t) && around.includes(w.slice(Math.max(0, w.indexOf(t) - 1), w.indexOf(t) + 2))) s += 1.2
      const b = o.confBias[c.text + '>' + t]
      if (b) s += 0.3 * Math.log(1 + b)
      return s
    }
    const base = score(cands[0].text, cands[0].p)
    let best = cands[0], bs = base
    for (const k of cands.slice(1)) { const s = score(k.text, k.p); if (s > bs) { bs = s; best = k } }
    if (best.text !== c.text && bs - base >= o.delta) {
      const kind = inSameGroup(c.text, best.text) ? 'confusable' : 'lm'
      c.fix = { kind, from: c.text, to: best.text, visP: best.p, gain: bs - base, reason: `视觉 P=${best.p.toFixed(2)}（原字 ${c.conf.toFixed(2)}），语言模型增益 +${(bs - base).toFixed(2)}（λ=${o.lambda}）` }
      c.text = best.text; c.conf = best.p
      c.alts = [{ text: c.fix.from, p: cands[0].p }, ...c.alts.filter((a) => a.text !== best.text && a.text !== c.fix!.from)].slice(0, 5)
      if (!c.flags.includes('autofix')) c.flags.push('autofix')
      c.flags = c.flags.filter((f) => f !== 'confusable')
    }
  }
}

/** 空格决策：几何 + 模型 + 词典 三路融合（逻辑回归） */
export function decideSpaces(line: Line, o: PostOpts) {
  const T: Char[] = [], modelSp: (Char | null)[] = []
  for (const c of line.chars) {
    if (cls(c.text) === 'sp') { if (T.length) modelSp[T.length - 1] = modelSp[T.length - 1] ?? c; continue }
    T.push(c); modelSp.length = T.length
  }
  const n = T.length
  if (n < 2) { line.chars = T; return }
  const e = Math.max(line.e, 4)
  const gam = (i: number) => (T[i + 1].box[0] - T[i].box[2]) / e
  const K = T.map((c) => cls(c.text))
  const latinLike = (k: Cls) => k === 'la' || k === 'di' || k === 'lp'

  // 行内拉丁间距聚类
  const lg: number[] = []
  for (let i = 0; i < n - 1; i++) if (K[i] === 'la' && K[i + 1] === 'la') lg.push(gam(i))
  let thr = 0.25
  const cl = lg.length >= 8 ? otsu1d(lg) : null
  if (cl && cl.sep > 2.2 && cl.thr > 0.12 && cl.thr < 0.5) thr = cl.thr

  // 字距排版检测（目 录）
  const cc: number[] = []
  let allCjk = true
  for (let i = 0; i < n - 1; i++) { if (K[i] === 'cjk' && K[i + 1] === 'cjk') cc.push(gam(i)); else allCjk = false }
  const mean = cc.reduce((a, b) => a + b, 0) / Math.max(1, cc.length)
  const sd = Math.sqrt(cc.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, cc.length))
  const spaced = allCjk && cc.length >= 1 && n <= 12 && mean > 0.45 && sd < 0.15

  const text = (i: number) => T[i].text
  const decision: { sp: boolean; p: number; kind: ' ' | '　' }[] = []
  const wordLeft = (i: number) => { let s = ''; for (let k = i; k >= 0 && K[k] === 'la' && !(k < i && decision[k]?.sp); k--) s = text(k) + s; return s }
  const wordRight = (i: number) => { let s = ''; for (let k = i; k < n && K[k] === 'la'; k++) { s += text(k); if (decision[k]?.sp) break } return s }

  for (let i = 0; i < n - 1; i++) {
    const a = K[i], b = K[i + 1], g = gam(i), ta = text(i), tb = text(i + 1)
    let sp = false, p = 0, kind: ' ' | '　' = ' '
    const fm = modelSp[i] ? 1 : -0.5
    if (a === 'cp' || b === 'cp') { sp = false; p = 0.02 }
    else if (a === 'cjk' && b === 'cjk') {
      if (spaced && o.spacedTitle === 'keep') { sp = true; p = 0.8; kind = '　' } else { sp = false; p = 0.01 }
    } else if (CLOSE.has(tb) && !(a === 'di' && tb === '%' && false)) { sp = false; p = 0.03 }
    else if (OPEN.has(ta)) { sp = false; p = 0.03 }
    else if (a === 'di' && b === 'di') { sp = false; p = 0.02 }
    else if ((a === 'di' && /[.,:/\-]/.test(tb) && i + 2 < n && K[i + 2] === 'di') || (/[.,:/\-]/.test(ta) && b === 'di' && i > 0 && K[i - 1] === 'di')) { sp = false; p = 0.02 }
    else if ((a === 'cjk' && latinLike(b)) || (latinLike(a) && b === 'cjk')) {
      if (o.spaceMode === 'normalize') { sp = true; p = 0.9 } else { const fg = (g - 0.15) / 0.08; p = sigmoid(o.w.a * Math.max(-4, Math.min(4, fg)) + o.w.b * fm + o.w.d); sp = p > 0.5 }
    } else {
      const fg = Math.max(-4, Math.min(4, (g - thr) / 0.08))
      let fl = 0
      if (a === 'la' && b === 'la' && Math.abs(g - thr) < 0.12) {
        const L = wordLeft(i), R = wordRight(i + 1)
        if (L.length >= 2 && R.length >= 2) {
          const joined = isEnWord(L + R), lw = isEnWord(L), rw = isEnWord(R)
          if (joined && !(lw && rw)) fl = -1
          else if (lw && rw && !joined) fl = 1
        }
      }
      p = sigmoid(o.w.a * fg + o.w.b * fm + o.w.c * fl + o.w.d)
      sp = p > 0.5
    }
    decision[i] = { sp, p, kind }
  }
  const out: Char[] = []
  for (let i = 0; i < n; i++) {
    const c = T[i]
    out.push(c)
    if (i === n - 1) break
    const d = decision[i], had = !!modelSp[i]
    if (d.sp) {
      const sc: Char = { text: d.kind, box: [c.box[2], c.box[1], Math.max(c.box[2], T[i + 1].box[0]), c.box[3]], conf: d.p, alts: [], src: 'space', flags: [], p: d.p }
      if (!had) sc.fix = { kind: 'space', from: '', to: d.kind === '　' ? '全角空格' : '空格', visP: d.p, gain: 0, reason: `间距 γ=${gam(i).toFixed(2)}em 判定为词间/分隔（P=${d.p.toFixed(2)}）` }
      out.push(sc)
    } else if (had && !c.fix) {
      c.fix = { kind: 'space', from: '␠', to: '', visP: 1 - d.p, gain: 0, restore: modelSp[i]!, reason: `模型输出了空格，但几何间距 γ=${gam(i).toFixed(2)}em 不支持（${K[i]}–${K[i + 1]}，P=${d.p.toFixed(2)}）` }
      c.flags.push('autofix')
    }
  }
  line.chars = out
}

export function markLowConf(line: Line, o: PostOpts) {
  for (const c of line.chars) {
    if (cls(c.text) === 'sp') continue
    if (c.conf < o.low && !c.flags.includes('lowconf')) c.flags.push('lowconf')
  }
}

export function postprocessLine(line: Line, o: PostOpts) {
  if (line.src === 'textlayer') { markProtected(line, o); return }
  if (o.dedupe) dedupeLine(line)
  markProtected(line, o)
  arbitrate(line, o)
  decideSpaces(line, o)
  markLowConf(line, o)
  const t = line.chars.map((c) => c.text).join('')
  const han = (t.match(/[\u3400-\u9fff]/g) ?? []).length, la = (t.match(/[A-Za-z]/g) ?? []).length
  line.script = han && la ? 'mixed' : han ? 'cjk' : 'latin'
}

export const flagWeight: Record<string, number> = { lowconf: 1, confusable: 1.2, dupcheck: 1.6, invalid: 2, disagree: 1, autofix: 0.6 }
export function charRisk(c: Char): number {
  let r = 0
  for (const f of c.flags) r += flagWeight[f] ?? 0
  if (c.flags.includes('locked')) r *= 0.2
  return r + (c.flags.includes('lowconf') ? 1 - c.conf : 0)
}
