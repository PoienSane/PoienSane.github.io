import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { charRisk } from '../core/post'
import type { Block, Char, Line, Page } from '../core/types'
import { allLines, lineText } from '../core/types'
import { ensurePreview, pageAssets } from '../lib/sources'
import { addAnnotation, addUserWord, autoCropPage, canRedoAnnotation, canUndoAnnotation, chooseAlt, clearAnnotations, confirmChar, editLineText, eraseAnnotation, findLine, persist, redoAnnotation, revertFix, rotatePage, saveSettings, toast, toggleBookmark, undoAnnotation, useStore } from '../lib/store'
import { Icon, Tag } from './ui'

/* ---------------- 工具 ---------------- */
export function usePageUrl(page: Page | undefined, kind: 'img' | 'enh' = 'img') {
  const [url, setUrl] = useState<string | null>(null)
  const rev = useStore((s) => s.rev)
  useEffect(() => {
    let dead = false
    if (!page) { setUrl(null); return }
    const a = pageAssets.get(page.id)
    if (a) { setUrl(kind === 'enh' ? a.enhUrl ?? null : a.url); return }
    if (kind === 'img') ensurePreview(page).then((u) => { if (!dead) setUrl(u) }).catch(() => {})
    return () => { dead = true }
  }, [page?.id, page?.imgVer, rev, kind]) // eslint-disable-line react-hooks/exhaustive-deps
  return url
}
export interface Risk { lineId: string; ci: number; risk: number }
export function riskItems(page: Page): Risk[] {
  const out: Risk[] = []
  for (const l of orderedLines(page)) l.line.chars.forEach((c, ci) => { const r = charRisk(c); if (r > 0.25 && !c.flags.includes('user') && c.text.trim()) out.push({ lineId: l.line.id, ci, risk: r }) })
  return out.sort((a, b) => b.risk - a.risk)
}
export function orderedLines(page: Page): { line: Line; block: Block; label?: string }[] {
  const out: { line: Line; block: Block; label?: string }[] = []
  for (const b of [...page.blocks].sort((a, b) => a.order - b.order)) {
    for (const l of b.lines) out.push({ line: l, block: b })
    if (b.table) for (const c of b.table.cells) for (const l of c.lines) out.push({ line: l, block: b, label: `表 R${c.r + 1}C${c.c + 1}` })
  }
  return out
}
const ulClass = (c: Char) => (c.flags.includes('invalid') || c.flags.includes('dupcheck') ? 'u-red' : c.flags.includes('lowconf') || c.flags.includes('confusable') ? 'u-low' : c.fix ? 'u-fix' : '')
const ulColor = (c: Char) => (c.flags.includes('invalid') || c.flags.includes('dupcheck') ? 'var(--c-danger)' : c.flags.includes('lowconf') || c.flags.includes('confusable') ? 'var(--c-attention)' : c.fix ? 'var(--c-accent)' : '')
const heatColor = (c: Char) => c.conf < 0.55 ? '#ef4444' : c.conf < 0.75 ? '#f97316' : c.conf < 0.9 ? '#eab308' : '#22c55e'
function squiggle(x0: number, x1: number, y: number, a: number, step: number) {
  let d = `M${x0} ${y}`
  let up = true
  for (let x = x0 + step; x < x1 + step; x += step) { d += ` L${Math.min(x, x1)} ${y + (up ? -a : a)}`; up = !up }
  return d
}

