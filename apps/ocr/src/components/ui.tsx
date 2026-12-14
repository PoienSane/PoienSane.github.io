import { ReactNode, useEffect } from 'react'

const P: Record<string, string> = {
  file: 'M6 3h8l4 4v14H6zM14 3v4h4', plus: 'M12 5v14M5 12h14', play: 'M7 5l12 7-12 7z', stop: 'M6 6h12v12H6z',
  download: 'M12 4v11M7 11l5 5 5-5M5 20h14', gear: 'M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 13a7.5 7.5 0 000-2l2-1.5-2-3.4-2.3 1a7.4 7.4 0 00-1.7-1L15 3.5h-4l-.4 2.6a7.4 7.4 0 00-1.7 1l-2.3-1-2 3.4 2 1.5a7.5 7.5 0 000 2l-2 1.5 2 3.4 2.3-1a7.4 7.4 0 001.7 1l.4 2.6h4l.4-2.6a7.4 7.4 0 001.7-1l2.3 1 2-3.4z',
  search: 'M11 4a7 7 0 100 14 7 7 0 000-14zM21 21l-5-5', rotate: 'M20 11a8 8 0 10-2 6M20 4v7h-7', trash: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13',
  up: 'M12 19V5M6 11l6-6 6 6', down: 'M12 5v14M6 13l6 6 6-6', shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z', check: 'M5 12l5 5 9-10',
  warn: 'M12 4l9 16H3zM12 10v4M12 17v.5', moon: 'M20 14A8 8 0 0110 4a8 8 0 1010 10z', layers: 'M12 3l9 5-9 5-9-5zM3 13l9 5 9-5', cmd: 'M9 9V6a3 3 0 10-3 3h12a3 3 0 10-3-3v12a3 3 0 103-3H6a3 3 0 103 3z',
  chart: 'M4 20V10M10 20V4M16 20v-8M22 20H2', spark: 'M12 3v4M12 17v4M3 12h4M17 12h4M6 6l3 3M15 15l3 3M18 6l-3 3M9 15l-3 3', lock: 'M6 11h12v9H6zM8 11V8a4 4 0 018 0v3',
  folder: 'M3 6h7l2 2h9v11H3zM3 8h18', zoomIn: 'M11 4a7 7 0 100 14 7 7 0 000-14zM16 16l5 5M11 7v6M8 10h6', zoomOut: 'M11 4a7 7 0 100 14 7 7 0 000-14zM16 16l5 5M8 10h6',
  pages: 'M7 3h12v15H7zM4 6v15h12M10 7h6M10 11h6M10 15h4', rotateLeft: 'M4 11a8 8 0 101-4M4 4v7h7',
  crop: 'M6 3v15h15M3 6h15v15', eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 100 6 3 3 0 000-6z', edit: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4', highlighter: 'M3 17l4 4h4l9-9-8-8-9 9v4zM12 7l5 5M3 21h18', eraser: 'M3 14l9-10 9 9-8 8H8zM11 20l8-8', redo: 'M15 14l5-5-5-5M20 9H10a6 6 0 000 12h3',
  x: 'M6 6l12 12M18 6L6 18', bookmark: 'M6 4h12v17l-6-4-6 4z', box: 'M4 7l8-4 8 4v10l-8 4-8-4zM4 7l8 4 8-4M12 11v10', undo: 'M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3', save: 'M5 3h12l4 4v14H3V3zM7 3v6h10V3M7 21v-8h10v8', sun: 'M12 8a4 4 0 100 8 4 4 0 000-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5',
}
export const Icon = ({ n, s = 16 }: { n: string; s?: number }) => (
  <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={P[n] ?? P.file} /></svg>
)

export const Switch = ({ on, set, label }: { on: boolean; set: (v: boolean) => void; label: string }) => (
  <button type="button" role="switch" aria-checked={on} aria-label={label} className="sw" onClick={() => set(!on)} />
)
export function Seg<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: [T, string][] }) {
  return <div className="seg" role="group">{items.map(([v, l]) => <button key={v} aria-pressed={value === v} onClick={() => onChange(v)}>{l}</button>)}</div>
}
export const Row = ({ label, hint, children }: { label: ReactNode; hint?: string; children: ReactNode }) => (
  <div className="row"><div className="min-w-0"><div>{label}</div>{hint && <div className="text-[11px] text-muted leading-tight">{hint}</div>}</div><div className="flex items-center gap-2 flex-none">{children}</div></div>
)
export const Group = ({ title, children, right }: { title?: string; children: ReactNode; right?: ReactNode }) => (
  <section className="mb-3">
    {title && <div className="flex items-center justify-between px-1 pb-1 text-[11px] font-semibold uppercase tracking-wide text-muted"><span>{title}</span>{right}</div>}
    <div className="group">{children}</div>
  </section>
)
const TAGC = { muted: 'text-muted', success: 'text-success', attention: 'text-attention', danger: 'text-danger', accent: 'text-accent' }
export const Tag = ({ c = 'muted', children }: { c?: keyof typeof TAGC; children: ReactNode }) => (
  <span className={`inline-flex items-center rounded-full border border-line px-1.5 text-[11px] leading-4 ${TAGC[c]}`}>{children}</span>
)

export function Sheet({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k) }, [onClose])
  return (
    <div className="fixed inset-0 z-40 flex justify-center items-start pt-10 fade-in" style={{ background: 'rgba(1,4,9,.35)' }} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div role="dialog" aria-label={title} className={`sheet-in glass border border-line rounded-xl flex flex-col ${wide ? 'w-[860px]' : 'w-[620px]'} max-w-[94vw] max-h-[84vh]`} style={{ boxShadow: '0 12px 40px var(--c-shadow)' }}>
        <div className="flex items-center justify-between px-4 h-11 border-b border-line flex-none">
          <div className="font-semibold">{title}</div>
          <button className="btn btn-ghost btn-sm" onClick={onClose} aria-label="关闭"><Icon n="x" /></button>
        </div>
        <div className="overflow-auto p-4 bg-canvas rounded-b-xl">{children}</div>
      </div>
    </div>
  )
}
export const fmtBytes = (n: number) => (n > 1e6 ? (n / 1e6).toFixed(1) + ' MB' : (n / 1e3).toFixed(0) + ' KB')
export const pct = (x: number, d = 2) => (x * 100).toFixed(d) + '%'
