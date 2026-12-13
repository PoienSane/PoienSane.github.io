// F16 关键字段校验：失败只提示，不自动改字；列出能通过校验的 Top-K 候选
import type { FieldIssue, Line, Page } from './types'
import { allLines, lineText } from './types'

export function idCardOk(s: string): boolean {
  if (!/^\d{17}[\dXx]$/.test(s)) return false
  const w = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2]
  const m = '10X98765432'
  let sum = 0
  for (let i = 0; i < 17; i++) sum += +s[i] * w[i]
  if (m[sum % 11] !== s[17].toUpperCase()) return false
  return dateOk(+s.slice(6, 10), +s.slice(10, 12), +s.slice(12, 14))
}
export function dateOk(y: number, m: number, d: number): boolean {
  if (y < 1900 || y > 2100 || m < 1 || m > 12 || d < 1) return false
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0
  const dm = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
  return d <= dm[m - 1]
}
export function luhnOk(s: string): boolean {
  if (!/^\d{13,19}$/.test(s)) return false
  let sum = 0, alt = false
  for (let i = s.length - 1; i >= 0; i--) {
    let n = +s[i]
    if (alt) { n *= 2; if (n > 9) n -= 9 }
    sum += n; alt = !alt
  }
  return sum % 10 === 0
}
export function creditCodeOk(s: string): boolean {
  const chars = '0123456789ABCDEFGHJKLMNPQRTUWXY'
  if (!/^[0-9A-HJ-NPQRTUWXY]{18}$/.test(s)) return false
  const w = [1, 3, 9, 27, 19, 26, 16, 17, 20, 29, 25, 13, 8, 24, 10, 30, 28]
  let sum = 0
  for (let i = 0; i < 17; i++) sum += chars.indexOf(s[i]) * w[i]
  return chars[(31 - (sum % 31)) % 31] === s[17]
}

const CN_DIGIT: Record<string, number> = { 零: 0, 〇: 0, 壹: 1, 贰: 2, 叁: 3, 肆: 4, 伍: 5, 陆: 6, 柒: 7, 捌: 8, 玖: 9, 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 }
const CN_UNIT: Record<string, number> = { 拾: 10, 十: 10, 佰: 100, 百: 100, 仟: 1000, 千: 1000 }
/** 解析大写金额，返回以“分”为单位的整数 */
export function parseCnAmount(s: string): number | null {
  const m = s.match(/^([^元圆]*)[元圆]?(.*)$/)
  if (!m) return null
  const intPart = m[1], rest = m[2]
  let total = 0, section = 0, num = 0
  for (const ch of intPart) {
    if (ch in CN_DIGIT) num = CN_DIGIT[ch]
    else if (ch in CN_UNIT) { section += (num || (CN_UNIT[ch] === 10 ? 1 : 0)) * CN_UNIT[ch]; num = 0 }
    else if (ch === '万') { total += (section + num) * 1e4; section = 0; num = 0 }
    else if (ch === '亿') { total += (section + num) * 1e8; section = 0; num = 0 }
    else if (ch === '整' || ch === '正') { /* ignore */ }
    else return null
  }
  total += section + num
  let cents = total * 100
  const jiao = rest.match(/([零壹贰叁肆伍陆柒捌玖])角/), fen = rest.match(/([零壹贰叁肆伍陆柒捌玖])分/)
  if (jiao) cents += CN_DIGIT[jiao[1]] * 10
  if (fen) cents += CN_DIGIT[fen[1]]
  return cents
}

interface Rule { kind: string; re: RegExp; check: (m: RegExpMatchArray) => boolean; msg: string; redact?: boolean }
export const RULES: Rule[] = [
  { kind: '身份证', re: /(?<![0-9A-Za-z])\d{17}[\dXx](?![0-9A-Za-z])/g, check: (m) => idCardOk(m[0]), msg: '18 位身份证校验位或出生日期不通过', redact: true },
  { kind: '统一社会信用代码', re: /(?<![0-9A-Za-z])[0-9A-HJ-NPQRTUWXY]{18}(?![0-9A-Za-z])/g, check: (m) => /[A-Z]/.test(m[0]) && creditCodeOk(m[0]), msg: '统一社会信用代码校验位不通过' },
  { kind: '银行卡', re: /(?<!\d)\d{16,19}(?!\d)/g, check: (m) => luhnOk(m[0]), msg: 'Luhn 校验不通过', redact: true },
  { kind: '手机号', re: /(?<!\d)1[3-9]\d{9}(?!\d)/g, check: () => true, msg: '', redact: true },
  { kind: '邮箱', re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, check: () => true, msg: '', redact: true },
  { kind: '日期', re: /(\d{4})[-/年.](\d{1,2})[-/月.](\d{1,2})/g, check: (m) => dateOk(+m[1], +m[2], +m[3]), msg: '日期不合法（月日范围或闰年）' },
]

