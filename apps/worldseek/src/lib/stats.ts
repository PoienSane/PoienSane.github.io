/** Lower confidence bound (Wilson) of the hit rate mapped to 0–5 stars, so tiny samples never look mastered. */
export function wilsonLow(hits: number, n: number, z = 1.28) {
  if (!n) return 0;
  const p = hits / n, z2 = z * z;
  return Math.max(0, (p + z2 / (2 * n) - z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / (1 + z2 / n));
}
export const masteryStars = (hits: number, n: number) => Math.min(5, Math.floor(wilsonLow(hits, n) * 6));
