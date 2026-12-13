import type { Page } from './types'
import { allLines } from './types'

export interface ReviewRank {
  index: number
  page: Page
  score: number
  unresolved: number
  lowConfidence: number
  issueCount: number
  firstRisk?: { lineId: string; ci: number }
}

/**
 * Review priority is a transparent triage score, not a probability that OCR is wrong.
 * It combines character warning density, low-confidence density, validation issues,
 * and explicit failed-page status. Stable input order breaks ties.
 */
export function rankPageForReview(page: Page, index: number): ReviewRank {
  const lines = allLines(page)
  const chars = lines.flatMap((line) => line.chars)
  const lowConfidence = chars.filter((c) => c.flags.includes('lowconf')).length
  const warningChars = chars.filter((c) => c.text.trim() && !c.flags.includes('user') && c.flags.some((f) =>
    f === 'lowconf' || f === 'confusable' || f === 'dupcheck' || f === 'invalid' || f === 'disagree' || f === 'autofix',
  ))
  const issueCount = page.issues.filter((issue) => !issue.ok).length
  const unresolved = warningChars.length + issueCount
  const riskDensity = warningChars.length / Math.max(1, chars.length)
  const lowRate = lowConfidence / Math.max(1, chars.length)
  const issueRate = issueCount / Math.max(1, lines.length)
  const score = page.status === 'error' ? 100 : page.status !== 'done' ? 0 : Math.round(100 * Math.min(1,
    0.45 * Math.min(1, riskDensity / 0.35)
      + 0.30 * Math.min(1, lowRate / 0.25)
      + 0.25 * Math.min(1, issueRate / 0.5),
  ))
  const first = warningChars.length ? lines.flatMap((line) => line.chars.map((c, ci) => ({ lineId: line.id, ci, c })))
    .find((x) => x.c.text.trim() && !x.c.flags.includes('user') && x.c.flags.some((f) => f === 'lowconf' || f === 'confusable' || f === 'dupcheck' || f === 'invalid' || f === 'disagree' || f === 'autofix')) : undefined
  return { index, page, score, unresolved, lowConfidence, issueCount, firstRisk: first ? { lineId: first.lineId, ci: first.ci } : undefined }
}

export function rankPagesForReview(pages: Page[]): ReviewRank[] {
  return pages.map((page, index) => rankPageForReview(page, index))
    .sort((a, b) => Number(b.page.status === 'error') - Number(a.page.status === 'error') || b.score - a.score || b.unresolved - a.unresolved || a.index - b.index)
}
