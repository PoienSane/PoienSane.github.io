export interface VirtualWindow { start: number; end: number; top: number; bottom: number }

/** Compute a bounded DOM window for fixed-height rows plus overscan. */
export function virtualWindow(total: number, scrollTop: number, viewportHeight: number, rowHeight = 80, overscan = 5): VirtualWindow {
  const count = Math.max(0, Math.floor(Number.isFinite(total) ? total : 0))
  const pitch = Math.max(1, Number.isFinite(rowHeight) ? rowHeight : 1)
  const extra = Math.max(0, Math.floor(Number.isFinite(overscan) ? overscan : 0))
  const offset = Math.max(0, Number.isFinite(scrollTop) ? scrollTop : 0)
  const height = Math.max(0, Number.isFinite(viewportHeight) ? viewportHeight : 0)
  const start = Math.min(count, Math.max(0, Math.floor(offset / pitch) - extra))
  const end = Math.min(count, Math.max(start, Math.ceil((offset + height) / pitch) + extra))
  return { start, end, top: start * pitch, bottom: (count - end) * pitch }
}
