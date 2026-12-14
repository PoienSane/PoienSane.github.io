import { create } from 'zustand'
import { useShallow } from 'zustand/react/shallow'
import { del as idbDel, get as idbGet, set as idbSet } from 'idb-keyval'
import { defaultPre, PreOpts, analyzePage } from '../core/preprocess'
import { smartCropBounds } from '../core/crop'
import { defaultPost, PostOpts, postprocessLine } from '../core/post'
import { defaultRun } from '../core/runOptions'
import { monotonicProgress } from '../core/progress'
import type { RunOpts } from '../core/runOptions'
import { buildBlocks, lineBoxFromChars, markHeadersFooters, nid } from '../core/structure'
import { scanPage } from '../core/fields'
import { loadLexicon } from '../core/lexicon'
import { rotate90 } from '../core/img'
import type { AnnotationStroke, Block, Box, Char, Doc, Line, Page } from '../core/types'
import { allLines, lineText } from '../core/types'
import { eraseAnnotationsAlongPath } from '../core/annotations'
import type { AnnotationPoint } from '../core/annotations'
import { CATALOG, getModelBytes, isCached, NetEntry, PACKS } from './models'
import { ocrClient } from './ocrClient'
import { Golden, evalGolden, runBench, BenchResult, Metrics } from './bench'
import { blobToImg, canvasToBlob, dropPageAssets, ensurePreview, extractTextLayer, imgToCanvas, importFile, inkOutside, pageAssets, renderPage, setPageImage, sources } from './sources'

/* ---------------- 设置 ---------------- */
export interface Settings {
  mode: 'fast' | 'precise'; useB: boolean; engineB: 'B' | 'C'; views: boolean; tau: number; lang: 'auto' | 'zh' | 'en'
  backend: 'wasm' | 'webgpu'; adaptive: boolean; forceOcr: boolean; pre: PreOpts
  spaceMode: 'fidelity' | 'normalize'; spacedTitle: 'merge' | 'keep'; lambda: number; delta: number
  dropHeaders: boolean; showWs: boolean; theme: 'auto' | 'light' | 'dark'; exportDpi: number; jpegQuality: number; exportScale: number
}
export const defaultSettings: Settings = {
  mode: 'precise', useB: true, engineB: 'B', views: true, tau: 0.9, lang: 'auto', backend: 'wasm', adaptive: false, forceOcr: false,
  pre: defaultPre, spaceMode: 'fidelity', spacedTitle: 'merge', lambda: 0.25, delta: 0.4, dropHeaders: true, showWs: false, theme: 'auto', exportDpi: 300, jpegQuality: 0.85, exportScale: 1,
}
const loadJson = <T,>(k: string, d: T): T => { try { const v = localStorage.getItem(k); return v ? { ...d, ...JSON.parse(v) } : d } catch { return d } }
const loadSettings = (): Settings => { const saved = loadJson('omnidoc.settings', defaultSettings); return { ...saved, pre: { ...defaultPre, ...(saved.pre ?? {}) } } }

/* ---------------- 学习（Loop B / C） ---------------- */
export interface Patch { id: string; ts: number; label: string; status: 'applied' | 'rejected' | 'rolledback'; before?: Metrics; after?: Metrics; snap: { confBias: Record<string, number>; w: PostOpts['w']; userDict: string[]; temp: number } }
export interface Learn {
  userDict: string[]; protectedTexts: string[]; confBias: Record<string, number>; w: PostOpts['w']; temp: number
  patches: Patch[]; pending: { subs: Record<string, number>; space: { fg: number; y: number }[] }
  bandit: Record<string, Record<string, { n: number; m: number }>>
}
export const defaultLearn: Learn = { userDict: [], protectedTexts: [], confBias: {}, w: { ...defaultPost.w }, temp: 1.25, patches: [], pending: { subs: {}, space: [] }, bandit: {} }
type ArmPatch = Omit<Partial<RunOpts>, 'pre'> & { pre?: Partial<PreOpts> }
export const ARMS: { name: string; patch: ArmPatch }[] = [
  { name: '标准', patch: {} }, { name: '轻量（无多视图）', patch: { views: false } }, { name: '强复核 τ=0.96', patch: { tau: 0.96 } },
  { name: '去水印+透字', patch: { pre: { watermark: true, showThrough: true } } }, { name: '免背景归一', patch: { pre: { bgNorm: false } } },
]
const randn = () => { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v) }
export function pickArm(learn: Learn, ctx: string): number {
  const t = learn.bandit[ctx] ?? {}
  let best = 0, bs = -1e9
  ARMS.forEach((_, i) => { const a = t[i] ?? { n: 0, m: 0 }; const s = a.m + randn() / Math.sqrt(a.n + 1); if (s > bs) { bs = s; best = i } })
  return best
}

/* ---------------- Store ---------------- */
export type View = 'view' | 'proof' | 'compare'
export type Sheet = null | 'export' | 'models' | 'bench' | 'learn' | 'find' | 'privacy' | 'tools' | 'settings' | 'cmd'
interface Toast { id: number; msg: string; kind: 'info' | 'ok' | 'err' }
interface UndoEntry {
  pageId: string; blocks: Block[]; issues: Page['issues']; edited?: boolean; redacted?: boolean; imgVer?: number
  width?: number; height?: number; scale?: number; rotation?: number
  asset?: { blob: Blob; enhBlob?: Blob } | null
}
interface Undo { entries: UndoEntry[] }

