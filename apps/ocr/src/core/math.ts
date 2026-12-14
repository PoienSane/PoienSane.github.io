import type { Line } from './types'
import { lineText } from './types'

const SYMBOLS: Record<string, string> = {
  '×': '\\times ', '÷': '\\div ', '·': '\\cdot ', '−': '-', '–': '-', '≤': '\\le ', '≥': '\\ge ',
  '≠': '\\ne ', '≈': '\\approx ', '≡': '\\equiv ', '±': '\\pm ', '∓': '\\mp ', '∞': '\\infty ',
  '∑': '\\sum ', '∏': '\\prod ', '∫': '\\int ', '∬': '\\iint ', '∮': '\\oint ', '∂': '\\partial ',
  '∝': '\\propto ', '∠': '\\angle ', '°': '^\\circ ', '→': '\\rightarrow ', '←': '\\leftarrow ',
  '↔': '\\leftrightarrow ', '⇒': '\\Rightarrow ', '⇔': '\\Leftrightarrow ', '∈': '\\in ', '∉': '\\notin ',
  '∪': '\\cup ', '∩': '\\cap ', '⊂': '\\subset ', '⊆': '\\subseteq ', '⊥': '\\perp ', '∥': '\\parallel ',
  '∇': '\\nabla ', '√': '\\sqrt{}', 'π': '\\pi ', 'α': '\\alpha ', 'β': '\\beta ', 'γ': '\\gamma ',
  'δ': '\\delta ', 'ε': '\\varepsilon ', 'θ': '\\theta ', 'λ': '\\lambda ', 'μ': '\\mu ', 'ρ': '\\rho ',
  'σ': '\\sigma ', 'φ': '\\varphi ', 'ω': '\\omega ', 'Δ': '\\Delta ', 'Ω': '\\Omega ',
  '¼': '\\frac{1}{4}', '½': '\\frac{1}{2}', '¾': '\\frac{3}{4}',
}
const SUP: Record<string, string> = Object.fromEntries(Array.from('⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾', (c, i) => [c, '0123456789+-=()'[i]]))
const SUB: Record<string, string> = Object.fromEntries(Array.from('₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎', (c, i) => [c, '0123456789+-=()'[i]]))
const FUNCTION = /\b(sin|cos|tan|cot|log|ln|lim|max|min|exp)\b/g
const FRACTION_ATOM = String.raw`(?:\([^()]+\)|[A-Za-z0-9π]+(?:_\{[^{}]+\}|\^[^\s]+)?)`
const UNIT_DIVISION = /\b(?:kg|mg|g|km|cm|mm|m|h|min|s|N|J|W|Pa|V|A|mol)\s*\/\s*(?:kg|mg|g|km|cm|mm|m|h|min|s|N|J|W|Pa|V|A|mol)\b/

function readRoot(chars: string[], start: number): { value: string; end: number } {
  if (chars[start] === '(' || chars[start] === '[') {
    const open = chars[start], close = open === '(' ? ')' : ']'
    let depth = 1, end = start + 1
    while (end < chars.length && depth) { if (chars[end] === open) depth++; else if (chars[end] === close) depth--; if (depth) end++ }
    return { value: chars.slice(start + 1, depth ? chars.length : end).join(''), end: depth ? chars.length : end + 1 }
  }
  let end = start
  if (/[A-Za-z\p{L}]/u.test(chars[end] ?? '')) while (/[A-Za-z\p{L}]/u.test(chars[end] ?? '')) end++
  else while (/\d/.test(chars[end] ?? '')) end++
  return { value: chars.slice(start, Math.max(start + 1, end)).join(''), end: Math.max(start + 1, end) }
}

/**
 * Best-effort OCR text -> TeX formatter. It is deliberately conservative: OCR output is
 * retained separately and this output is a correction aid, not a visual formula recognizer.
 */
