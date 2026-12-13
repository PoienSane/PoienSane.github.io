// ROVER：多假设对齐投票（字符级）。严禁字符串拼接，只做对齐后按校准置信度加权投票。
import type { RecChar } from './engine'

export interface Hyp { chars: RecChar[]; w: number; engine: string; view: string }
export interface VotedChar extends RecChar { agree: number; n: number; disagree: boolean; srcEngine: string; voted: boolean }

function align(ref: RecChar[], hyp: RecChar[]): { ri: number; hi: number }[] {
  const n = ref.length, m = hyp.length
  const D = Array.from({ length: n + 1 }, () => new Float32Array(m + 1))
  for (let i = 0; i <= n; i++) D[i][0] = i
  for (let j = 0; j <= m; j++) D[0][j] = j
  const sub = (a: RecChar, b: RecChar) => {
    let c = a.text === b.text ? 0 : 1
    if (c === 1 && b.alts.some((x) => x.text === a.text)) c = 0.6
    if (Math.abs(a.fc - b.fc) > 0.06) c += 0.5
    return c
  }
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++)
    D[i][j] = Math.min(D[i - 1][j - 1] + sub(ref[i - 1], hyp[j - 1]), D[i - 1][j] + 1, D[i][j - 1] + 1)
  const out: { ri: number; hi: number }[] = []
  let i = n, j = m
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && Math.abs(D[i][j] - (D[i - 1][j - 1] + sub(ref[i - 1], hyp[j - 1]))) < 1e-6) { out.push({ ri: i - 1, hi: j - 1 }); i--; j-- }
    else if (i > 0 && Math.abs(D[i][j] - (D[i - 1][j] + 1)) < 1e-6) { out.push({ ri: i - 1, hi: -1 }); i-- }
    else { out.push({ ri: -1, hi: j - 1 }); j-- }
  }
  return out.reverse()
}

export function rover(hyps: Hyp[]): VotedChar[] {
  const score = (h: Hyp) => h.w * (h.chars.length ? h.chars.reduce((a, c) => a + c.p, 0) / h.chars.length : 0)
  const ref = [...hyps].sort((a, b) => score(b) - score(a))[0]
  const W = hyps.reduce((a, h) => a + h.w, 0)
  const n = ref.chars.length
  const slots: { votes: Map<string, number>; del: number; who: Map<string, { eng: string; p: number }>; n: number }[] = ref.chars.map(() => ({ votes: new Map(), del: 0, who: new Map(), n: 0 }))
  const ins: Map<number, Map<string, { w: number; c: RecChar; eng: string }>> = new Map()
  const addVote = (s: (typeof slots)[0], h: Hyp, c: RecChar) => {
    s.n++
    const add = (t: string, p: number) => {
      s.votes.set(t, (s.votes.get(t) || 0) + h.w * p)
      const cur = s.who.get(t)
      if (!cur || p > cur.p) s.who.set(t, { eng: h.engine, p })
    }
    add(c.text, c.p)
    for (const a of c.alts) if (a.text !== c.text) add(a.text, a.p * 0.8)
  }
  for (const h of hyps) {
    if (h === ref) { h.chars.forEach((c, i) => addVote(slots[i], h, c)); continue }
    let lastRi = -1
    for (const { ri, hi } of align(ref.chars, h.chars)) {
      if (ri >= 0 && hi >= 0) { addVote(slots[ri], h, h.chars[hi]); lastRi = ri }
      else if (ri >= 0) { slots[ri].del += h.w * 0.9; slots[ri].n++; lastRi = ri }
      else if (hi >= 0) {
        const m = ins.get(lastRi) ?? new Map()
        const c = h.chars[hi], cur = m.get(c.text)
        m.set(c.text, { w: (cur?.w ?? 0) + h.w * c.p, c, eng: h.engine }); ins.set(lastRi, m)
      }
    }
  }
  const out: VotedChar[] = []
  const emitIns = (gap: number) => {
    const m = ins.get(gap)
    if (!m) return
    for (const [t, v] of m) if (v.w > 0.5 * W) out.push({ ...v.c, text: t, p: Math.min(0.99, v.w / W), agree: 1, n: 1, disagree: false, srcEngine: v.eng, voted: true })
  }
  emitIns(-1)
  for (let i = 0; i < n; i++) {
    const s = slots[i], rc = ref.chars[i]
    const cands = [...s.votes.entries()].sort((a, b) => b[1] - a[1])
    if (!cands.length) { emitIns(i); continue }
    if (s.del > cands[0][1] && s.del > 0.5 * W) { emitIns(i); continue }
    const total = cands.reduce((a, b) => a + b[1], 0) + s.del
    const [win, ws] = cands[0]
    const rawTop = ref.chars[i].text
    const agree = hyps.length > 1 ? [...s.who.keys()].length : 1
    out.push({
      text: win, p: Math.min(0.999, ws / Math.max(1e-9, total)) * (s.n > 1 ? 1 : 1),
      pRaw: rc.pRaw, fc: rc.fc, t0: rc.t0, t1: rc.t1,
      alts: cands.slice(0, 5).map(([t, v]) => ({ text: t, p: v / total })),
      agree, n: s.n, disagree: s.n > 1 && (win !== rawTop || cands.length > 1 && cands[1][1] > 0.5 * ws),
      srcEngine: s.who.get(win)?.eng ?? ref.engine, voted: s.n > 1,
    })
    emitIns(i)
  }
  return out
}