export interface State {
  doc: Doc; cur: number; rev: number; view: View; sheet: Sheet
  sel: { lineId?: string; ci?: number }
  settings: Settings; learn: Learn
  models: Record<string, 'none' | 'cached' | 'ready'>; dl: Record<string, { l: number; total: number; note: string }>
  engine: { ready: boolean; backend: string; mode: string }
  running: boolean; progress: { pageId?: string; stage: string; frac: number; done: number; total: number }
  importing: { done: number; total: number; current: string } | null
  net: NetEntry[]; toasts: Toast[]
  undo: Undo[]; redo: Undo[]
  bench: BenchResult | null; golden: Golden | null; benchBusy: string
  canResume: boolean
  set: (p: Partial<State>) => void
}
let toastId = 0
const base = create<State>((set) => ({
  doc: { id: 'd1', name: '未命名文档', pages: [], sources: [], patchVersion: 'p0' }, cur: 0, rev: 0, view: 'view', sheet: null, sel: {},
  settings: loadSettings(), learn: loadJson('omnidoc.learn', defaultLearn),
  models: {}, dl: {}, engine: { ready: false, backend: '—', mode: '—' }, running: false, progress: { stage: '', frac: 0, done: 0, total: 0 }, importing: null,
  net: [], toasts: [], undo: [], redo: [], bench: null, golden: null, benchBusy: '', canResume: false,
  set: (p) => set(p),
}))
// zustand v5：对象选择器必须浅比较，否则会无限渲染
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const useStore: typeof base = Object.assign(((sel?: any) => base(useShallow(sel ?? ((x: any) => x)))) as any, { getState: base.getState, setState: base.setState, subscribe: base.subscribe, getInitialState: base.getInitialState })
const S = () => useStore.getState()
const upd = (p: Partial<State>) => useStore.setState(p)
export const bump = () => useStore.setState((s) => ({ rev: s.rev + 1 }))
export function toast(msg: string, kind: Toast['kind'] = 'info') {
  const id = ++toastId
  upd({ toasts: [...S().toasts, { id, msg, kind }] })
  setTimeout(() => upd({ toasts: S().toasts.filter((t) => t.id !== id) }), kind === 'err' ? 7000 : 3500)
}
export function saveSettings(p: Partial<Settings>) {
  const s = { ...S().settings, ...p, pre: { ...S().settings.pre, ...(p.pre ?? {}) } }
  upd({ settings: s }); localStorage.setItem('omnidoc.settings', JSON.stringify(s))
}
export function toggleTheme() {
  const current = S().settings.theme
  const effectiveDark = current === 'dark' || (current === 'auto' && typeof matchMedia !== 'undefined' && matchMedia('(prefers-color-scheme: dark)').matches)
  saveSettings({ theme: effectiveDark ? 'light' : 'dark' })
}
export function saveLearn(l: Learn) { upd({ learn: l }); localStorage.setItem('omnidoc.learn', JSON.stringify(l)); void ocrClient.call({ t: 'temp', v: l.temp }).catch(() => {}) }

export function buildPost(learn = S().learn, st = S().settings): PostOpts {
  return { ...defaultPost, lambda: st.lambda, delta: st.delta, spaceMode: st.spaceMode, spacedTitle: st.spacedTitle, w: learn.w, userDict: learn.userDict, protectedTexts: learn.protectedTexts, confBias: learn.confBias }
}
export function buildRun(patch?: ArmPatch): RunOpts {
  const st = S().settings
  const base: RunOpts = { ...defaultRun, mode: st.mode, useB: st.useB && st.mode === 'precise', views: st.views && st.mode === 'precise', tau: st.tau, lang: st.lang, pre: st.pre, post: buildPost(), keyA: 'A', keyB: st.engineB }
  if (!patch) return base
  return { ...base, ...patch, pre: { ...base.pre, ...(patch.pre ?? {}) } } as RunOpts
}

/* ---------------- 页面工具函数 ---------------- */
export const curPage = (): Page | undefined => S().doc.pages[S().cur]
const annotationUndo = new Map<string, AnnotationStroke[][]>()
const annotationRedo = new Map<string, AnnotationStroke[][]>()
const sameStrokes = (a: AnnotationStroke[], b: AnnotationStroke[]) => a.length === b.length && a.every((stroke, i) => stroke === b[i])
function rememberAnnotation(pageId: string, before: AnnotationStroke[]) {
  const history = annotationUndo.get(pageId) ?? []
  history.push(before)
  if (history.length > 50) history.shift()
  annotationUndo.set(pageId, history)
  annotationRedo.delete(pageId)
}
function commitAnnotations(pageId: string, next: AnnotationStroke[]) {
  const current = S().doc.pages.find((page) => page.id === pageId)
  if (!current) return false
  const before = current.annotations ?? []
  if (sameStrokes(before, next)) return false
  rememberAnnotation(pageId, before)
  const pages = S().doc.pages.map((page) => page.id === pageId ? { ...page, annotations: next } : page)
  upd({ doc: { ...S().doc, pages } }); bump(); void persistSoon()
  return true
}
export function addAnnotation(pageId: string, stroke: AnnotationStroke) {
  const current = S().doc.pages.find((page) => page.id === pageId)
  if (current) commitAnnotations(pageId, [...(current.annotations ?? []), stroke])
}
export function eraseAnnotation(pageId: string, path: AnnotationPoint[], radius: number) {
  const current = S().doc.pages.find((page) => page.id === pageId)
  if (current) commitAnnotations(pageId, eraseAnnotationsAlongPath(current.annotations ?? [], path, radius))
}
export function canUndoAnnotation(pageId: string) {
  const current = S().doc.pages.find((page) => page.id === pageId)
  return (annotationUndo.get(pageId)?.length ?? 0) > 0 || (current?.annotations?.length ?? 0) > 0
}
export function canRedoAnnotation(pageId: string) {
  return (annotationRedo.get(pageId)?.length ?? 0) > 0
}
export function undoAnnotation(pageId: string) {
  const current = S().doc.pages.find((page) => page.id === pageId)
  if (!current) return
  const history = annotationUndo.get(pageId) ?? []
  const next = history.pop() ?? (current.annotations ?? []).slice(0, -1)
  if (history.length) annotationUndo.set(pageId, history); else annotationUndo.delete(pageId)
  const redo = annotationRedo.get(pageId) ?? []
  redo.push(current.annotations ?? [])
  annotationRedo.set(pageId, redo)
  const pages = S().doc.pages.map((page) => page.id === pageId ? { ...page, annotations: next } : page)
  upd({ doc: { ...S().doc, pages } }); bump(); void persistSoon()
}
export function redoAnnotation(pageId: string) {
  const current = S().doc.pages.find((page) => page.id === pageId)
  const history = annotationRedo.get(pageId) ?? []
  const next = history.pop()
  if (!current || !next) return
  if (history.length) annotationRedo.set(pageId, history); else annotationRedo.delete(pageId)
  const undo = annotationUndo.get(pageId) ?? []
  undo.push(current.annotations ?? [])
  annotationUndo.set(pageId, undo)
  const pages = S().doc.pages.map((page) => page.id === pageId ? { ...page, annotations: next } : page)
  upd({ doc: { ...S().doc, pages } }); bump(); void persistSoon()
}
export function clearAnnotations(pageId: string) {
  commitAnnotations(pageId, [])
}
export function toggleBookmark(index: number) {
  const current = S().doc.pages[index]
  if (!current) return
  const pages = S().doc.pages.map((page, i) => i === index ? { ...page, bookmarked: !page.bookmarked } : page)
  upd({ doc: { ...S().doc, pages } }); bump(); void persistSoon()
}
export function findLine(page: Page, id: string): { line: Line; block: Block } | null {
  for (const b of page.blocks) {
    for (const l of b.lines) if (l.id === id) return { line: l, block: b }
    if (b.table) for (const c of b.table.cells) for (const l of c.lines) if (l.id === id) return { line: l, block: b }
  }
  return null
}
const scaleBox = (b: Box, r: number): Box => [b[0] * r, b[1] * r, b[2] * r, b[3] * r]
function scaleBlocks(bs: Block[], r: number) {
  const sl = (l: Line) => { l.box = scaleBox(l.box, r); l.e *= r; l.chars.forEach((c) => (c.box = scaleBox(c.box, r))) }
  for (const b of bs) { b.box = scaleBox(b.box, r); b.lines.forEach(sl); b.table?.cells.forEach((c) => { c.box = scaleBox(c.box, r); c.lines.forEach(sl) }) }
}
function mapBoxes(bs: Block[], f: (b: Box) => Box) {
  const sl = (l: Line) => { l.box = f(l.box); l.chars.forEach((c) => (c.box = f(c.box))); l.quad = undefined }
  for (const b of bs) { b.box = f(b.box); b.lines.forEach(sl); b.table?.cells.forEach((c) => { c.box = f(c.box); c.lines.forEach(sl) }) }
}
const mergeBlocks = (a: Block[], b: Block[]): Block[] => {
  const all = [...a, ...b].sort((x, y) => x.box[1] - y.box[1] || x.box[0] - y.box[0])
  all.forEach((x, i) => (x.order = i)); return all
}
const pageStats = (p: Page) => { let chars = 0, low = 0, fixes = 0; for (const l of allLines(p)) for (const c of l.chars) { chars++; if (c.flags.includes('lowconf')) low++; if (c.fix) fixes++ } return { chars, low, fixes } }
export const pageRisk = (p: Page) => { const s = pageStats(p); return { ...s, issues: p.issues.filter((i) => !i.ok).length } }

