export interface ByteProgress { l: number; total: number }

/** Keep a single transfer's displayed byte/percentage progress from moving backwards. */
export function monotonicProgress(previous: ByteProgress | undefined, loaded: number, total: number): ByteProgress {
  const stableTotal = Math.max(1, previous?.total ?? 0, total)
  const stableLoaded = Math.max(previous?.l ?? 0, Math.min(Math.max(0, loaded), stableTotal))
  return { l: stableLoaded, total: stableTotal }
}