/* ---------------- 页面画布 ---------------- */
function PageCanvas({ page, url, z, focus, showBoxes, textOnly, heatmap = false, continuous = false, annotationMode = null, annotationColor = '#e11d48', penSize = 4, eraserSize = 28 }: { page: Page; url: string | null; z: number; focus?: { lineId?: string; ci?: number }; showBoxes: boolean; textOnly?: boolean; heatmap?: boolean; continuous?: boolean; annotationMode?: 'pen' | 'highlighter' | 'eraser' | null; annotationColor?: string; penSize?: number; eraserSize?: number }) {
  const box = useRef<HTMLDivElement>(null)
  const [cw, setCw] = useState(600)
  useLayoutEffect(() => {
    const el = box.current; if (!el) return
    const ro = new ResizeObserver(() => setCw(el.clientWidth)); ro.observe(el); setCw(el.clientWidth); return () => ro.disconnect()
  }, [])
  const fit = Math.max(0.05, (cw - 32) / page.width)
  const s = fit * z
  const set = useStore((st) => st.set)
  const lines = useMemo(() => orderedLines(page), [page, page.imgVer, useStore.getState().rev]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!focus?.lineId || !box.current) return
    const f = lines.find((l) => l.line.id === focus.lineId); if (!f) return
    const el = box.current
    const cy = ((f.line.box[1] + f.line.box[3]) / 2) * s + 16
    if (cy < el.scrollTop + 40 || cy > el.scrollTop + el.clientHeight - 40) el.scrollTo({ top: cy - el.clientHeight / 2, behavior: 'smooth' })
  }, [focus?.lineId, s]) // eslint-disable-line react-hooks/exhaustive-deps
  const W = page.width, H = page.height
  const [draftStroke, setDraftStroke] = useState<[number, number][]>([])
  const [eraserPoint, setEraserPoint] = useState<[number, number] | null>(null)
  const draftRef = useRef<[number, number][]>([])
  const pointAt = (event: React.PointerEvent<SVGSVGElement>): [number, number] => {
    const rect = event.currentTarget.getBoundingClientRect()
    return [Math.max(0, Math.min(W, (event.clientX - rect.left) * W / rect.width)), Math.max(0, Math.min(H, (event.clientY - rect.top) * H / rect.height))]
  }
  const finishStroke = (event: React.PointerEvent<SVGSVGElement>) => {
    if (!draftRef.current.length) return
    const points = draftRef.current
    draftRef.current = []; setDraftStroke([])
    if (annotationMode === 'eraser') eraseAnnotation(page.id, points, eraserSize / 2)
    else if (annotationMode) {
      const highlighter = annotationMode === 'highlighter'
      const width = highlighter ? Math.max(12, penSize * 3) : penSize
      addAnnotation(page.id, { points, color: annotationColor, width, ...(highlighter ? { opacity: 0.3 } : {}) })
    }
    try { event.currentTarget.releasePointerCapture(event.pointerId) } catch { /* pointer 已释放 */ }
  }
  const cancelStroke = (event: React.PointerEvent<SVGSVGElement>) => {
    draftRef.current = []; setDraftStroke([])
    try { event.currentTarget.releasePointerCapture(event.pointerId) } catch { /* pointer 已释放 */ }
  }
  return (
    <div ref={box} className={`relative bg-subtle ${continuous ? 'h-auto overflow-visible' : 'h-full overflow-auto'}`}>
      <div className="mx-auto my-4 relative bg-white shadow-sm" style={{ width: W * s, height: H * s, boxShadow: '0 1px 4px var(--c-shadow)' }}>
        {url && !textOnly && <img src={url} alt={`第 ${page.srcIndex + 1} 页`} className="absolute inset-0 w-full h-full select-none" draggable={false} />}
        <svg className="absolute inset-0" width={W * s} height={H * s} viewBox={`0 0 ${W} ${H}`} style={{ fontFamily: '"Noto Sans CJK SC","Source Han Sans SC","Microsoft YaHei UI","PingFang SC",sans-serif' }}>
          {!page.hasImage || textOnly ? lines.map(({ line }) => (
            <text key={line.id} x={line.box[0]} y={line.box[3] - line.e * 0.2} fontSize={line.e * 0.95} fill="#222" textLength={Math.max(1, line.box[2] - line.box[0])} lengthAdjust="spacingAndGlyphs">{lineText(line)}</text>
          )) : null}
          {heatmap && lines.flatMap(({ line }) => line.chars.map((c, i) => <rect key={`heat-${line.id}-${i}`} x={c.box[0]} y={c.box[1]} width={Math.max(1, c.box[2] - c.box[0])} height={Math.max(1, c.box[3] - c.box[1])} fill={heatColor(c)} fillOpacity={0.28} pointerEvents="none" />))}
          {page.blocks.filter((b) => b.table).map((b) => b.table!.cells.map((c, i) => <rect key={b.id + i} x={c.box[0]} y={c.box[1]} width={c.box[2] - c.box[0]} height={c.box[3] - c.box[1]} fill="none" stroke="var(--c-success)" strokeWidth={1.5 / s} strokeDasharray={`${4 / s} ${3 / s}`} opacity={0.7} />))}
          {lines.map(({ line }) => {
            const sel = focus?.lineId === line.id
            const runs: { d: string; col: string }[] = []
            line.chars.forEach((c) => { const col = ulColor(c); if (col) runs.push({ d: squiggle(c.box[0], c.box[2], c.box[3] + line.e * 0.08, line.e * 0.05, Math.max(2, line.e * 0.13)), col }) })
            return (
              <g key={line.id} onClick={() => set({ sel: { lineId: line.id } })} style={{ cursor: 'pointer' }}>
                <rect x={line.box[0] - 2} y={line.box[1] - 2} width={line.box[2] - line.box[0] + 4} height={line.box[3] - line.box[1] + 4} fill={sel ? 'var(--c-sel)' : 'transparent'} stroke={sel ? 'var(--c-accent)' : showBoxes ? 'var(--c-accent)' : 'none'} strokeWidth={(sel ? 2 : 1) / s} opacity={sel ? 1 : 0.55} rx={2} />
                {runs.map((r, i) => <path key={i} d={r.d} fill="none" stroke={r.col} strokeWidth={1.6 / s} />)}
                {sel && focus?.ci !== undefined && line.chars[focus.ci] && <rect x={line.chars[focus.ci].box[0]} y={line.box[1]} width={line.chars[focus.ci].box[2] - line.chars[focus.ci].box[0]} height={line.box[3] - line.box[1]} fill="none" stroke="var(--c-danger)" strokeWidth={2 / s} />}
              </g>
            )
          })}
        </svg>
        {((page.annotations?.length ?? 0) > 0 || annotationMode) && <svg className="absolute inset-0 z-10" width={W * s} height={H * s} viewBox={`0 0 ${W} ${H}`} aria-label="页面批注画布"
          style={{ pointerEvents: annotationMode ? 'all' : 'none', touchAction: annotationMode ? 'none' : 'auto', cursor: annotationMode === 'eraser' ? 'none' : annotationMode ? 'crosshair' : 'default' }}
          onPointerDown={(event) => { if (!annotationMode) return; event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId); const point = pointAt(event); draftRef.current = [point]; setDraftStroke([point]); if (annotationMode === 'eraser') setEraserPoint(point) }}
          onPointerMove={(event) => {
            if (!annotationMode) return
            const point = pointAt(event)
            if (!draftRef.current.length) { if (annotationMode === 'eraser') setEraserPoint(point); return }
            const prev = draftRef.current[draftRef.current.length - 1]
            if (Math.hypot(point[0] - prev[0], point[1] - prev[1]) < 1.5) return
            draftRef.current = [...draftRef.current, point]; setDraftStroke(draftRef.current)
            if (annotationMode === 'eraser') setEraserPoint(point)
          }}
          onPointerLeave={() => { if (!draftRef.current.length) setEraserPoint(null) }}
          onPointerUp={finishStroke} onPointerCancel={cancelStroke}>
          {(page.annotations ?? []).map((stroke, index) => <g key={`annotation-${index}`} pointerEvents="none">
            <polyline points={stroke.points.map(([x, y]) => `${x},${y}`).join(' ')} fill="none" stroke={stroke.color} strokeWidth={stroke.width} strokeOpacity={stroke.opacity ?? 1} strokeLinecap="round" strokeLinejoin="round" vectorEffect="none" />
            {stroke.points.length === 1 && <circle cx={stroke.points[0][0]} cy={stroke.points[0][1]} r={stroke.width / 2} fill={stroke.color} fillOpacity={stroke.opacity ?? 1} />}
          </g>)}
          {draftStroke.length > 0 && annotationMode !== 'eraser' && <g pointerEvents="none">
            <polyline points={draftStroke.map(([x, y]) => `${x},${y}`).join(' ')} fill="none" stroke={annotationColor} strokeWidth={annotationMode === 'highlighter' ? Math.max(12, penSize * 3) : penSize} strokeOpacity={annotationMode === 'highlighter' ? 0.3 : 1} strokeLinecap="round" strokeLinejoin="round" />
            {draftStroke.length === 1 && <circle cx={draftStroke[0][0]} cy={draftStroke[0][1]} r={(annotationMode === 'highlighter' ? Math.max(12, penSize * 3) : penSize) / 2} fill={annotationColor} fillOpacity={annotationMode === 'highlighter' ? 0.3 : 1} />}
          </g>}
          {annotationMode === 'eraser' && eraserPoint && <circle cx={eraserPoint[0]} cy={eraserPoint[1]} r={eraserSize / 2} fill="rgba(255,255,255,.62)" stroke="var(--c-danger)" strokeWidth={Math.max(1, 1.5 / s)} strokeDasharray={`${3 / s} ${2 / s}`} pointerEvents="none" />}
        </svg>}
      </div>
    </div>
  )
}

