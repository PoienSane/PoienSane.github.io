import type { Line } from './types'
import { lineText } from './types'

const SYMBOLS: Record<string, string> = {
  '×': '\\times ', '÷': '\\div ', '·': '\\cdot ', '−': '-', '–': '-', '≤': '\\le ', '≥': '\\ge ',
  '≠': '\\ne ', '≈': '\\approx ', '±': '\\pm ', '∞': '\\infty ', '∑': '\\sum ', '∫': '\\int ',
  '∂': '\\partial ', '∝': '\\propto ', '∠': '\\angle ', '°': '^\\circ ',
  'π': '\\pi ', 'α': '\\alpha ', 'β': '\\beta ', 'γ': '\\gamma ', 'θ': '\\theta ', 'λ': '\\lambda ',
  'μ': '\\mu ', 'ρ': '\\rho ', 'σ': '\\sigma ', 'Δ': '\\Delta ', 'Ω': '\\Omega ',
}
const SUP: Record<string, string> = Object.fromEntries(Array.from('⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾', (c, i) => [c, '0123456789+-=()'[i]]))
const SUB: Record<string, string> = Object.fromEntries(Array.from('₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎', (c, i) => [c, '0123456789+-=()'[i]]))
const FUNCTION = /^(sin|cos|tan|cot|log|ln|lim|max|min|exp)(?=\b)/

/** Best-effort math transcription formatter. It preserves existing TeX and never alters OCR text. */
export function toLatex(source: string): string {
  let s = source.trim().replace(/^\${1,2}|\${1,2}$/g, '').trim()
  if (!s) return ''
  if (s.includes('\\')) return s.replace(/\s+/g, ' ')
  let out = ''
  const chars = Array.from(s)
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i]
    if (c === '√') {
      if (chars[i + 1] === '(') {
        let depth = 1, end = i + 2
        while (end < chars.length && depth > 0) { if (chars[end] === '(') depth++; else if (chars[end] === ')') depth--; if (depth) end++ }
        const close = depth === 0 ? end : chars.length
        out += `\\sqrt{${toLatex(chars.slice(i + 2, close).join(''))}}`
        i = depth === 0 ? close : chars.length - 1
      } else if (chars[i + 1]) { out += `\\sqrt{${toLatex(chars[++i])}}` }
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
    .replace(/\\(le|ge|ne|approx|pm|cdot|div|propto|angle)\s*/g, '\\$1 ')
    .replace(/\s+/g, ' ')
  return out.trim()
}

export function isMathLine(line: Line): boolean {
  const text = lineText(line).trim()
  if (!text) return false
  if (/\$[^$]+\$/.test(text) || /\\(?:mathrm|frac|times|sqrt|sum|int|left|right|alpha|beta|theta)\b/.test(text)) return true
  const symbols = (text.match(/[=+×÷≤≥≠≈±∑∫√^_⁰¹²³⁴⁵⁶⁷⁸⁹₀₁₂₃₄⁵⁶⁷⁸⁹πρΩ]/g) ?? []).length
  const latin = (text.match(/[A-Za-z0-9]/g) ?? []).length
  return symbols > 0 && latin >= 1 && !/[\u3400-\u9fff]{4}/.test(text)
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