/** 对跨度 [s,e) 尝试单字替换（来自 Top-K 候选），返回能通过校验的候选串 */
function suggest(line: Line, s: number, e: number, kind: string): string[] {
  const rule = RULES.find((r) => r.kind === kind)
  if (!rule) return []
  const txt = line.chars.map((c) => c.text)
  const out: string[] = []
  for (let i = s; i < e; i++) {
    for (const a of line.chars[i].alts) {
      if (a.text === txt[i] || a.p < 0.003 || a.text.length !== 1) continue
      const t = [...txt]; t[i] = a.text
      const str = t.slice(s, e).join('')
      const re = new RegExp(rule.re.source)
      const m = str.match(re)
      if (m && m[0] === str && rule.check(m)) out.push(`${txt.slice(s, e).join('')} → ${str}（第 ${i - s + 1} 位 ${txt[i]}→${a.text}，p=${a.p.toFixed(3)}）`)
    }
  }
  return out.slice(0, 5)
}

export function scanLine(line: Line): { issues: FieldIssue[]; spans: { s: number; e: number; kind: string; redact: boolean }[] } {
  const text = lineText(line)
  const issues: FieldIssue[] = [], spans: { s: number; e: number; kind: string; redact: boolean }[] = []
  for (const r of RULES) {
    r.re.lastIndex = 0
    let m: RegExpExecArray | null
    while ((m = r.re.exec(text))) {
      // 字符串索引 → 字符索引（所有字符均为 BMP，等同）
      const s = m.index, e = m.index + m[0].length
      spans.push({ s, e, kind: r.kind, redact: !!r.redact })
      const ok = r.check(m)
      if (!ok || r.msg === '') issues.push({ kind: r.kind, text: m[0], ok, msg: ok ? '格式有效' : r.msg, lineId: line.id, start: s, suggestions: ok ? [] : suggest(line, s, e, r.kind) })
    }
  }
  return { issues, spans }
}

export function scanPage(page: Page): FieldIssue[] {
  const issues: FieldIssue[] = []
  const lines = allLines(page)
  const spans: Record<string, number[]> = {}
  let upper: { text: string; v: number | null; lineId: string }[] = [], lower: { text: string; v: number; lineId: string }[] = []
  for (const l of lines) {
    const r = scanLine(l)
    for (const iss of r.issues) {
      issues.push(iss)
      if (!iss.ok) for (let i = iss.start!; i < iss.start! + iss.text.length; i++) { const c = l.chars[i]; if (c && !c.flags.includes('invalid')) c.flags.push('invalid') }
    }
    const t = lineText(l)
    for (const m of t.matchAll(/[零壹贰叁肆伍陆柒捌玖拾佰仟万亿元圆角分整正]{3,}/g)) if (/[元圆]/.test(m[0]) || /整|正/.test(m[0])) upper.push({ text: m[0], v: parseCnAmount(m[0]), lineId: l.id })
    for (const m of t.matchAll(/[¥￥]\s?(\d{1,3}(?:,\d{3})+|\d+)(\.\d{1,2})?/g)) lower.push({ text: m[0], v: Math.round(parseFloat(m[1].replace(/,/g, '') + (m[2] ?? '')) * 100), lineId: l.id })
  }
  void spans
  if (upper.length && lower.length) {
    for (const u of upper) {
      const match = lower.some((l) => u.v !== null && l.v === u.v)
      issues.push({
        kind: '金额大小写', text: u.text, ok: match, lineId: u.lineId,
        msg: match ? '大写金额与小写金额一致' : `大写金额${u.v === null ? '无法解析' : '=' + (u.v / 100).toFixed(2)}，与页面小写金额（${lower.map((l) => (l.v / 100).toFixed(2)).join(' / ')}）不一致`,
      })
    }
  }
  upper = []; lower = []
  return issues
}