/* ---------------- 行的文字渲染 ---------------- */
const wsGlyph = (t: string) => (t === ' ' ? '·' : t === '　' ? '□' : t === '\t' ? '→' : null)
function LineText({ line, selCi, onPick, showWs }: { line: Line; selCi?: number; onPick: (ci: number) => void; showWs: boolean }) {
  return (
    <span className="rec-text break-all">
      {line.chars.map((c, i) => {
        const g = wsGlyph(c.text)
        if (g) return <span key={i} className={showWs ? 'ws' : ''} onClick={(e) => { e.stopPropagation(); onPick(i) }} style={{ background: selCi === i ? 'var(--c-sel)' : undefined }}>{showWs ? g : c.text === '\t' ? '\u2003' : c.text}</span>
        return <span key={i} onClick={(e) => { e.stopPropagation(); onPick(i) }} className={`${ulClass(c)} cursor-pointer rounded-[2px]`} style={{ background: selCi === i ? 'var(--c-sel)' : undefined, outline: selCi === i ? '1px solid var(--c-accent)' : undefined }} title={`${(c.conf * 100).toFixed(0)}%`}>{c.text}</span>
      })}
      {showWs && <span className="ws"> ¶</span>}
    </span>
  )
}

/* ---------------- 校对视图 ---------------- */
function Strip({ page, url, line }: { page: Page; url: string | null; line?: Line }) {
  const ref = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(500)
  useLayoutEffect(() => { const el = ref.current; if (!el) return; const ro = new ResizeObserver(() => setW(el.clientWidth)); ro.observe(el); setW(el.clientWidth); return () => ro.disconnect() }, [])
  if (!line || !url) return <div className="h-[72px] flex items-center justify-center text-muted text-[12px] border-t border-line">选择一行以放大查看</div>
  const pad = line.e * 0.4
  const x0 = Math.max(0, line.box[0] - pad), y0 = Math.max(0, line.box[1] - pad), lw = line.box[2] - line.box[0] + 2 * pad, lh = line.box[3] - line.box[1] + 2 * pad
  const k = Math.min(4, w / lw)
  return (
    <div ref={ref} className="border-t border-line bg-white flex-none" style={{ height: Math.min(180, Math.max(48, lh * k)) + 8 }}>
      <div className="m-1" style={{ width: lw * k, height: lh * k, backgroundImage: `url(${url})`, backgroundSize: `${page.width * k}px ${page.height * k}px`, backgroundPosition: `-${x0 * k}px -${y0 * k}px`, backgroundRepeat: 'no-repeat', imageRendering: k > 2 ? 'auto' : 'auto' }} />
    </div>
  )
}

