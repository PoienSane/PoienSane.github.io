import type { Page } from './types'
import { allLines } from './types'

export interface ReviewRank {
  index: number
  page: Page
  score: number
  unresolved: number
  lowConfidence: number
  issueCount: number
  riskPoints: number
  firstRisk?: { lineId: string; ci: number }
}

const risky = (flags: string[]) => flags.some((flag) =>
  flag === 'lowconf' || flag === 'confusable' || flag === 'dupcheck' || flag === 'invalid' || flag === 'disagree' || flag === 'autofix',
)

/** Transparent triage score, not a probability that OCR is wrong. */
export function rankPageForReview(page: Page, index: number): ReviewRank {
  let charCount = 0, lowConfidence = 0, warningCount = 0, riskPoints = 0
  let firstRisk: ReviewRank['firstRisk']
  const lines = allLines(page)
  for (const line of lines) {
    for (let ci = 0; ci < line.chars.length; ci++) {
      const c = line.chars[ci]
      charCount++
      if (c.flags.includes('lowconf')) lowConfidence++
      if (c.text.trim() && !c.flags.includes('user') && risky(c.flags)) {
        warningCount++
        if (c.flags.includes('lowconf')) riskPoints += 1
        if (c.flags.includes('confusable')) riskPoints += 2
        if (c.flags.includes('disagree')) riskPoints += 3
        if (c.flags.includes('dupcheck')) riskPoints += 5
        if (c.flags.includes('invalid')) riskPoints += 5
        if (c.flags.includes('autofix')) riskPoints += 0.75
        if (!firstRisk) firstRisk = { lineId: line.id, ci }
      }
    }
  }
  const issueCount = page.issues.reduce((n, issue) => n + Number(!issue.ok), 0)
  const unresolved = warningCount + issueCount
  const riskDensity = riskPoints / Math.max(1, charCount)
  const lowRate = lowConfidence / Math.max(1, charCount)
  const issueRate = issueCount / Math.max(1, lines.length)
  const score = page.status === 'error' ? 100 : page.status !== 'done' ? 0 : Math.round(100 * Math.min(1,
    0.45 * Math.min(1, riskDensity / 1.5)
      + 0.10 * Math.min(1, lowRate / 0.25)
      + 0.45 * Math.min(1, issueRate / 0.5),
  ))
  return { index, page, score, unresolved, lowConfidence, issueCount, riskPoints, firstRisk }
}

export function rankPagesForReview(pages: Page[]): ReviewRank[] {
  return pages.map((page, index) => rankPageForReview(page, index))
    .sort((a, b) => Number(b.page.status === 'error') - Number(a.page.status === 'error') || b.score - a.score || b.unresolved - a.unresolved || a.index - b.index)
}