/* ---------------- 事件与模型 ---------------- */
let wired = false
export function wire() {
  if (wired) return
  wired = true
  ocrClient.onEvent((ev) => {
    if (ev.t === 'dl') {
      const progress = monotonicProgress(S().dl[ev.id], ev.l, ev.total)
      upd({ dl: { ...S().dl, [ev.id]: { ...progress, note: ev.note } } })
    }
    else if (ev.t === 'net') upd({ net: [...S().net, ev.e].slice(-200) })
    else if (ev.t === 'progress') upd({ progress: { ...S().progress, stage: ev.stage, frac: ev.frac } })
  })
  void refreshModels()
  void (async () => {
    try { if (await idbGet('omnidoc:doc')) upd({ canResume: true }) } catch { /* IndexedDB 不可用（隐私模式等） */ }
    try { const g = await idbGet('omnidoc:golden'); if (g) upd({ golden: g as Golden }) } catch { /* ignore */ }
  })()
}
export async function refreshModels() {
  const entries = await Promise.all(CATALOG.map(async (d) => [d.id, await isCached(d)] as const))
  const state = S()
  const m: State['models'] = { ...state.models }
  for (const [id, cached] of entries) {
    const progress = state.dl[id]
    const verifiedThisSession = (progress?.total ?? 0) > 0 && progress!.l >= progress!.total && !progress!.note.includes('缓存失败') && !progress!.note.includes('缓存不可用')
    if (m[id] !== 'ready' && !verifiedThisSession) m[id] = cached ? 'cached' : 'none'
  }
  upd({ models: m })
}
let engineBackend = ''
async function ensureEngine() {
  const st = S().settings
  if (!S().engine.ready || engineBackend !== st.backend) {
    const r = await ocrClient.call<{ backend: string }>({ t: 'init', backend: st.backend })
    engineBackend = st.backend
    upd({ engine: { ready: true, backend: r.backend, mode: ocrClient.mode }, models: Object.fromEntries(Object.entries(S().models).map(([k, v]) => {
      const note = S().dl[k]?.note ?? ''
      return [k, v === 'ready' ? note.includes('缓存失败') || note.includes('缓存不可用') || note.includes('缓存已删除') ? 'none' : 'cached' : v]
    })) as State['models'] })
  }
}
export async function loadModels(ids: string[]) {
  try {
    await ensureEngine()
    await ocrClient.call({ t: 'load', ids })
  } catch (e) {
    const msg = String((e as Error).message ?? e)
    if (ocrClient.mode === 'worker' && !/下载失败|校验/.test(msg)) {
      // Worker 内 ORT 不可用：切回主线程重试
      ocrClient.forceMain(); upd({ engine: { ready: false, backend: '—', mode: 'main' } }); engineBackend = ''
      await ensureEngine(); await ocrClient.call({ t: 'load', ids })
    } else throw e
  }
  const m = { ...S().models }; for (const id of ids) m[id] = 'ready'
  upd({ models: m, engine: { ...S().engine, mode: ocrClient.mode } })
  await ocrClient.call({ t: 'temp', v: S().learn.temp })
}
export const idsForMode = (): string[] => {
  const st = S().settings
  const ids = ['det', 'A']
  if (st.mode === 'precise') { if (st.useB) ids.push(st.engineB); if (st.pre.orient) ids.push('ori') }
  return ids
}
let packTask: Promise<void> | null = null
export async function downloadPack(pack: 'fast' | 'precise' | 'pro') {
  if (packTask) return packTask
  const ids = PACKS.find((p) => p.id === pack)!.ids
  packTask = (async () => {
    try {
      // Reset this intentional new run; retries within a run remain monotonic in wire().
      const dl = { ...S().dl }
      for (const id of ids) dl[id] = { l: 0, total: CATALOG.find((m) => m.id === id)!.size, note: '准备下载…' }
      upd({ dl })
      await loadModels(ids)
      const modelChoice = pack === 'pro' ? 'C' : 'B'
      saveSettings({ mode: pack === 'fast' ? 'fast' : 'precise', useB: pack !== 'fast', views: pack !== 'fast', engineB: modelChoice, tau: pack === 'pro' ? 0.96 : 0.92 })
      toast(`${PACKS.find((p) => p.id === pack)!.name}已加载并启用`, 'ok')
    } catch (e) {
      const msg = String((e as Error).message ?? e)
      const dl = { ...S().dl }
      for (const id of ids) {
        if (S().models[id] !== 'ready') {
          const size = CATALOG.find((model) => model.id === id)!.size
          dl[id] = { l: 0, total: size, note: `上次失败，可重试 · ${msg.slice(0, 90)}` }
        }
      }
      upd({ dl })
      toast(`离线包加载失败：${msg}`, 'err')
    } finally {
      packTask = null
      void refreshModels()
    }
  })()
  return packTask
}
export async function downloadOnly(id: string) {
  const def = CATALOG.find((m) => m.id === id)
  if (!def) { toast(`未知模型：${id}`, 'err'); return }
  try {
    const bytes = await getModelBytes(def, (l, total, note) => {
      const progress = monotonicProgress(S().dl[id], l, total)
      upd({ dl: { ...S().dl, [id]: { ...progress, note } } })
    })
    const cached = await isCached(def)
    const m = { ...S().models, [id]: cached ? 'cached' as const : 'none' as const }
    upd({ models: m, dl: { ...S().dl, [id]: { l: bytes.byteLength, total: bytes.byteLength, note: cached ? '本地缓存已写入 · SHA-256 ✓' : '已下载但未能写入本地缓存' } } })
    toast(cached ? `${def.name}已下载、校验并缓存` : `${def.name}已下载，但浏览器未能保存缓存；关闭页面后需重新下载`, cached ? 'ok' : 'err')
  } catch (e) {
    const msg = String((e as Error).message ?? e)
    upd({ models: { ...S().models, [id]: 'none' }, dl: { ...S().dl, [id]: { l: 0, total: def.size, note: `下载失败，可重试 · ${msg.slice(0, 90)}` } } })
    toast(`下载失败：${msg}。可在模型列表中重试；网络日志会保留详细错误。`, 'err')
  }
}