function ProofView({ page }: { page: Page }) {
  const { sel, showWs, rev } = useStore((s) => ({ sel: s.sel, showWs: s.settings.showWs, rev: s.rev }))
  const set = useStore((s) => s.set)
  const url = usePageUrl(page)
  const [editing, setEditing] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const lines = useMemo(() => orderedLines(page), [page, rev]) // eslint-disable-line react-hooks/exhaustive-deps
  const risks = useMemo(() => riskItems(page), [page, rev]) // eslint-disable-line react-hooks/exhaustive-deps
  const selLine = sel.lineId ? findLine(page, sel.lineId)?.line : undefined
  const selChar = selLine && sel.ci !== undefined ? selLine.chars[sel.ci] : undefined
  const ridx = risks.findIndex((r) => r.lineId === sel.lineId && r.ci === sel.ci)
  const go = useCallback((d: number) => {
    if (!risks.length) return
    const n = ridx < 0 ? (d > 0 ? 0 : risks.length - 1) : (ridx + d + risks.length) % risks.length
    set({ sel: { lineId: risks[n].lineId, ci: risks[n].ci } })
  }, [risks, ridx, set])
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || e.metaKey || e.ctrlKey) return
      if (e.key === 'ArrowDown' || e.key === 'j') { e.preventDefault(); go(1) }
      else if (e.key === 'ArrowUp' || e.key === 'k') { e.preventDefault(); go(-1) }
      else if (/^[1-5]$/.test(e.key) && selChar && sel.lineId) { const alts = selChar.alts.filter((a) => a.text !== selChar.text); const a = alts[+e.key - 1]; if (a) chooseAlt(page.id, sel.lineId, sel.ci!, a.text) }
      else if (e.key === 'Tab' && selChar && sel.lineId) { e.preventDefault(); const a = selChar.alts.find((x) => x.text !== selChar.text); if (a) chooseAlt(page.id, sel.lineId, sel.ci!, a.text) }
      else if (e.key === 'Enter' && selChar && sel.lineId) { confirmChar(page.id, sel.lineId, sel.ci!); go(1) }
      else if (e.key === 'w') saveSettings({ showWs: !showWs })
      else if (e.key === 'e' && selLine) { setEditing(selLine.id); setDraft(lineText(selLine)); e.preventDefault() }
    }
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k)
  }, [go, selChar, sel, page.id, showWs, selLine])

  const commit = () => { if (editing) editLineText(page.id, editing, draft); setEditing(null) }
  return (
    <div className="h-full grid" style={{ gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)', gridTemplateRows: 'minmax(0,1fr) auto' }}>
      <div className="flex flex-col min-h-0 border-r border-line">
        <div className="flex-1 min-h-0"><PageCanvas page={page} url={url} z={1} focus={sel} showBoxes={false} /></div>
        <Strip page={page} url={url} line={selLine} />
      </div>
      <div className="flex flex-col min-h-0">
        <div className="flex items-center gap-2 px-3 h-9 border-b border-line flex-none text-[12px]">
          <span className="text-muted">风险队列</span><Tag c={risks.length ? 'attention' : 'success'}>{risks.length}</Tag>
          <button className="btn btn-sm" onClick={() => go(-1)} aria-label="上一个风险"><Icon n="up" s={12} /></button>
          <button className="btn btn-sm" onClick={() => go(1)} aria-label="下一个风险"><Icon n="down" s={12} /></button>
          <label className="ml-auto flex items-center gap-1 cursor-pointer text-muted"><input type="checkbox" checked={showWs} onChange={(e) => saveSettings({ showWs: e.target.checked })} />显示空白符</label>
        </div>
        <div className="flex-1 overflow-auto">
          {lines.length === 0 && <div className="p-6 text-muted text-center">本页暂无识别结果。点击工具栏「识别」开始。</div>}
          {lines.map(({ line, label }, i) => (
            <div key={line.id} onClick={() => set({ sel: { lineId: line.id } })} onDoubleClick={() => { setEditing(line.id); setDraft(lineText(line)) }}
              className="flex gap-2 px-3 py-0.5 border-b border-transparent cursor-text" style={{ background: sel.lineId === line.id ? 'var(--c-sel)' : undefined }}>
              <span className="mono text-muted w-7 text-right flex-none pt-1.5 select-none">{i + 1}</span>
              <div className="min-w-0 flex-1">
                {label && <span className="text-[10px] text-success mr-1">{label}</span>}
                {editing === line.id
                  ? <input autoFocus className="input w-full rec-text" style={{ height: 32 }} value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') setEditing(null); e.stopPropagation() }} />
                  : <LineText line={line} selCi={sel.lineId === line.id ? sel.ci : undefined} showWs={showWs} onPick={(ci) => set({ sel: { lineId: line.id, ci } })} />}
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className="col-span-2 border-t border-line glass px-3 py-2 min-h-[44px] flex items-center gap-3 flex-wrap text-[12px]">
        {selChar && sel.lineId ? (
          <>
            <span className="rec-text text-[22px] leading-none px-2 py-1 border border-line rounded-md bg-canvas">{wsGlyph(selChar.text) ?? selChar.text}</span>
            <span className="text-muted">置信度 <b className="text-fg">{(selChar.conf * 100).toFixed(1)}%</b> · 来源 {selChar.src}</span>
            <span className="text-muted">候选：</span>
            {selChar.alts.filter((a) => a.text !== selChar.text).map((a, i) => (
              <button key={a.text + i} className="btn btn-sm" onClick={() => chooseAlt(page.id, sel.lineId!, sel.ci!, a.text)}><span className="kbd">{i + 1}</span><span className="rec-text !text-[14px]">{wsGlyph(a.text) ?? a.text}</span><span className="text-muted">{(a.p * 100).toFixed(1)}%</span></button>
            ))}
            {selChar.alts.filter((a) => a.text !== selChar.text).length === 0 && <span className="text-muted">无其他候选</span>}
            <button className="btn btn-sm" onClick={() => { confirmChar(page.id, sel.lineId!, sel.ci!); go(1) }}><span className="kbd">↵</span>确认无误</button>
            {selChar.fix && <button className="btn btn-sm" onClick={() => revertFix(page.id, sel.lineId!, sel.ci!)}><Icon n="undo" s={12} />还原：{selChar.fix.reason.slice(0, 26)}…</button>}
            <button className="btn btn-sm" onClick={() => { const t = lineText(selLine!); const m = [...t.matchAll(/\S+/g)].find((x) => x.index! <= sel.ci! && x.index! + x[0].length > sel.ci!); if (m) addUserWord(m[0], true) }}><Icon n="shield" s={12} />保持原样</button>
            <button className="btn btn-sm" onClick={() => { const t = lineText(selLine!); const m = [...t.matchAll(/[\u3400-\u9fff]{2,}|[A-Za-z]{2,}/g)].find((x) => x.index! <= sel.ci! && x.index! + x[0].length > sel.ci!); if (m) addUserWord(m[0]) }}>加入词库</button>
            {selChar.fix && <span className="text-muted basis-full">自动修正：{selChar.fix.from || '∅'} → {selChar.fix.to || '∅'} · {selChar.fix.reason}</span>}
          </>
        ) : <span className="text-muted flex items-center gap-2 flex-wrap"><span className="kbd">↑↓</span>切换风险点<span className="kbd">1–5</span>选候选<span className="kbd">Tab</span>接受首选<span className="kbd">↵</span>确认<span className="kbd">E</span>编辑行<span className="kbd">⌘Z</span>撤销<span className="kbd">W</span>空白符</span>}
      </div>
    </div>
  )
}

/* ---------------- 对比视图 ---------------- */
function CompareView({ page }: { page: Page }) {
  const url = usePageUrl(page), enh = usePageUrl(page, 'enh')
  const [mode, setMode] = useState<'enh' | 'text'>('enh')
  return (
    <div className="h-full grid grid-cols-2">
      <div className="min-w-0 border-r border-line flex flex-col"><div className="h-8 px-3 flex items-center text-[12px] text-muted border-b border-line flex-none">原图（几何校正后）</div><div className="flex-1 min-h-0"><PageCanvas page={page} url={url} z={1} showBoxes={false} /></div></div>
      <div className="min-w-0 flex flex-col">
        <div className="h-8 px-3 flex items-center gap-2 text-[12px] border-b border-line flex-none">
          <button className={`btn btn-sm ${mode === 'enh' ? 'btn-primary' : ''}`} onClick={() => setMode('enh')}>预处理视图</button>
          <button className={`btn btn-sm ${mode === 'text' ? 'btn-primary' : ''}`} onClick={() => setMode('text')}>识别文字叠加</button>
          <span className="text-muted">{mode === 'enh' && !enh ? '（运行识别后生成增强视图）' : ''}</span>
        </div>
        <div className="flex-1 min-h-0">
          {mode === 'enh' ? <PageCanvas page={page} url={enh ?? url} z={1} showBoxes /> : <PageCanvas page={{ ...page, hasImage: false }} url={null} z={1} showBoxes textOnly />}
        </div>
      </div>
    </div>
  )
}

function ContinuousPage({ page, index, zoom, boxes, heatmap, annotationMode, annotationColor, penSize, eraserSize, onVisible, register }: { page: Page; index: number; zoom: number; boxes: boolean; heatmap: boolean; annotationMode: 'pen' | 'highlighter' | 'eraser' | null; annotationColor: string; penSize: number; eraserSize: number; onVisible: (index: number) => void; register: (id: string, el: HTMLDivElement | null) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const [near, setNear] = useState(false)
  const url = usePageUrl(near ? page : undefined)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const io = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) setNear(true)
        if (entry.isIntersecting && entry.intersectionRatio >= 0.22) onVisible(index)
      }
    }, { rootMargin: '500px 0px', threshold: [0, 0.22, 0.5] })
    io.observe(el)
    return () => io.disconnect()
  }, [index, onVisible])
  return <div ref={(el) => { ref.current = el; register(page.id, el) }} className="continuous-page" style={{ aspectRatio: near ? undefined : `${page.width} / ${page.height}`, minHeight: near ? undefined : 320 }}>
    <div className="continuous-page-label"><span>第 {page.srcIndex + 1} 页</span><span>{page.status === 'done' ? (page.source === 'textlayer' ? '文字层' : '已识别') : page.status === 'error' ? '识别失败' : '待识别'}</span></div>
    {near ? <PageCanvas page={page} url={url} z={zoom} showBoxes={boxes} heatmap={heatmap} continuous annotationMode={annotationMode} annotationColor={annotationColor} penSize={penSize} eraserSize={eraserSize} /> : <div className="h-full grid place-items-center text-muted text-xs">滚动以载入预览…</div>}
  </div>
}

