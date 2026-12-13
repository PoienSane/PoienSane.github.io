// English lexicon and Chinese n-gram model are fetched only when recognition is used.
import enUrl from '../assets/en_words.txt?url'
import lmUrl from '../assets/zh_lm.json?url'

let enSet: Set<string> | null = null
const EXTRA = 'a an the of to in is it on at as by or if we he me my no so up us am be do go his her its our you are was for and but not all can had has have this that with from they will would there their what about which when your said each she how out them then than'.split(' ')
export function enWords(): Set<string> {
  if (!enSet) enSet = new Set(EXTRA)
  return enSet
}
export const isEnWord = (w: string) => enWords().has(w.toLowerCase())

let uni: Map<string, number> | null = null
let bi: Map<string, number> | null = null
let totalLog = 0
let loading: Promise<void> | null = null
function parseLm(L: { total: number; uni: string; bi: string }) {
  if (uni) return
  uni = new Map(); bi = new Map()
  totalLog = Math.log(L.total)
  for (const e of L.uni.split(',')) { const cp = [...e]; const c = cp[0]; if (c) uni.set(c, parseInt(cp.slice(1).join(''), 10) / 10) }
  for (const e of L.bi.split(',')) { const cp = [...e]; if (cp.length >= 3) bi.set(cp[0] + cp[1], parseInt(cp.slice(2).join(''), 10) / 10) }
}

export function loadLexicon(): Promise<void> {
  if (!loading) loading = Promise.all([fetch(enUrl), fetch(lmUrl)]).then(async ([en, lm]) => {
    if (!en.ok || !lm.ok) throw new Error('语言词典加载失败')
    const [words, model] = await Promise.all([en.text(), lm.json() as Promise<{ total: number; uni: string; bi: string }>])
    enSet = new Set(words.split(/\r?\n/).map((s) => s.trim().toLowerCase()).filter(Boolean))
    EXTRA.forEach((word) => enSet!.add(word))
    parseLm(model)
  }).catch((error) => { loading = null; throw error })
  return loading
}

/** Whether the LM knows a character; unknown glyphs cannot be adjudicated. */
export function lmKnown(c: string): boolean { return !!uni?.has(c) }

/** Approximate log P(c | prev), used only for constrained arbitration. */
export function lmLogP(prev: string | undefined, c: string): number {
  const uc = uni?.get(c)
  const base = (uc ?? 0) - totalLog
  if (!prev) return uc === undefined ? -12 : base
  const b = bi?.get(prev + c), up = uni?.get(prev)
  if (b !== undefined && up !== undefined) return Math.min(-0.05, b - up)
  return (uc === undefined ? -12 : base) - 2.3
}

export function lmContextScore(prev: string | undefined, c: string, next: string | undefined): number {
  let score = lmLogP(prev, c)
  if (next) score += lmLogP(c, next)
  return score
}

export const CONFUSABLE_GROUPS = ['己已巳', '末未', '日曰', '口日目', '土士', '戊戌戍', '人入八', '大太犬', '办力', '0Oo〇', '1lI|', '5S', '干于千', '午牛', '天夫', '问间闻', '师帅', '侯候', '拔拨', '刺刺', '代伐', '白自', '币巾']
const groupMap = new Map<string, string[]>()
for (const g of CONFUSABLE_GROUPS) for (const ch of g) groupMap.set(ch, [...(groupMap.get(ch) ?? []), g])
export const confGroups = (c: string): string[] => groupMap.get(c) ?? []
export const inSameGroup = (a: string, b: string) => confGroups(a).some((g) => g.includes(b))