/* ---------------- 导入 ---------------- */
let importQueue: Promise<void> = Promise.resolve()
export function addFiles(files: File[]): Promise<void> {
  const job = importQueue.then(() => addFilesNow(files))
  importQueue = job.catch(() => {})
  return job
}
async function addFilesNow(files: File[]) {
  const supported = /\.(pdf|png|jpe?g|webp|tiff?|heic|heif|docx|bmp|gif)$/i
  const ok = files.filter((f) => supported.test(f.name) || f.type.startsWith('image/'))
    .sort((a, b) => (a.webkitRelativePath || a.name).localeCompare(b.webkitRelativePath || b.name, undefined, { numeric: true }))
  const ignored = files.length - ok.length
  if (!ok.length) { toast(`没有可识别的文件类型（忽略 ${ignored} 项）；支持 PDF、Word、图片和 TIFF`, 'err'); return }
  if (ok.length > 3000) { toast(`本次选择 ${ok.length} 个文件，超过 3,000 个的安全上限；请分批导入`, 'err'); return }
  const valid = ok.filter((f) => f.size > 0)
  const failures: string[] = ok.filter((f) => f.size === 0).map((f) => `${f.name}（空文件）`)
  if (!valid.length) { toast('所选文件为空或不可读', 'err'); return }
  const importedSources: Awaited<ReturnType<typeof importFile>>['source'][] = []
  const importedPages: Page[] = []
  let lastProgress = 0
  upd({ importing: { done: 0, total: valid.length, current: valid[0].webkitRelativePath || valid[0].name } })
  for (let index = 0; index < valid.length; index++) {
    const file = valid[index], fileName = file.webkitRelativePath || file.name
    if (performance.now() - lastProgress > 100 || index === 0) {
      upd({ importing: { done: index, total: valid.length, current: fileName } }); lastProgress = performance.now()
    }
    try {
      const result = await importFile(file)
      importedSources.push(result.source)
      importedPages.push(...result.pages)
    } catch (error) {
      failures.push(`${fileName}（${String((error as Error).message ?? error)}）`)
    }
  }
  upd({ importing: null })
  if (!importedPages.length) { toast(`导入失败：${failures.slice(0, 2).join('；') || '文件中没有可读取页面'}`, 'err'); return }
  const current = S().doc
  const first = current.pages.length
  const newName = current.pages.length === 0 ? importedSources[0].name.split('/').pop() || importedSources[0].name : current.name
  const next = { ...current, name: newName, sources: [...current.sources, ...importedSources], pages: [...current.pages, ...importedPages] }
  upd({ doc: next, cur: first })
  bump()
  toast(`成功导入 ${importedSources.length} 个文件 / ${importedPages.length} 页${failures.length ? `；${failures.length} 个文件失败` : ''}${ignored ? `；忽略 ${ignored} 个不支持的文件` : ''}`, failures.length ? 'info' : 'ok')
  if (failures.length) toast(failures.slice(0, 2).join('；') + (failures.length > 2 ? `；另有 ${failures.length - 2} 个失败` : ''), 'err')
  void ensurePreview(importedPages[0]).then(bump).catch((error) => toast(`页面预览失败：${String((error as Error).message ?? error)}`, 'err'))
  void persist()
}

