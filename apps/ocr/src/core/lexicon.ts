// 词典与受限语言模型：英文词表、汉字二元 LM（由词典派生）、易混字组
import enRaw from '../assets/en_words.txt?raw'
import zhLm from '../assets/zh_lm.json'

let enSet: Set<string> | null = null
const EXTRA = 'a an the of to in is it on at as by or if we he me my no so up us am be do go his her its our you are was for and but not all can had has have this that with from they will would there their what about which when your said each she how out them then than'.split(' ')
export function enWords(): Set<string> {
  if (!enSet) { enSet = new Set(enRaw.split('\n').map((s) => s.trim().toLowerCase()).filter(Boolean)); EXTRA.forEach((w) => enSet!.add(w)) }
  return enSet
}
export const isEnWord = (w: string) => enWords().has(w.toLowerCase())

let uni: Map<string, number> | null = null
let bi: Map<string, number> | null = null
let totalLog = 0
function parseLm() {
  if (uni) return
  uni = new Map(); bi = new Map()
  const L = zhLm as { total: number; uni: string; bi: string }
  totalLog = Math.log(L.total)
  for (const e of L.uni.split(',')) { const cp = [...e]; const c = cp[0]; uni.set(c, parseInt(cp.slice(1).join(''), 10) / 10) }
  for (const e of L.bi.split(',')) { const cp = [...e]; bi.set(cp[0] + cp[1], parseInt(cp.slice(2).join(''), 10) / 10) }
}

/** LM 是否“认识”这个字；不认识（生僻字、专业用字）就没有资格做裁判 */
export function lmKnown(c: string): boolean { parseLm(); return uni!.has(c) }

/** 汉字二元 LM：log P(c | prev) 的近似，仅用于受限仲裁 */
export function lmLogP(prev: string | undefined, c: string): number {
  parseLm()
  const uc = uni!.get(c)
  const base = (uc ?? 0) - totalLog // log P(c)
  if (!prev) return uc === undefined ? -12 : base
  const b = bi!.get(prev + c), up = uni!.get(prev)
  if (b !== undefined && up !== undefined) return Math.min(-0.05, b - up)
  return (uc === undefined ? -12 : base) - 2.3 // 未见搭配：回退并惩罚
}

/** 上下文打分：log P(c|prev) + log P(next|c) */
export function lmContextScore(prev: string | undefined, c: string, next: string | undefined): number {
  let s = lmLogP(prev, c)
  if (next) s += lmLogP(c, next)
  return s
}

export const CONFUSABLE_GROUPS = ['己已巳', '末未', '日曰', '口日目', '土士', '戊戌戍', '人入八', '大太犬', '办力', '0Oo〇', '1lI|', '5S', '干于千', '午牛', '天夫', '问间闻', '师帅', '侯候', '拔拨', '刺刺', '代伐', '白自', '币巾']
const groupMap = new Map<string, string[]>()
for (const g of CONFUSABLE_GROUPS) for (const ch of g) groupMap.set(ch, [...(groupMap.get(ch) ?? []), g])
export const confGroups = (c: string): string[] => groupMap.get(c) ?? []
export const inSameGroup = (a: string, b: string) => confGroups(a).some((g) => g.includes(b))