function DocumentToolbar({ fileKind, pageNumber, pageCount, zoom, setZoom, boxes, setBoxes, heatmap, setHeatmap, continuous, setContinuous, spread, setSpread, onNavigate, onGoTo, annotationMode, setAnnotationMode, annotationColor, setAnnotationColor, penSize, setPenSize, eraserSize, setEraserSize, annotationCount, canUndo, canRedo, fitScale, bookmarked, onToggleBookmark, onUndoAnnotation, onRedoAnnotation, onClearAnnotations, onSave }: {
  fileKind: string; pageNumber: number; pageCount: number; zoom: number; setZoom: (v: (value: number) => number) => void
  boxes: boolean; setBoxes: (v: boolean) => void; heatmap: boolean; setHeatmap: (v: boolean) => void
  continuous: boolean; setContinuous: (v: boolean) => void; spread: boolean; setSpread: (v: boolean) => void; onNavigate: (delta: number) => void; onGoTo: (page: number) => void
  annotationMode: 'pen' | 'highlighter' | 'eraser' | null; setAnnotationMode: (v: 'pen' | 'highlighter' | 'eraser' | null) => void
  annotationColor: string; setAnnotationColor: (v: string) => void; penSize: number; setPenSize: (v: number) => void; eraserSize: number; setEraserSize: (v: number) => void
  annotationCount: number; canUndo: boolean; canRedo: boolean; fitScale: number
  bookmarked: boolean; onToggleBookmark: () => void; onUndoAnnotation: () => void; onRedoAnnotation: () => void; onClearAnnotations: () => void; onSave: () => void
}) {
  const set = useStore((s) => s.set)
  const [jumpValue, setJumpValue] = useState(String(pageNumber))
  useEffect(() => setJumpValue(String(pageNumber)), [pageNumber])
  const goToInput = () => { const value = Number(jumpValue); if (Number.isInteger(value) && value >= 1 && value <= pageCount) onGoTo(value); else setJumpValue(String(pageNumber)) }
  const action = (title: string, icon: string, fn: () => void, pressed?: boolean, disabled = false) => <button key={title} type="button" className="doc-tool" title={title} aria-label={title} aria-pressed={pressed} disabled={disabled} onClick={fn}><Icon n={icon} s={15} /></button>
  const chooseTool = (tool: 'pen' | 'highlighter' | 'eraser') => setAnnotationMode(annotationMode === tool ? null : tool)
  const activeSize = annotationMode === 'eraser' ? eraserSize : penSize
  return <div className="document-toolbar" role="toolbar" aria-label="文档工具">
    <div className="document-toolbar-group"><span className="document-kind">{fileKind === 'pdf' ? 'PDF' : fileKind === 'docx' ? 'DOC' : 'IMG'}</span><button type="button" className="doc-tool" title="上一页" aria-label="上一页" onClick={() => onNavigate(-1)}>‹</button><input className="doc-page-input" aria-label="跳转页码" title="输入页码并按 Enter 跳转" type="number" min={1} max={pageCount} value={jumpValue} onChange={(event) => setJumpValue(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') goToInput() }} onBlur={goToInput} /><span className="document-page-count">/ {pageCount}</span><button type="button" className="doc-tool" title="下一页" aria-label="下一页" onClick={() => onNavigate(1)}>›</button>{action(bookmarked ? '移除书签' : '添加书签', 'bookmark', onToggleBookmark, bookmarked)}</div>
    <span className="document-toolbar-divider" />
    <div className="document-toolbar-group">
      {action('缩小', 'zoomOut', () => setZoom((v) => Math.max(0.1, v / 1.2)))}
      <button type="button" className="doc-tool doc-zoom" title="缩放百分比按原始页面像素计算；点击切换 100% 原始尺寸 / 适合页面" onClick={() => setZoom(() => Math.abs(fitScale * zoom - 1) < 0.04 ? 1 : 1 / fitScale)}>{Math.round(fitScale * zoom * 100)}%</button>
      {action('放大', 'zoomIn', () => setZoom((v) => Math.min(20, v * 1.2)))}
      {action(spread ? '关闭双页并排' : '双页并排阅读', 'pages', () => { setSpread(!spread); if (!continuous) setContinuous(true) }, spread)}
      {action(continuous ? '关闭连续滚动' : '连续滚动', 'pages', () => setContinuous(!continuous), continuous)}
    </div>
    <span className="document-toolbar-divider" />
    <div className="document-toolbar-group">
      {action('左转 90°', 'rotateLeft', () => void rotatePage(useStore.getState().cur, -1), false, fileKind === 'docx')}
      {action(fileKind === 'docx' ? '裁边仅适用于扫描图像' : '自动裁边', 'crop', () => void autoCropPage(useStore.getState().cur), false, fileKind === 'docx')}
      {action(boxes ? '隐藏文本框' : '显示文本框', 'box', () => setBoxes(!boxes), boxes)}
      {action(heatmap ? '关闭置信度热力图' : '置信度热力图', 'eye', () => setHeatmap(!heatmap), heatmap)}
    </div>
    <span className="document-toolbar-divider" />
    <div className="document-toolbar-group document-annotation-tools" role="group" aria-label="画笔和批注">
      {action(annotationMode === 'pen' ? '退出画笔' : '画笔', 'edit', () => chooseTool('pen'), annotationMode === 'pen')}
      {action(annotationMode === 'highlighter' ? '退出荧光笔' : '荧光笔', 'highlighter', () => chooseTool('highlighter'), annotationMode === 'highlighter')}
      {action(annotationMode === 'eraser' ? '退出橡皮擦' : '橡皮擦：擦除笔迹经过的部分', 'eraser', () => chooseTool('eraser'), annotationMode === 'eraser')}
      {annotationMode !== 'eraser' && <label className="doc-color" title="笔迹颜色"><span className="sr-only">笔迹颜色</span><input type="color" value={annotationColor} onChange={(event) => setAnnotationColor(event.target.value)} aria-label="笔迹颜色" /></label>}
      {annotationMode && <label className="doc-brush" title={annotationMode === 'eraser' ? '橡皮擦直径' : '笔迹宽度'}><span>{annotationMode === 'eraser' ? '橡皮' : '笔宽'} {annotationMode === 'highlighter' ? Math.max(12, penSize * 3) : activeSize}px</span><input aria-label={annotationMode === 'eraser' ? '橡皮擦大小' : '画笔大小'} type="range" min={annotationMode === 'eraser' ? 8 : 1} max={annotationMode === 'eraser' ? 64 : 24} step={1} value={activeSize} onChange={(event) => annotationMode === 'eraser' ? setEraserSize(Number(event.target.value)) : setPenSize(Number(event.target.value))} /></label>}
      <span className="annotation-count" title="当前页保留的笔迹段数">{annotationCount}</span>
      {action('撤销批注操作', 'undo', onUndoAnnotation, false, !canUndo)}
      {action('重做批注操作', 'redo', onRedoAnnotation, false, !canRedo)}
      {action('清空本页批注', 'trash', onClearAnnotations, false, annotationCount === 0)}
    </div>
    <span className="document-toolbar-divider" />
    <div className="document-toolbar-group document-toolbar-end">
      {action('查找与替换', 'search', () => set({ sheet: 'find' }))}
      {action('页面整理 / 脱敏', 'edit', () => set({ sheet: 'tools' }))}
      {action('导出、转换与拆分', 'download', () => set({ sheet: 'export' }))}
      <button type="button" className="btn btn-sm doc-save" title="保存工作区至此浏览器；导出 PDF 可将批注写入文件" onClick={onSave}><Icon n="save" s={14} />保存</button>
      {action('更多命令', 'cmd', () => set({ sheet: 'cmd' }))}
    </div>
  </div>
}

/* ---------------- 查看视图 + 入口 ---------------- */
export function Viewer() {
  const { doc, cur, view, sel, rev } = useStore((s) => ({ doc: s.doc, cur: s.cur, view: s.view, sel: s.sel, rev: s.rev }))
  void rev
  const page = doc.pages[cur]
  const set = useStore((s) => s.set)
  const [z, setZ] = useState(1)
  const [boxes, setBoxes] = useState(true)
  const [heatmap, setHeatmap] = useState(false)
  const [continuous, setContinuous] = useState(true)
  const [spread, setSpread] = useState(false)
  const [annotationMode, setAnnotationMode] = useState<'pen' | 'highlighter' | 'eraser' | null>(null)
  const [annotationColor, setAnnotationColor] = useState('#e11d48')
  const [penSize, setPenSize] = useState(4)
  const [eraserSize, setEraserSize] = useState(28)
  const viewerRef = useRef<HTMLDivElement>(null)
  const [viewerWidth, setViewerWidth] = useState(900)
  useLayoutEffect(() => {
    const el = viewerRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setViewerWidth(el.clientWidth))
    ro.observe(el); setViewerWidth(el.clientWidth)
    return () => ro.disconnect()
  }, [])
  const pageEls = useRef(new Map<string, HTMLDivElement>())
  const pages = useMemo(() => page ? doc.pages.map((item, index) => ({ item, index })).filter(({ item }) => item.srcId === page.srcId) : [], [doc.pages, page?.srcId])
  const pageInSource = Math.max(0, pages.findIndex(({ index }) => index === cur))
  const currentPage = page ?? pages[pageInSource]?.item
  const fitScale = currentPage ? Math.max(0.05, (viewerWidth - 52) / currentPage.width) : 1
  const url = usePageUrl(continuous ? undefined : page)
  const onVisible = useCallback((index: number) => { if (useStore.getState().cur !== index) set({ cur: index, sel: {} }) }, [set])
  const register = useCallback((id: string, element: HTMLDivElement | null) => { if (element) pageEls.current.set(id, element); else pageEls.current.delete(id) }, [])
  const navigate = (delta: number) => {
    const next = Math.max(0, Math.min(pages.length - 1, pageInSource + delta))
    if (continuous) pageEls.current.get(pages[next]?.item.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    else set({ cur: pages[next]?.index ?? cur + delta, sel: {} })
  }
  const goTo = (pageNumber: number) => {
    const target = pages[pageNumber - 1]
    if (!target) return
    if (continuous) pageEls.current.get(target.item.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    else set({ cur: target.index, sel: {} })
  }
  if (!page || !currentPage) return null
  if (view === 'proof') return <ProofView page={page} />
  if (view === 'compare') return <CompareView page={page} />
  return <div ref={viewerRef} className="h-full flex flex-col min-h-0 relative">
    <DocumentToolbar
      fileKind={doc.sources.find((source) => source.id === currentPage.srcId)?.kind ?? 'image'} pageNumber={pageInSource + 1} pageCount={pages.length}
      zoom={z} setZoom={setZ} boxes={boxes} setBoxes={setBoxes} heatmap={heatmap} setHeatmap={setHeatmap}
      continuous={continuous} setContinuous={setContinuous} spread={spread} setSpread={setSpread} onNavigate={navigate} onGoTo={goTo}
      annotationMode={annotationMode} setAnnotationMode={setAnnotationMode} annotationColor={annotationColor} setAnnotationColor={setAnnotationColor}
      penSize={penSize} setPenSize={setPenSize} eraserSize={eraserSize} setEraserSize={setEraserSize} annotationCount={currentPage.annotations?.length ?? 0}
      canUndo={canUndoAnnotation(currentPage.id)} canRedo={canRedoAnnotation(currentPage.id)} fitScale={fitScale} bookmarked={!!currentPage.bookmarked}
      onToggleBookmark={() => toggleBookmark(cur)} onUndoAnnotation={() => undoAnnotation(currentPage.id)} onRedoAnnotation={() => redoAnnotation(currentPage.id)}
      onClearAnnotations={() => { if (window.confirm('确定清空当前页的所有批注？可以使用撤销恢复。')) clearAnnotations(currentPage.id) }}
      onSave={async () => { const saved = await persist(); toast(saved ? '已保存到此浏览器；导出 PDF 可将批注写入文件' : '保存失败：浏览器存储空间不足或不可用', saved ? 'ok' : 'err') }} />
    {continuous ? <div className={`continuous-document flex-1 min-h-0 overflow-auto ${spread ? 'spread-layout' : ''}`}>
      {pages.map(({ item, index }) => <ContinuousPage key={item.id} page={item} index={index} zoom={z} boxes={boxes} heatmap={heatmap} annotationMode={annotationMode} annotationColor={annotationColor} penSize={penSize} eraserSize={eraserSize} onVisible={onVisible} register={register} />)}
    </div> : <div className="flex-1 min-h-0"><PageCanvas page={page} url={url} z={z} focus={sel} showBoxes={boxes} heatmap={heatmap} annotationMode={annotationMode} annotationColor={annotationColor} penSize={penSize} eraserSize={eraserSize} />
      {page.status === 'running' && <div className="absolute top-12 right-4 glass border border-line rounded-md px-2 py-1 text-[12px] fade-in">识别中…</div>}
      {page.status === 'error' && <div className="absolute top-12 right-4 border border-danger text-danger bg-canvas rounded-md px-2 py-1 text-[12px]">{page.error}</div>}
    </div>}
  </div>
}

export { allLines }