/* ---------------- OCR 处理 ---------------- */
let cancelFlag = false
export const cancelRun = () => { cancelFlag = true }
async function processPage(page: Page) {
  const st = S().settings
  const entry = sources.get(page.srcId)!
  page.status = 'running'; page.error = undefined; bump()
  const t0 = performance.now()
  if (entry.docxText) { page.status = 'done'; return }
  await loadLexicon()
  const post = buildPost()
  let tlBlocks: Block[] = []
  let maskBoxes: Box[] | undefined
  let tlScale = 2
  let skipPrep = false
  if (entry.pdf && !st.forceOcr) {
    const prev = await renderPage(page, 'preview')
    tlScale = prev.scale
    const tl = await extractTextLayer(page, prev.scale)
    page.textlayerCoverage = tl.chars
    if (tl.reliable) {
      const outside = inkOutside(prev.img, tl.boxes)
      for (const l of tl.lines) postprocessLine(l, post)
      tlBlocks = buildBlocks(tl.lines, prev.img.w, prev.img.h, [])
      if (outside < 0.04) {
        page.width = prev.img.w; page.height = prev.img.h; page.scale = prev.scale; page.source = 'textlayer'; page.blocks = tlBlocks
        page.issues = scanPage(page); page.pageKind = '原生文字层（跳过 OCR）'
        setPageImage(page.id, await canvasToBlob(prev.canvas, 'image/jpeg', 0.88)); page.imgVer++
        page.stats = { ms: performance.now() - t0, lines: tl.lines.length, chars: tl.chars, lowconf: 0, fixes: 0, cascade: 0, engine: '文字层', backend: '—', skew: 0, orient: 0 }
        page.status = 'done'; return
      }
      maskBoxes = tl.boxes; skipPrep = true
    }
  }
  // ---- OCR 路径 ----
  let arm = 0
  const sizeCtx = (entry.pdf ? 'pdf' : 'img') + '|' + (page.width > 1800 ? 'big' : 'small')
  if (st.adaptive) arm = pickArm(S().learn, sizeCtx)
  const run = buildRun(st.adaptive ? ARMS[arm].patch : undefined)
  await loadModels(idsForMode())
  const renderDpi = st.mode === 'precise' && st.engineB === 'C' ? 360 : 300
  const rendered = await renderPage(page, renderDpi)
  let img = rendered.img
  const pageScale = entry.pdf ? rendered.scale : img.w >= 2400 ? 300 / 72 : 150 / 72
  let orient = 0, skew = 0, blank = false
  const prepOpts = skipPrep ? { ...run.pre, orient: false, deskew: false } : run.pre
  const prep = await ocrClient.call<{ img: typeof img; orient: number; skew: number; blank: boolean }>({ t: 'prepare', img, pre: prepOpts }, [img.data.buffer])
  img = prep.img; orient = prep.orient; skew = (prep.skew * 180) / Math.PI; blank = prep.blank
  const r = maskBoxes ? rendered.scale / tlScale : 1
  const mask = maskBoxes?.map((b) => scaleBox(b, r))
  let out
  if (blank && !maskBoxes) {
    out = { blocks: [] as Block[], issues: [], stats: { ms: 0, lines: 0, chars: 0, lowconf: 0, fixes: 0, cascade: 0, engine: '—', backend: '—', skew: 0, orient: 0 }, notes: ['空白页'], enh: undefined as undefined }
  } else {
    const pick = { ...run, maskBoxes: mask }
    out = await ocrClient.call<{ blocks: Block[]; issues: Page['issues']; stats: NonNullable<Page['stats']>; notes: string[]; enh?: typeof img }>({ t: 'ocr', img: { w: img.w, h: img.h, data: new Uint8ClampedArray(img.data) }, opts: pick, keepEnh: true })
  }
  page.blank = blank && !maskBoxes
  let blocks = out.blocks
  if (tlBlocks.length) { scaleBlocks(tlBlocks, r); blocks = mergeBlocks(blocks, tlBlocks) }
  page.width = img.w; page.height = img.h; page.scale = pageScale; page.blocks = blocks
  page.source = tlBlocks.length ? (out.blocks.length ? 'mixed' : 'textlayer') : 'ocr'
  page.skew = skew
  page.issues = scanPage(page)
  page.pageKind = tlBlocks.length ? '混合页：文字层 + 图像区域 OCR' : blank ? '空白页' : '纯扫描页'
  page.stats = { ...out.stats, ms: performance.now() - t0, skew, orient, arm: st.adaptive ? ARMS[arm].name : undefined }
  const c = imgToCanvas(img)
  const enhBlob = out.enh ? await canvasToBlob(imgToCanvas(out.enh as typeof img), 'image/jpeg', 0.7) : undefined
  setPageImage(page.id, await canvasToBlob(c, 'image/jpeg', 0.9), enhBlob); page.imgVer++
  page.status = 'done'
  if (st.adaptive) {
    const L = S().learn, t = (L.bandit[sizeCtx] ??= {}), a = (t[arm] ??= { n: 0, m: 0 })
    const s = page.stats
    const reward = -(s.lowconf / Math.max(1, s.chars)) * 10 - (s.cascade / Math.max(1, s.lines)) * 2 - 0.02 * (s.ms / 1000)
    a.m = (a.m * a.n + reward) / (a.n + 1); a.n++
    saveLearn({ ...L })
  }
}

export async function runOcr(indices: number[]) {
  if (S().running) return
  cancelFlag = false
  const doc = S().doc
  const todo = indices.filter((i) => doc.pages[i])
  upd({ running: true, progress: { stage: '准备中', frac: 0, done: 0, total: todo.length } })
  try {
    let n = 0
    for (const i of todo) {
      if (cancelFlag) break
      const p = doc.pages[i]
      upd({ progress: { pageId: p.id, stage: '处理中', frac: 0, done: n, total: todo.length } })
      try { await processPage(p) } catch (e) { p.status = 'error'; p.error = String((e as Error).message ?? e); toast(`第 ${i + 1} 页失败：${p.error}`, 'err') }
      n++; markHeadersFooters(doc.pages.filter((x) => x.status === 'done'))
      bump(); void persist()
    }
    upd({ progress: { stage: '完成', frac: 1, done: n, total: todo.length } })
  } finally { upd({ running: false }) }
}