export function toLatex(source: string): string {
  let s = source.trim().replace(/^\${1,2}|\${1,2}$/g, '').trim()
  if (!s) return ''
  // Preserve existing TeX while promoting display fractions and normalizing common TeX OCR typos.
  if (s.includes('\\')) return s.replace(/\\(?:tfrac|frac)\s*\{/g, '\\dfrac{').replace(/\\(?:cdot|times|div|leq|geq)\b/g, (m) => ({ '\\cdot': '\\cdot', '\\times': '\\times', '\\div': '\\div', '\\leq': '\\le', '\\geq': '\\ge' }[m] ?? m)).replace(/\s+/g, ' ')
  let out = ''
  const chars = Array.from(s)
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i]
    if (c === '√') {
      if (chars[i + 1]) { const root = readRoot(chars, i + 1); out += `\\sqrt{${toLatex(root.value)}}`; i = root.end - 1 }
      else out += '\\sqrt{}'
      continue
    }
    if (SUP[c] !== undefined) {
      let group = SUP[c]
      while (SUP[chars[i + 1]] !== undefined) group += SUP[chars[++i]]
      out += `^{${group}}`; continue
    }
    if (SUB[c] !== undefined) {
      let group = SUB[c]
      while (SUB[chars[i + 1]] !== undefined) group += SUB[chars[++i]]
      out += `_{${group}}`; continue
    }
    out += SYMBOLS[c] ?? c
  }
  out = out.replace(FUNCTION, '\\$1')
    .replace(/\s*([=+\-*/<>])\s*/g, '$1')
    .replace(/\\times\s*/g, '\\times ')
    .replace(/\\(le|ge|ne|approx|pm|mp|cdot|div|propto|angle|rightarrow|leftarrow|leftrightarrow|Rightarrow|Leftrightarrow|in|notin|cup|cap|perp|parallel)\s*/g, '\\$1 ')
    .replace(/\s+/g, ' ').trim()
  // Convert readable simple fractions only when the line looks mathematical; leave unit ratios alone.
  const simpleFraction = /^(?:\d+|[A-Za-zπ])\s*\/\s*(?:\d+|[A-Za-zπ])$/.test(s)
  if ((simpleFraction || /[=<>≤≥≠≈+×÷]|\\(?:times|sum|int|sqrt|alpha|beta|pi)\b/.test(s)) && !UNIT_DIVISION.test(out)) {
    const atom = FRACTION_ATOM
    out = out.replace(new RegExp(`(${atom})\\s*\\/\\s*(${atom})`, 'g'), '\\dfrac{$1}{$2}')
  }
  return out
}

export function isMathLine(line: Line): boolean {
  const text = lineText(line).trim()
  if (!text) return false
  if (/\$[^$]+\$/.test(text) || /\\(?:mathrm|d?frac|times|sqrt|sum|int|left|right|alpha|beta|theta)\b/.test(text)) return true
  const symbols = (text.match(/[=+×÷≤≥≠≈±∑∫√^_⁰¹²³⁴⁵⁶⁷⁸⁹₀₁₂₃₄⁵⁶⁷⁸⁹πρΩ∈→⇒]/g) ?? []).length
  const slashFraction = /(?<![A-Za-z0-9])(?:\d+|[A-Za-zπ])\s*\/\s*(?:\d+|[A-Za-zπ])(?![A-Za-z0-9])/.test(text)
  const latin = (text.match(/[A-Za-z0-9]/g) ?? []).length
  return (symbols > 0 || slashFraction) && latin >= 1 && !/[\u3400-\u9fff]{4}/.test(text)
}

export function lineToLatex(line: Line): string | null {
  const text = lineText(line).trim()
  if (!isMathLine(line) && !(line.italic && /^[A-Za-z]$/.test(text))) return null
  const latex = toLatex(text)
  return latex ? `$${latex}$` : null
}

export function pageFormulaLines(lines: Line[]): { line: Line; latex: string }[] {
  return lines.flatMap((line) => {
    const latex = lineToLatex(line)
    return latex ? [{ line, latex }] : []
  })
}