/* ---------------- 编辑 / 撤销 ---------------- */
function snapshotPages(pages: Page[], includeAssets = false) {
  const entries = pages.map((page) => {
    const asset = includeAssets ? pageAssets.get(page.id) : undefined
    return {
      pageId: page.id, blocks: structuredClone(page.blocks), issues: structuredClone(page.issues), edited: page.edited,
      redacted: page.redacted, imgVer: page.imgVer, width: page.width, height: page.height, scale: page.scale, rotation: page.rotation,
      asset: includeAssets ? asset ? { blob: asset.blob, enhBlob: asset.enhBlob } : null : undefined,
    }
  })
  if (entries.length) upd({ undo: [...S().undo.slice(-79), { entries }], redo: [] })
}
function snapshot(page: Page) { snapshotPages([page]) }
function restoreTransaction(source: Undo[], destination: Undo[], key: 'undo' | 'redo') {
  const transaction = source[source.length - 1]; if (!transaction) return
  const targets = transaction.entries.map((entry) => ({ entry, page: S().doc.pages.find((page) => page.id === entry.pageId) })).filter((x): x is { entry: UndoEntry; page: Page } => !!x.page)
  if (!targets.length) { upd({ [key]: source.slice(0, -1) }); return }
  const reverse = { entries: targets.map(({ entry, page }) => {
    const asset = pageAssets.get(page.id)
    return {
      pageId: page.id, blocks: structuredClone(page.blocks), issues: structuredClone(page.issues), edited: page.edited,
      redacted: page.redacted, imgVer: page.imgVer, width: page.width, height: page.height, scale: page.scale, rotation: page.rotation,
      asset: entry.asset !== undefined ? asset ? { blob: asset.blob, enhBlob: asset.enhBlob } : null : undefined,
    }
  }) }
  for (const { entry, page } of targets) {
    page.blocks = entry.blocks; page.issues = entry.issues; page.edited = entry.edited
    page.redacted = entry.redacted; page.imgVer = entry.imgVer ?? page.imgVer
    page.width = entry.width ?? page.width; page.height = entry.height ?? page.height; page.scale = entry.scale ?? page.scale; page.rotation = entry.rotation ?? page.rotation
    if (entry.asset !== undefined) {
      if (entry.asset) setPageImage(page.id, entry.asset.blob, entry.asset.enhBlob)
      else dropPageAssets(page.id)
    }
  }
  upd({ [key]: source.slice(0, -1), [key === 'undo' ? 'redo' : 'undo']: [...destination, reverse] })
  bump(); void persist()
}
export function undo() { restoreTransaction(S().undo, S().redo, 'undo') }
export function redo() { restoreTransaction(S().redo, S().undo, 'redo') }
const isSp = (t: string) => t === ' ' || t === '　' || t === '\t'
function learnSub(from: string, to: string) { const L = S().learn; const k = from + '>' + to; L.pending.subs[k] = (L.pending.subs[k] ?? 0) + 1 }
function learnSpace(line: Line, idx: number, inserted: boolean) {
  const a = line.chars[idx - 1], b = line.chars[idx + 1]
  if (!a || !b || isSp(a.text) || isSp(b.text)) return
  const g = (b.box[0] - a.box[2]) / Math.max(4, line.e)
  S().learn.pending.space.push({ fg: Math.max(-4, Math.min(4, (g - 0.25) / 0.08)), y: inserted ? 1 : 0 })
}
export function applyLineEdit(line: Line, newText: string) {
  const old = line.chars, nt = Array.from(newText)
  let i = 0
  while (i < old.length && i < nt.length && old[i].text === nt[i]) i++
  let s = 0
  while (s < old.length - i && s < nt.length - i && old[old.length - 1 - s].text === nt[nt.length - 1 - s]) s++
  const oldMid = old.slice(i, old.length - s), newMid = nt.slice(i, nt.length - s)
  const left = old[i - 1], right = old[old.length - s]
  const x0 = oldMid.length ? oldMid[0].box[0] : (left?.box[2] ?? right?.box[0] ?? 0), x1 = oldMid.length ? oldMid[oldMid.length - 1].box[2] : (right?.box[0] ?? x0)
  const y0 = (oldMid[0] ?? left ?? right).box[1], y1 = (oldMid[0] ?? left ?? right).box[3]
  const made: Char[] = newMid.map((t, k) => {
    const same = oldMid.length === newMid.length ? oldMid[k] : null
    const w = (x1 - x0) / Math.max(1, newMid.length)
    return { text: t, box: same ? same.box : [x0 + k * w, y0, x0 + (k + 1) * w, y1], conf: 1, alts: same ? [{ text: same.text, p: same.conf }, ...same.alts.filter((a) => a.text !== t)].slice(0, 5) : [], src: isSp(t) ? 'space' : 'user', flags: ['user'] }
  })
  if (oldMid.length === newMid.length) oldMid.forEach((o, k) => { if (o.text !== newMid[k] && !isSp(o.text) && !isSp(newMid[k])) learnSub(o.text, newMid[k]) })
  line.chars = [...old.slice(0, i), ...made, ...old.slice(old.length - s)]
  if (oldMid.length !== newMid.length) {
    newMid.forEach((t, k) => { if (t === ' ') learnSpace(line, i + k, true) })
    oldMid.forEach((o) => { if (o.text === ' ') { const idx = i; learnSpace({ ...line, chars: [...old.slice(0, i), o, ...old.slice(old.length - s)] } as Line, idx, false) } })
  }
  line.box = line.chars.length ? lineBoxFromChars(line.chars) : line.box
}
export function editLineText(pageId: string, lineId: string, text: string) {
  const p = S().doc.pages.find((x) => x.id === pageId); if (!p) return
  const f = findLine(p, lineId); if (!f || lineText(f.line) === text) return
  snapshot(p); applyLineEdit(f.line, text); p.edited = true; p.issues = scanPage(p); bump(); void persistSoon()
}
export function chooseAlt(pageId: string, lineId: string, ci: number, alt: string) {
  const p = S().doc.pages.find((x) => x.id === pageId); if (!p) return
  const f = findLine(p, lineId); if (!f) return
  const c = f.line.chars[ci]; if (!c || c.text === alt) return
  snapshot(p)
  const from = c.text
  const a = c.alts.find((x) => x.text === alt)
  c.alts = [{ text: from, p: c.conf }, ...c.alts.filter((x) => x.text !== alt)].slice(0, 5)
  c.text = alt; c.conf = 1; c.src = 'user'; c.flags = ['user']; c.fix = undefined
  void a; learnSub(from, alt); p.edited = true; p.issues = scanPage(p); bump(); void persistSoon()
}
export function confirmChar(pageId: string, lineId: string, ci: number) {
  const p = S().doc.pages.find((x) => x.id === pageId); const f = p && findLine(p, lineId); if (!p || !f) return
  snapshot(p); const c = f.line.chars[ci]; c.flags = ['user']; c.conf = 1; bump()
}
export function revertFix(pageId: string, lineId: string, ci: number) {
  const p = S().doc.pages.find((x) => x.id === pageId); const f = p && findLine(p, lineId); if (!p || !f) return
  const c = f.line.chars[ci]; if (!c?.fix) return
  snapshot(p)
  const fx = c.fix
  if (fx.kind === 'dedupe' && fx.restore) { c.fix = undefined; c.text = fx.to; f.line.chars.splice(ci + 1, 0, { ...fx.restore, flags: ['dupcheck'] }) }
  else if (fx.kind === 'space') {
    if (fx.restore) { c.fix = undefined; f.line.chars.splice(ci + 1, 0, fx.restore) } else if (isSp(c.text)) f.line.chars.splice(ci, 1)
  } else { c.text = fx.from; c.conf = Math.min(c.conf, 0.5); c.fix = undefined; c.flags = c.flags.filter((x) => x !== 'autofix').concat('lowconf') }
  p.issues = scanPage(p); bump()
}
export function revertAll(pageId: string) {
  const p = S().doc.pages.find((x) => x.id === pageId); if (!p) return
  let n = 0
  for (const l of allLines(p)) for (let i = l.chars.length - 1; i >= 0; i--) if (l.chars[i].fix) { revertFix(pageId, l.id, i); n++ }
  toast(`已还原 ${n} 处自动修正`, 'ok')
}
export function addUserWord(w: string, protect = false) {
  const L = S().learn
  if (protect) { if (!L.protectedTexts.includes(w)) L.protectedTexts = [...L.protectedTexts, w] } else if (!L.userDict.includes(w)) L.userDict = [...L.userDict, w]
  saveLearn({ ...L }); toast(protect ? `已保护「${w}」，后处理不会改动` : `已加入词库「${w}」`, 'ok')
}

/* ---------- 查找替换（含同形字批量修正） ---------- */
export function findMatches(find: string, regex: boolean, scope: 'page' | 'doc', ci = false): { pageIdx: number; line: Line; idx: number; len: number }[] {
  if (!find) return []
  let re: RegExp
  try { re = new RegExp(regex ? find : find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g' + (ci ? 'i' : '')) } catch { return [] }
  const out: { pageIdx: number; line: Line; idx: number; len: number }[] = []
  const pages = scope === 'page' ? [S().cur] : S().doc.pages.map((_, i) => i)
  for (const pi of pages) { const p = S().doc.pages[pi]; if (!p) continue; for (const l of allLines(p)) { const t = lineText(l); re.lastIndex = 0; let m; while ((m = re.exec(t))) { if (!m[0].length) { re.lastIndex++; continue } out.push({ pageIdx: pi, line: l, idx: m.index, len: m[0].length }) } } }
  return out
}
export function replaceAll(find: string, repl: string, regex: boolean, scope: 'page' | 'doc', ci = false): number {
  let re: RegExp
  try { re = new RegExp(regex ? find : find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g' + (ci ? 'i' : '')) } catch { return 0 }
  if (!find) return 0
  const pages = scope === 'page' ? [S().cur] : S().doc.pages.map((_, i) => i)
  const edits: { page: Page; line: Line; text: string }[] = []
  for (const pi of pages) {
    const page = S().doc.pages[pi]; if (!page) continue
    for (const line of allLines(page)) {
      re.lastIndex = 0
      const text = lineText(line), next = text.replace(re, repl)
      if (next !== text) edits.push({ page, line, text: next })
    }
  }
  if (!edits.length) return 0
  const affected = [...new Map(edits.map((edit) => [edit.page.id, edit.page])).values()]
  snapshotPages(affected)
  for (const edit of edits) {
    applyLineEdit(edit.line, edit.text)
    edit.page.edited = true
  }
  for (const page of affected) page.issues = scanPage(page)
  bump(); void persist()
  return edits.length
}

/* ---------------- Loop B：补丁 ---------------- */
export async function commitLearning(): Promise<string> {
  const L = S().learn
  const g = S().golden
  const nSub = Object.keys(L.pending.subs).length, nSp = L.pending.space.length
  if (!nSub && !nSp) return '没有待学习的纠错事件'
  if (!g) return '未建立黄金集：请先在“基准”面板运行一次测试，再提交补丁'
  const cand: Learn = JSON.parse(JSON.stringify(L))
  for (const [k, v] of Object.entries(L.pending.subs)) cand.confBias[k] = (cand.confBias[k] ?? 0) + v
  const w0 = defaultPost.w
  for (let ep = 0; ep < 5; ep++) for (const e of L.pending.space) {
    const z = cand.w.a * e.fg + cand.w.d, p = 1 / (1 + Math.exp(-z)), err = e.y - p
    cand.w.a += 0.02 * err * e.fg - 0.002 * (cand.w.a - w0.a)
    cand.w.d += 0.02 * err - 0.002 * (cand.w.d - w0.d)
    cand.w.a = Math.max(0.5, Math.min(2, cand.w.a)); cand.w.d = Math.max(-1, Math.min(1, cand.w.d))
  }
  const before = evalGolden(g, buildPost(L)), after = evalGolden(g, buildPost(cand))
  const ok = after.cer <= before.cer + 1e-9 && after.dup <= before.dup && after.spaceF1 >= before.spaceF1 - 0.002 && after.cjkSpace <= before.cjkSpace + 1e-9
  const snap = { confBias: L.confBias, w: L.w, userDict: L.userDict, temp: L.temp }
  const patch: Patch = { id: nid('patch'), ts: Date.now(), label: `${nSub} 组替换 · ${nSp} 条空格`, status: ok ? 'applied' : 'rejected', before, after, snap }
  if (ok) { cand.pending = { subs: {}, space: [] }; cand.patches = [...L.patches, patch]; saveLearn(cand) }
  else saveLearn({ ...L, pending: { subs: {}, space: [] }, patches: [...L.patches, patch] })
  return ok ? `补丁已生效：黄金集 CER ${(before.cer * 100).toFixed(2)}% → ${(after.cer * 100).toFixed(2)}%` : `补丁被拒绝：黄金集指标退步（CER ${(before.cer * 100).toFixed(2)}% → ${(after.cer * 100).toFixed(2)}%），已丢弃`
}
export function rollbackPatch(id: string) {
  const L = S().learn, p = L.patches.find((x) => x.id === id); if (!p || p.status !== 'applied') return
  saveLearn({ ...L, ...p.snap, patches: L.patches.map((x) => (x.id === id ? { ...x, status: 'rolledback' as const } : x)) }); toast('已回滚到补丁前状态', 'ok')
}
export async function runBenchmark() {
  try {
    upd({ benchBusy: '准备模型…' })
    await loadModels(idsForMode())
    const r = await runBench(ocrClient, buildRun(), (s) => upd({ benchBusy: s }))
    upd({ bench: r, golden: r.golden, benchBusy: '' })
    await idbSet('omnidoc:golden', r.golden)
    toast('基准完成，黄金集已更新', 'ok')
  } catch (e) { upd({ benchBusy: '' }); toast(String((e as Error).message), 'err') }
}

/* ---------------- 页面工具 ---------------- */
export function movePage(i: number, to: number) {
  const ps = [...S().doc.pages]; if (to < 0 || to >= ps.length) return
  const [p] = ps.splice(i, 1); ps.splice(to, 0, p)
  upd({ doc: { ...S().doc, pages: ps }, cur: to }); void persistSoon()
}
export function deletePage(i: number) {
  const ps = S().doc.pages.filter((_, k) => k !== i)
  upd({ doc: { ...S().doc, pages: ps }, cur: Math.max(0, Math.min(S().cur, ps.length - 1)) }); void persistSoon()
}
export async function rotatePage(i: number, k = 1) {
  const p = S().doc.pages[i]; if (!p) return
  await ensurePreview(p)
  const a = pageAssets.get(p.id); if (!a) return
  snapshotPages([p], true)
  let img = await blobToImg(a.blob)
  for (let n = 0; n < ((k % 4) + 4) % 4; n++) {
    const H = img.h
    img = rotate90(img, 1)
    mapBoxes(p.blocks, (b) => [H - b[3], b[0], H - b[1], b[2]])
    const w = p.width; p.width = p.height; p.height = w
  }
  p.rotation = (p.rotation + 90 * k + 360) % 360
  setPageImage(p.id, await canvasToBlob(imgToCanvas(img), 'image/jpeg', 0.9)); p.imgVer++; bump(); void persistSoon()
}
export async function autoCropPage(i: number): Promise<boolean> {
  const p = S().doc.pages[i]; if (!p) return false
  await ensurePreview(p)
  const a = pageAssets.get(p.id); if (!a) return false
  const img = await blobToImg(a.blob)
  const [x0, y0, x1, y1] = smartCropBounds(img)
  if (x0 === 0 && y0 === 0 && x1 === img.w && y1 === img.h) { toast('未检测到可安全去除的边距', 'info'); return false }
  if (x1 - x0 < 32 || y1 - y0 < 32) { toast('检测到异常裁切范围，已取消以避免丢失页面内容', 'err'); return false }
  snapshotPages([p], true)
  const c = document.createElement('canvas'); c.width = x1 - x0; c.height = y1 - y0
  c.getContext('2d')!.drawImage(imgToCanvas(img), -x0, -y0)
  mapBoxes(p.blocks, (b) => [b[0] - x0, b[1] - y0, b[2] - x0, b[3] - y0])
  p.width = c.width; p.height = c.height
  setPageImage(p.id, await canvasToBlob(c, 'image/jpeg', 0.9)); p.imgVer++; bump()
  const keep = Math.round((c.width * c.height) / (img.w * img.h) * 100)
  toast(`智能裁切完成，保留页面面积约 ${keep}% · ⌘Z 可撤销`, 'ok')
  void persistSoon()
  return true
}
export async function detectBlankPages(): Promise<number[]> {
  const out: number[] = []
  for (let i = 0; i < S().doc.pages.length; i++) {
    const p = S().doc.pages[i]
    if (p.blocks.length && !p.blank) continue
    if (p.hasImage) { await ensurePreview(p); const a = pageAssets.get(p.id); if (a) { const img = await blobToImg(a.blob); if (analyzePage(img).blank) { p.blank = true; out.push(i) } } }
  }
  bump(); return out
}
export async function redactDoc(kinds: string[], pageIdx: number[]): Promise<number> {
  const pages = [...new Map(pageIdx.map((i) => S().doc.pages[i]).filter((page): page is Page => !!page).map((page) => [page.id, page])).values()]
  if (!pages.length) return 0
  const { redactPage } = await import('./redaction')
  snapshotPages(pages, true)
  let n = 0
  for (const page of pages) { n += await redactPage(page, kinds); page.issues = scanPage(page) }
  bump(); void persistSoon(); return n
}

/* ---------------- 持久化（断点续跑） ---------------- */
let timer: ReturnType<typeof setTimeout> | null = null
export function persistSoon() { if (timer) clearTimeout(timer); timer = setTimeout(() => void persist(), 1200); return Promise.resolve() }
export async function persist(): Promise<boolean> {
  try {
    const d = S().doc
    await idbSet('omnidoc:doc', {
      name: d.name, sources: d.sources, pages: JSON.parse(JSON.stringify(d.pages)),
      blobs: d.sources.flatMap((s) => { const e = sources.get(s.id); return e ? [{ id: s.id, blob: e.blob, frames: e.frames, docxText: e.docxText }] : [] }),
      assets: d.pages.map((p) => { const a = pageAssets.get(p.id); return a ? { id: p.id, blob: a.blob, enh: a.enhBlob } : null }).filter(Boolean),
    })
    return true
  } catch { return false /* 配额不足、隐私模式或 IndexedDB 不可用 */ }
}
export async function resume() {
  const d = (await idbGet('omnidoc:doc')) as { name: string; sources: Doc['sources']; pages: Page[]; blobs: { id: string; blob: Blob; frames?: Blob[]; docxText?: string[] }[]; assets: { id: string; blob: Blob; enh?: Blob }[] } | undefined
  if (!d) return
  for (const b of d.blobs) {
    const src = d.sources.find((s) => s.id === b.id)!
    const entry: { file: typeof src; blob: Blob; pdf?: unknown; frames?: Blob[]; docxText?: string[] } = { file: src, blob: b.blob, frames: b.frames, docxText: b.docxText }
    if (src.kind === 'pdf') {
      const f = new File([b.blob], src.name, { type: 'application/pdf' })
      const r = await importFile(f)
      // importFile 注册了新 id：把 pdf 对象挂到旧 id 上，再丢弃新条目
      entry.pdf = (sources.get(r.source.id) as unknown as { pdf: unknown } | undefined)?.pdf
      sources.delete(r.source.id)
    }
    sources.set(b.id, entry as never)
  }
  for (const a of d.assets) setPageImage(a.id, a.blob, a.enh)
  d.pages.forEach((p) => { if (p.status === 'running' || p.status === 'queued') p.status = 'idle' })
  upd({ doc: { id: 'd1', name: d.name, pages: d.pages, sources: d.sources, patchVersion: 'p0' }, cur: 0, canResume: false })
  markHeadersFooters(d.pages.filter((p) => p.status === 'done')); bump(); toast('已恢复上次会话', 'ok')
}
export async function clearSession() { await idbDel('omnidoc:doc'); upd({ canResume: false }) }
export async function newDoc() {
  for (const p of S().doc.pages) { const a = pageAssets.get(p.id); if (a) URL.revokeObjectURL(a.url) }
  pageAssets.clear(); sources.clear()
  upd({ doc: { id: nid('d'), name: '未命名文档', pages: [], sources: [], patchVersion: 'p0' }, cur: 0, undo: [], redo: [], sel: {} }); bump()
}
