import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Icon, Group, Row, Seg, Switch, Tag, fmtBytes } from './components/ui'
import { pickFiles } from './lib/filePicker'

const LazySheets = lazy(() => import('./components/Sheets').then((m) => ({ default: m.Sheets })))
const LazyViewer = lazy(() => import('./components/Viewer').then((m) => ({ default: m.Viewer })))
import { renderSamples, SAMPLES } from './lib/bench'
import { ensurePreview, imgToCanvas, canvasToBlob, getDocumentOutline, pageAssets, type DocumentOutlineEntry } from './lib/sources'
import {
  addFiles, cancelRun, deletePage, movePage, pageRisk, redo, resume, revertAll, rotatePage, runOcr, saveSettings, toggleBookmark, undo, useStore, wire, clearSession, toggleTheme, toast,
} from './lib/store'
import type { Page, SourceFile } from './core/types'
import { rankPagesForReview } from './core/ranking'
import { virtualWindow } from './core/virtualWindow'
import { pageFormulaLines } from './core/math'
import { allLines, lineText } from './core/types'

const LazyMathRenderer = lazy(() => import('./components/MathRenderer'))

/* ---------- 拖放（含文件夹） ---------- */
async function collectDropped(dt: DataTransfer): Promise<File[]> {
  const out: File[] = []
  type Entry = { name: string; isFile?: boolean; isDirectory?: boolean; file?: (ok: (file: File) => void, fail?: (error: DOMException) => void) => void; createReader?: () => { readEntries: (ok: (entries: Entry[]) => void, fail?: (error: DOMException) => void) => void } }
  const read = <T,>(start: (ok: (value: T) => void, fail: (error: DOMException) => void) => void) => new Promise<T>((resolve, reject) => start(resolve, reject))
  const walk = async (entry: Entry, depth = 0, prefix = ''): Promise<void> => {
    if (depth > 32) throw new Error('文件夹层级超过 32 层，已停止扫描')
    if (entry.isFile && entry.file) {
      const file = await read<File>((ok, fail) => entry.file!(ok, fail))
      if (prefix) { try { Object.defineProperty(file, 'webkitRelativePath', { value: `${prefix}${file.name}`, configurable: true }) } catch { /* fallback to basename on locked-down browsers */ } }
      out.push(file); return
    }
    if (!entry.isDirectory || !entry.createReader) return
    const reader = entry.createReader(), nextPrefix = `${prefix}${entry.name}/`
    for (;;) {
      const batch = await read<Entry[]>((ok, fail) => reader.readEntries(ok, fail))
      if (!batch.length) break
      for (const child of batch) await walk(child, depth + 1, nextPrefix)
    }
  }
  const entries: Entry[] = []
  for (const item of Array.from(dt.items)) {
    const entry = (item as DataTransferItem & { webkitGetAsEntry?: () => Entry | null }).webkitGetAsEntry?.()
    if (entry) entries.push(entry)
  }
  if (entries.length) {
    for (const entry of entries) await walk(entry)
    // Merge files browsers expose outside the entry API too; suppress duplicate File records.
    for (const file of Array.from(dt.files)) {
      const path = file.webkitRelativePath || ''
      const duplicate = out.some((item) => {
        const itemPath = item.webkitRelativePath || ''
        return item.size === file.size && item.lastModified === file.lastModified && (path && itemPath ? path === itemPath : !path && !itemPath && item.name === file.name)
      })
      if (!duplicate) out.push(file)
    }
  } else out.push(...Array.from(dt.files))
  const unique = new Map<string, File>()
  for (const file of out) unique.set(`${file.webkitRelativePath || file.name}:${file.size}:${file.lastModified}`, file)
  return [...unique.values()].sort((a, b) => (a.webkitRelativePath || a.name).localeCompare(b.webkitRelativePath || b.name, undefined, { numeric: true }))
}

async function loadSample() {
  const c = imgToCanvas(renderSamples(SAMPLES.slice(0, 11)))
  const blob = await canvasToBlob(c, 'image/png')
  await addFiles([new File([blob], '示例-测试页.png', { type: 'image/png' })])
}

/* ---------- 缩略图 ---------- */
let chain: Promise<unknown> = Promise.resolve()
const enqueue = <T,>(f: () => Promise<T>) => { const p = chain.then(f, f); chain = p.catch(() => {}); return p }
function Thumb({ page }: { page: Page }) {
  const ref = useRef<HTMLDivElement>(null)
  const [url, setUrl] = useState<string | null>(pageAssets.get(page.id)?.url ?? null)
  const [vis, setVis] = useState(false)
  const imgVer = page.imgVer
  useEffect(() => { const el = ref.current; if (!el) return; const io = new IntersectionObserver((e) => { if (e[0].isIntersecting) setVis(true) }); io.observe(el); return () => io.disconnect() }, [])
  useEffect(() => {
    if (!vis || !page.hasImage) return
    const a = pageAssets.get(page.id)
    if (a) { setUrl(a.url); return }
    let dead = false
    void enqueue(() => ensurePreview(page)).then((u) => { if (!dead && u) setUrl(u) })
    return () => { dead = true }
  }, [vis, page.id, imgVer]) // eslint-disable-line react-hooks/exhaustive-deps
  return <div ref={ref} className="w-12 h-16 flex-none bg-white border border-line rounded-[3px] overflow-hidden flex items-center justify-center">{url ? <img src={url} alt="" className="w-full h-full object-cover object-top" /> : <span className="text-muted text-[10px]">{page.hasImage ? '…' : 'Aa'}</span>}</div>
}

type TreeNode = { key: string; name: string; source?: SourceFile; children: TreeNode[] }
function buildFileTree(sources: SourceFile[]): TreeNode[] {
  const root: TreeNode = { key: 'root', name: '', children: [] }
  for (const source of sources) {
    const parts = source.name.replace(/\\/g, '/').split('/').filter(Boolean)
    let branch = root
    parts.forEach((part, index) => {
      const leaf = index === parts.length - 1
      const key = leaf ? `file:${source.id}` : `${branch.key}/${part}`
      let node = branch.children.find((item) => item.key === key)
      if (!node) { node = { key, name: part, children: [] }; branch.children.push(node) }
      if (leaf) node.source = source
      branch = node
    })
  }
  const sort = (nodes: TreeNode[]) => { nodes.sort((a, b) => Number(!!a.source) - Number(!!b.source) || a.name.localeCompare(b.name, undefined, { numeric: true })); nodes.forEach((n) => sort(n.children)) }
  sort(root.children)
  return root.children
}

function SourceTree({ onClose }: { onClose: () => void }) {
  const { doc, cur, rev } = useStore((s) => ({ doc: s.doc, cur: s.cur, rev: s.rev }))
  const set = useStore((s) => s.set)
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const [query, setQuery] = useState('')
  const pagesBySource = useMemo(() => {
    const map = new Map<string, { page: Page; index: number }[]>()
    doc.pages.forEach((page, index) => { const list = map.get(page.srcId) ?? []; list.push({ page, index }); map.set(page.srcId, list) })
    return map
  }, [doc.pages, rev])
  const tree = useMemo(() => buildFileTree(doc.sources), [doc.sources])
  const matchesQuery = (node: TreeNode): boolean => !query || node.name.toLocaleLowerCase().includes(query.toLocaleLowerCase()) || node.children.some(matchesQuery)
  const visibleTree = tree.filter(matchesQuery)
  const renderNode = (node: TreeNode, depth: number): ReactNode => {
    const pageChildren = node.source ? pagesBySource.get(node.source.id) ?? [] : []
    const folderChildren = node.source ? [] : node.children
    const childCount = node.source ? pageChildren.length : folderChildren.length
    const open = query ? matchesQuery(node) : expanded[node.key] ?? (!node.source || childCount <= 20)
    const currentInNode = node.source && doc.pages[cur]?.srcId === node.source.id
    return <div key={node.key}>
      <div className="flex items-center min-w-0 h-7" style={{ paddingLeft: depth * 12 }}>
        <button className="tree-disclosure" aria-label={`${open ? '折叠' : '展开'} ${node.name}`} onClick={() => setExpanded((v) => ({ ...v, [node.key]: !open }))}>{childCount ? (open ? '⌄' : '›') : '·'}</button>
        <button className={`tree-row ${currentInNode ? 'tree-current' : ''}`} title={node.name} onClick={() => {
          if (node.source) { const first = pagesBySource.get(node.source.id)?.[0]?.index; if (first !== undefined) { set({ cur: first, sel: {} }); onClose() } }
          else setExpanded((v) => ({ ...v, [node.key]: !open }))
        }}><span className="tree-glyph">{node.source ? (node.source.kind === 'pdf' ? '▤' : node.source.kind === 'docx' ? 'W' : '▧') : open ? '▾' : '▸'}</span><span className="truncate">{node.name}</span>{node.source && <span className="ml-auto text-[10px] text-muted">{pageChildren.length}</span>}</button>
      </div>
      {open && <div className="tree-branch">
        {node.source ? pageChildren.map(({ page, index }) => <button key={page.id} className={`tree-page ${index === cur ? 'tree-current' : ''}`} style={{ paddingLeft: (depth + 1) * 12 + 14 }} title={`第 ${page.srcIndex + 1} 页`} onClick={() => { set({ cur: index, sel: {} }); onClose() }}><span className="text-muted">{page.status === 'error' ? '!' : page.status === 'done' ? '●' : '○'}</span>{page.bookmarked && <span className="text-attention">★</span>}<span>第 {page.srcIndex + 1} 页</span>{page.status === 'running' && <span className="ml-auto text-accent">处理中</span>}</button>) : folderChildren.map((child) => renderNode(child, depth + 1))}
      </div>}
    </div>
  }
  const setAllExpanded = (open: boolean) => {
    const keys: Record<string, boolean> = {}
    const visit = (nodes: TreeNode[]) => nodes.forEach((node) => { keys[node.key] = open; visit(node.children) })
    visit(tree); setExpanded(keys)
  }
  return <section className="source-explorer flex-1 min-h-0 flex flex-col" aria-label="文件资源管理器">
    <div className="flex items-center justify-between h-9 px-2 text-[11px] font-semibold tracking-wide text-muted flex-none"><span>资源管理器 <span className="font-normal">· {doc.sources.length} 个文件</span></span><span className="flex gap-0.5"><button className="tree-action" title="导入文件" aria-label="导入文件" onClick={() => pickFiles()}>＋</button><button className="tree-action" title="导入文件夹" aria-label="导入文件夹" onClick={() => pickFiles(true)}>▧</button><button className="tree-action" title="全部展开" aria-label="全部展开" onClick={() => setAllExpanded(true)}>⊞</button><button className="tree-action" title="全部折叠" aria-label="全部折叠" onClick={() => setAllExpanded(false)}>⊟</button></span></div>
    <div className="px-2 pb-1 flex-none"><input className="input w-full !h-7 !text-[12px]" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="筛选文件或文件夹…" aria-label="筛选文件树" /></div>
    <div className="overflow-auto pb-2 flex-1 min-h-0">
      {visibleTree.map((node) => renderNode(node, 0))}
      {!doc.sources.length && <div className="px-3 py-8 text-center text-[12px] text-muted">导入文件或文件夹后，按项目结构浏览文档与页面。</div>}
      {doc.sources.length > 0 && !visibleTree.length && <div className="px-3 py-6 text-center text-[12px] text-muted">没有匹配的文件。</div>}
    </div>
  </section>
}

function OutlinePanel({ onClose }: { onClose: () => void }) {
  const { doc, cur } = useStore((s) => ({ doc: s.doc, cur: s.cur }))
  const set = useStore((s) => s.set)
  const pdfSources = useMemo(() => doc.sources.filter((source) => source.kind === 'pdf'), [doc.sources])
  const [outlines, setOutlines] = useState<Record<string, DocumentOutlineEntry[]>>({})
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    let dead = false
    if (!pdfSources.length) { setOutlines({}); setLoading(false); return }
    setLoading(true); setError('')
    void Promise.all(pdfSources.map(async (source) => [source.id, await getDocumentOutline(source.id)] as const))
      .then((entries) => { if (!dead) setOutlines(Object.fromEntries(entries)) })
      .catch((reason) => { if (!dead) setError(String((reason as Error).message ?? reason)) })
      .finally(() => { if (!dead) setLoading(false) })
    return () => { dead = true }
  }, [pdfSources])
  const renderItems = (items: DocumentOutlineEntry[], sourceId: string, depth = 0): ReactNode => items.map((item, i) => {
    const pageIndex = item.pageIndex === null ? -1 : doc.pages.findIndex((page) => page.srcId === sourceId && page.srcIndex === item.pageIndex)
    return <div key={`${sourceId}-${depth}-${i}`}>
      <button className={`outline-row ${pageIndex === cur ? 'tree-current' : ''}`} style={{ paddingLeft: 10 + depth * 14 }} title={item.title} disabled={pageIndex < 0} onClick={() => { set({ cur: pageIndex, sel: {} }); onClose() }}><span className="truncate">{item.title}</span>{pageIndex >= 0 && <span className="ml-auto text-[10px] text-muted">{item.pageIndex! + 1}</span>}</button>
      {item.children.length > 0 && renderItems(item.children, sourceId, depth + 1)}
    </div>
  })
  return <div className="flex-1 min-h-0 overflow-auto" aria-label="文档大纲">
    {!pdfSources.length && <div className="px-3 py-8 text-center text-[12px] text-muted">导入带书签目录的 PDF 后可从这里跳转章节。</div>}
    {loading && <div className="px-3 py-4 text-[12px] text-muted">读取 PDF 大纲…</div>}
    {error && <div className="px-3 py-3 text-[12px] text-danger">大纲读取失败：{error}</div>}
    {pdfSources.map((source) => <section key={source.id} className="pb-2">
      <div className="px-3 py-2 text-[11px] font-semibold text-muted truncate" title={source.name}>{source.name.split('/').pop()}</div>
      {outlines[source.id]?.length ? renderItems(outlines[source.id], source.id) : !loading && <div className="px-3 py-2 text-[11px] text-muted">此 PDF 没有可用的书签大纲。</div>}
    </section>)}
  </div>
}

/* ---------- 左栏 ---------- */
function Sidebar({ mobileOpen, onClose }: { mobileOpen: boolean; onClose: () => void }) {
  const { doc, cur, rev } = useStore((s) => ({ doc: s.doc, cur: s.cur, rev: s.rev }))
  const set = useStore((s) => s.set)
  const [drag, setDrag] = useState<number | null>(null)
  const [panel, setPanel] = useState<'files' | 'outline' | 'pages'>('files')
  const [riskSort, setRiskSort] = useState(false)
  const [onlyNeedsReview, setOnlyNeedsReview] = useState(false)
  const [onlyBookmarked, setOnlyBookmarked] = useState(false)
  const listRef = useRef<HTMLDivElement>(null)
  const [viewport, setViewport] = useState({ top: 0, height: 640 })
  const [rankingRev, setRankingRev] = useState(rev)
  useEffect(() => { const timer = setTimeout(() => setRankingRev(rev), 140); return () => clearTimeout(timer) }, [rev])
  const riskRows = useMemo(() => rankPagesForReview(doc.pages), [doc.pages, rankingRev])
  const sorted = riskSort || onlyNeedsReview
  const ranked = (sorted ? riskRows : [...riskRows].sort((a, b) => a.index - b.index))
    .filter((row) => (!onlyNeedsReview || row.score > 0 || row.page.status !== 'done') && (!onlyBookmarked || row.page.bookmarked))
  const rowPitch = 80
  const windowed = virtualWindow(ranked.length, viewport.top, viewport.height, rowPitch, 5)
  const firstVisible = windowed.start
  const lastVisible = windowed.end
  useEffect(() => {
    const el = listRef.current; if (!el) return
    const update = () => setViewport({ top: el.scrollTop, height: el.clientHeight })
    update(); const observer = new ResizeObserver(update); observer.observe(el)
    return () => observer.disconnect()
  }, [panel])
  return (
    <aside className={`mobile-page-drawer flex flex-col min-h-0 border-r border-line bg-subtle ${mobileOpen ? 'mobile-open' : ''}`} aria-label="工作区侧栏">
      <div className="sidebar-tabs" role="tablist" aria-label="工作区面板">
        {([['files', '文件'], ['outline', '大纲'], ['pages', '页面']] as const).map(([id, label]) => <button key={id} role="tab" aria-selected={panel === id} className="sidebar-tab" onClick={() => setPanel(id)}>{label}{id === 'pages' ? ` ${doc.pages.length}` : id === 'files' ? ` ${doc.sources.length}` : ''}</button>)}
      </div>
      {panel === 'files' ? <SourceTree onClose={onClose} /> : panel === 'outline' ? <OutlinePanel onClose={onClose} /> : <div className="flex-1 min-h-0 flex flex-col">
      <div className="flex items-center justify-between gap-1 px-2 h-9 text-[11px] font-semibold uppercase tracking-wide text-muted flex-none"><span>页面 · {doc.pages.length}</span><div className="flex gap-1"><button type="button" className="btn btn-ghost btn-sm !h-6 !px-1 normal-case tracking-normal" aria-pressed={riskSort} title="按风险评分排序；评分是复核优先级，不是错误概率" onClick={() => setRiskSort((v) => !v)}>{riskSort ? '原顺序' : '风险优先'}</button><button type="button" className="btn btn-ghost btn-sm !h-6 !px-1 normal-case tracking-normal" aria-pressed={onlyNeedsReview} title="隐藏已完成且无风险提示的页面" onClick={() => setOnlyNeedsReview((v) => !v)}>{onlyNeedsReview ? '显示全部' : '仅复核'}</button><button type="button" className="btn btn-ghost btn-sm !h-6 !px-1 normal-case tracking-normal" aria-pressed={onlyBookmarked} title="只显示已标记的页面" onClick={() => setOnlyBookmarked((v) => !v)}>{onlyBookmarked ? '全部书签' : '★'}</button></div></div>
      <div ref={listRef} className="flex-1 overflow-auto px-1.5 pb-2" onScroll={(e) => setViewport((v) => ({ ...v, top: e.currentTarget.scrollTop }))}>
        <div aria-hidden="true" style={{ height: windowed.top }} />
        {ranked.slice(firstVisible, lastVisible).map(({ page: p, index: i, score }) => {
          const r = p.status === 'done' ? pageRisk(p) : null
          const bad = r ? r.low + r.issues : 0
          return (
            <div key={p.id} draggable={!sorted} onDragStart={() => setDrag(i)} onDragOver={(e) => e.preventDefault()} onDrop={() => { if (!sorted && drag !== null && drag !== i) movePage(drag, i); setDrag(null) }}
              onClick={() => { set({ cur: i, sel: {} }); onClose() }} className="group flex items-center gap-2 p-1.5 rounded-md cursor-pointer mb-0.5 h-[78px]" style={{ background: i === cur ? 'var(--c-sel)' : undefined, outline: i === cur ? '1px solid var(--c-accent)' : undefined }}>
              <Thumb page={p} />
              <div className="min-w-0 flex-1 text-[12px]">
                <div className="flex items-center gap-1"><b>{i + 1}</b><button className={`page-bookmark ${p.bookmarked ? 'is-bookmarked' : ''}`} title={p.bookmarked ? '移除书签' : '添加书签'} aria-label={p.bookmarked ? '移除书签' : '添加书签'} aria-pressed={!!p.bookmarked} onClick={(event) => { event.stopPropagation(); toggleBookmark(i) }}>★</button>{sorted && p.status === 'done' && <span className="mono text-attention" title="复核优先级评分，不是错误概率">R{score}</span>}
                  {p.status === 'running' && <span className="text-accent">识别中…</span>}
                  {p.status === 'error' && <span className="text-danger">失败</span>}
                  {p.status === 'idle' && <span className="text-muted">待识别</span>}
                  {r && bad > 0 && <span className="text-attention flex items-center gap-0.5"><Icon n="warn" s={11} />{bad}</span>}
                  {r && bad === 0 && <span className="text-success"><Icon n="check" s={12} /></span>}
                </div>
                <div className="text-muted text-[11px] truncate">{p.blank ? '空白页' : p.source === 'textlayer' && p.status === 'done' ? '文字层' : p.source === 'mixed' ? '混合页' : p.status === 'done' ? 'OCR' : doc.sources.find((s) => s.id === p.srcId)?.name}</div>
              </div>
              {!sorted && <div className="hidden group-hover:flex flex-col gap-0.5">
                <button className="btn btn-ghost btn-sm !h-5 !px-1" title="上移" onClick={(e) => { e.stopPropagation(); movePage(i, i - 1) }}><Icon n="up" s={11} /></button>
                <button className="btn btn-ghost btn-sm !h-5 !px-1" title="下移" onClick={(e) => { e.stopPropagation(); movePage(i, i + 1) }}><Icon n="down" s={11} /></button>
              </div>}
              <div className="hidden group-hover:flex flex-col gap-0.5">
                <button className="btn btn-ghost btn-sm !h-5 !px-1" title="旋转" onClick={(e) => { e.stopPropagation(); void rotatePage(i, 1) }}><Icon n="rotate" s={11} /></button>
                <button className="btn btn-ghost btn-sm !h-5 !px-1 btn-danger" title="删除" onClick={(e) => { e.stopPropagation(); deletePage(i) }}><Icon n="trash" s={11} /></button>
              </div>
            </div>
          )
        })}
        <div aria-hidden="true" style={{ height: windowed.bottom }} />
        {(onlyNeedsReview || onlyBookmarked) && ranked.length === 0 && <div className="px-3 py-8 text-center text-[12px] text-muted">{onlyBookmarked ? '还没有书签页面。点击页面旁的星标即可收藏。' : '没有待复核页面，识别状态良好。'}</div>}
      </div>
      </div>}
      <div className="p-2 border-t border-line flex gap-1 flex-none">
        <button className="btn flex-1 justify-center" onClick={() => pickFiles()}><Icon n="plus" />导入</button>
        <button className="btn" title="导入文件夹" onClick={() => pickFiles(true)}><Icon n="layers" /></button>
      </div>
    </aside>
  )
}

/* ---------- 右栏 ---------- */
function Inspector() {
  const { settings, doc, cur, rev } = useStore((s) => ({ settings: s.settings, doc: s.doc, cur: s.cur, rev: s.rev }))
  const set = useStore((s) => s.set)
  const page = doc.pages[cur]
  const st = settings
  void rev
  const risk = page && page.status === 'done' ? pageRisk(page) : null
  const plain = useMemo(() => page?.status === 'done' ? allLines(page).map(lineText).join('\n') : '', [page, rev])
  const plainChars = useMemo(() => Array.from(plain.replace(/\s/g, '')).length, [plain])
  const plainLines = useMemo(() => plain ? plain.split('\n').length : 0, [plain])
  const suspiciousTokens = useMemo(() => Array.from(new Set(plain.match(/\b\w*\d[OlI]\w*\b|\b\w*[OlI]\d\w*\b/g) || [])).slice(0, 10), [plain])
  const formulas = useMemo(() => page?.status === 'done' ? pageFormulaLines(allLines(page)) : [], [page, rev])
  return (
    <aside className="min-h-0 overflow-auto border-l border-line bg-subtle p-3" aria-label="检查器">
      {plain.trim() && <Group title="当前页 · 校对摘要"><div className="p-2 text-sm">{plainChars} 字符 · {plainLines} 行
      <button className="btn ml-2" onClick={async()=>{try{await navigator.clipboard.writeText(plain);toast('已复制当前页文字','ok')}catch{toast('复制失败，请手动选择文字','err')}}}>复制本页</button>
      {suspiciousTokens.map(s=><div key={s} className="text-xs mt-2 break-all">核对字母与数字：{s}</div>)}</div></Group>}
      <Group title="识别">
        <Row label="模式"><Seg value={st.mode} onChange={(v) => saveSettings({ mode: v })} items={[['fast', '快速'], ['precise', '精准']]} /></Row>
        <Row label="语言"><select className="input" value={st.lang} onChange={(e) => saveSettings({ lang: e.target.value as typeof st.lang })}><option value="auto">中英混排</option><option value="zh">中文为主</option><option value="en">英文为主</option></select></Row>
        <Row label="双引擎复核" hint={`引擎 ${st.engineB} · 仅可疑行触发`}><Switch on={st.useB} set={(v) => saveSettings({ useB: v })} label="双引擎" /></Row>
        <Row label="多视图推理 + ROVER"><Switch on={st.views} set={(v) => saveSettings({ views: v })} label="多视图" /></Row>
        <Row label={`复核阈值 τ ${st.tau.toFixed(2)}`}><input type="range" min={0.7} max={0.99} step={0.01} value={st.tau} onChange={(e) => saveSettings({ tau: +e.target.value })} /></Row>
        <Row label="自适应策略" hint="Loop C：老虎机选择预处理组合"><Switch on={st.adaptive} set={(v) => saveSettings({ adaptive: v })} label="自适应策略" /></Row>
        <Row label="强制 OCR" hint="忽略 PDF 原生文字层"><Switch on={st.forceOcr} set={(v) => saveSettings({ forceOcr: v })} label="强制 OCR" /></Row>
      </Group>
      <Group title="预处理">
        {([['orient', '方向判定'], ['deskew', '去倾斜 0.05°'], ['bgNorm', '去底色/阴影'], ['stamp', '红章分离'], ['lines', '表格线去除'], ['watermark', '水印抑制'], ['showThrough', '透字消除'], ['denoise', '去噪'], ['smartSharp', '模糊字智能锐化']] as const).map(([k, l]) => (
          <Row key={k} label={l}><Switch on={st.pre[k]} set={(v) => saveSettings({ pre: { ...st.pre, [k]: v } })} label={l} /></Row>
        ))}
      </Group>
      {formulas.length > 0 && <Group title={`公式识别 · LaTeX / KaTeX (${formulas.length})`}>
        <div className="p-2 space-y-2">
          <p className="text-[11px] text-muted">公式转写为 LaTeX 源码并即时预览。图像 OCR 为自动推测，导出前请核对上下标、分数与运算符。</p>
          {formulas.slice(0, 8).map(({ line, latex }) => <div key={line.id} className="rounded border border-line p-2 space-y-1">
            <button className="w-full text-left text-[11px] text-muted truncate" title="在校对视图定位公式" onClick={() => set({ sel: { lineId: line.id }, view: 'proof' })}>{lineText(line)}</button>
            <Suspense fallback={<div className="text-muted text-xs">公式预览加载中…</div>}><LazyMathRenderer latex={latex.slice(1, -1)} /></Suspense>
            <div className="flex items-start gap-1"><code className="mono break-all flex-1">{latex}</code><button className="btn btn-sm" title="复制 LaTeX" onClick={() => { void navigator.clipboard?.writeText(latex).then(() => toast('LaTeX 已复制', 'ok')).catch(() => toast('复制失败，请手动选择公式源码', 'err')) }}>复制</button></div>
          </div>)}
          {formulas.length > 8 && <div className="text-[11px] text-muted">另有 {formulas.length - 8} 条公式未展开</div>}
        </div>
      </Group>}
      <Group title="本页风险" right={page?.status === 'done' && <button className="btn btn-ghost btn-sm !h-5" onClick={() => revertAll(page.id)}>还原修正</button>}>
        {!page || !risk ? <div className="row text-muted">{page ? '尚未识别' : '—'}</div> : <>
          <Row label="低置信字符"><Tag c={risk.low ? 'attention' : 'success'}>{risk.low}</Tag></Row>
          <Row label="自动修正"><Tag c={risk.fixes ? 'accent' : 'muted'}>{risk.fixes}</Tag></Row>
          <Row label="字段校验失败"><Tag c={risk.issues ? 'danger' : 'success'}>{risk.issues}</Tag></Row>
          <Row label="总字符 / 行"><span className="mono">{risk.chars} / {page.stats?.lines ?? '—'}</span></Row>
        </>}
      </Group>
      {page?.status === 'done' && page.issues.length > 0 && (
        <Group title="关键字段">
          {page.issues.map((i, k) => (
            <div key={k} className="row !items-start text-[12px]"><div className="min-w-0"><div><b>{i.kind}</b> <span className="mono break-all">{i.text}</span></div><div className={i.ok ? 'text-success' : 'text-danger'}>{i.msg}</div>{i.suggestions?.map((s, j) => <div key={j} className="text-muted">候选：{s}</div>)}</div>{i.lineId && <button className="btn btn-sm" onClick={() => set({ sel: { lineId: i.lineId }, view: 'proof' })}>定位</button>}</div>
          ))}
        </Group>
      )}
      {page?.stats && (
        <Group title="本页信息">
          <Row label="类型"><span className="text-right">{page.pageKind}</span></Row>
          <Row label="耗时"><span className="mono">{(page.stats.ms / 1000).toFixed(2)}s</span></Row>
          <Row label="级联复核行"><span className="mono">{page.stats.cascade}</span></Row>
          <Row label="倾斜校正"><span className="mono">{(page.skew ?? 0).toFixed(2)}°</span></Row>
          {page.stats.arm && <Row label="策略臂"><span>{page.stats.arm}</span></Row>}
        </Group>
      )}
    </aside>
  )
}

/* ---------- 空状态 ---------- */
function Empty() {
  const canResume = useStore((s) => s.canResume)
  return (
    <div className="h-full flex items-center justify-center p-8">
      <div className="max-w-[560px] text-center">
        <div className="mx-auto w-16 h-16 rounded-2xl border border-line bg-subtle shadow-sm flex items-center justify-center text-accent mb-4"><Icon n="file" s={28} /></div>
        <h1 className="text-[26px] font-semibold mb-2">拖入扫描件、照片或 PDF</h1>
        <p className="text-muted mb-5">纯本地识别，文字、空格、缩进、段落、表格尽量一次到位；<br />有原生文字层的 PDF 不做 OCR，从根上避免重复字符。</p>
        <div className="flex gap-2 justify-center flex-wrap mb-6">
          <button className="btn btn-primary" onClick={() => pickFiles()}><Icon n="plus" />选择文件</button>
          <button className="btn" onClick={() => pickFiles(true)}>选择文件夹</button>
          <button className="btn" onClick={() => void loadSample()}>载入示例测试页</button>
          {canResume && <button className="btn" onClick={() => void resume()}>恢复上次会话</button>}
          {canResume && <button className="btn btn-ghost" onClick={() => void clearSession()}>丢弃</button>}
        </div>
        <div className="grid grid-cols-2 gap-2 text-left text-[12px]">
          {[['PDF · JPG/PNG/TIFF/HEIC/WebP · DOCX', '多格式与批量导入'], ['双引擎 + 级联 + ROVER', '可疑行自动复核'], ['几何防重复 / 汉字受限仲裁', '每次修正可见可撤销'], ['可搜索 PDF / DOCX / XLSX / JSON', '校对后的结果才是最终来源']].map(([a, b]) => <div key={a} className="border border-line rounded-md p-2.5 bg-subtle"><div className="font-medium">{a}</div><div className="text-muted">{b}</div></div>)}
        </div>
        <p className="text-[11px] text-muted mt-4">首次识别需下载约 33 MB 的开源 PP-OCR 模型（SHA-256 校验），之后离线可用。<kbd className="kbd">⌘K</kbd> 打开命令面板。</p>
      </div>
    </div>
  )
}

/* ---------- 顶栏 / 状态栏 ---------- */
function Toolbar({ onTogglePages }: { onTogglePages: () => void }) {
  const { doc, view, running, progress, settings, dl, importing } = useStore((s) => ({ doc: s.doc, view: s.view, running: s.running, progress: s.progress, settings: s.settings, dl: s.dl, importing: s.importing }))
  const dling = Object.entries(dl).find(([, v]) => v.l > 0 && v.l < v.total)
  const set = useStore((s) => s.set)
  const done = doc.pages.filter((p) => p.status === 'done').length
  const failed = doc.pages.map((p, i) => p.status === 'error' ? i : -1).filter((i) => i >= 0)
  const [systemDark, setSystemDark] = useState(() => typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches)
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const update = (event: MediaQueryListEvent) => setSystemDark(event.matches)
    setSystemDark(media.matches); media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])
  const dark = settings.theme === 'dark' || (settings.theme === 'auto' && systemDark)
  return (
    <header className="glass border-b border-line flex items-center gap-3 px-3 h-11 relative z-10" style={{ gridColumn: '1 / -1' }}>
      <div className="flex gap-1.5 mr-1" aria-hidden><i className="w-3 h-3 rounded-full" style={{ background: '#ff5f57' }} /><i className="w-3 h-3 rounded-full" style={{ background: '#febc2e' }} /><i className="w-3 h-3 rounded-full" style={{ background: '#28c840' }} /></div>
      <button className="btn mobile-page-toggle" title="页面列表" aria-label="打开页面列表" onClick={onTogglePages}><Icon n="layers" /></button>
      <div className="min-w-0 flex items-baseline gap-2"><span className="font-semibold truncate max-w-[260px]">{doc.name}</span>{(doc.pages.length > 0 || dling || importing) && <span className="text-muted text-[12px] whitespace-nowrap" aria-live="polite">· 已识别 {done}/{doc.pages.length}{importing ? ` · 导入 ${importing.done}/${importing.total} · ${importing.current}` : dling ? ` · 下载 ${dling[0]} ${Math.round((dling[1].l / dling[1].total) * 100)}%` : running ? ` · ${progress.stage} ${Math.round(progress.frac * 100)}%` : ''}</span>}</div>
      <div className="flex-1 flex justify-center"><Seg value={view} onChange={(v) => set({ view: v })} items={[['view', '查看'], ['proof', '校对'], ['compare', '对比']]} /></div>
      <button className="btn btn-ghost toolbar-command" onClick={() => set({ sheet: 'cmd' })} aria-label="命令面板"><Icon n="cmd" />命令 <span className="kbd">⌘K</span></button>
      {running
        ? <button className="btn btn-danger toolbar-run" onClick={cancelRun} aria-label="停止识别"><Icon n="stop" />停止</button>
        : <button className="btn btn-primary toolbar-run" disabled={!doc.pages.length || !!importing} onClick={() => { const pend = doc.pages.map((p, i) => (p.status !== 'done' ? i : -1)).filter((i) => i >= 0); void runOcr(pend.length ? pend : doc.pages.map((_, i) => i)) }} aria-label="识别页面"><Icon n="play" />识别</button>}
      {!running && failed.length > 0 && <button className="btn btn-danger toolbar-retry" title="仅重新识别失败页面" aria-label={`重试失败页面 ${failed.length} 页`} onClick={() => void runOcr(failed)}><Icon n="warn" />重试 {failed.length}</button>}
      <button className="btn toolbar-export" disabled={!doc.pages.length} onClick={() => set({ sheet: 'export' })}><Icon n="download" />导出</button>
      <button className="btn btn-ghost !px-1.5" aria-label={dark ? '切换到浅色主题' : '切换到深色主题'} title={dark ? '切换到浅色主题' : '切换到深色主题'} aria-pressed={dark} onClick={toggleTheme}><Icon n={dark ? 'sun' : 'moon'} /></button>
      <button className="btn btn-ghost !px-1.5" aria-label="设置" onClick={() => set({ sheet: 'settings' })}><Icon n="gear" /></button>
    </header>
  )
}
function StatusBar() {
  const { engine, settings, doc, cur, net, models, rev } = useStore((s) => ({ engine: s.engine, settings: s.settings, doc: s.doc, cur: s.cur, net: s.net, models: s.models, rev: s.rev }))
  const set = useStore((s) => s.set)
  void rev
  const p = doc.pages[cur]
  const ext = net.filter((n) => n.ok).length
  const ready = Object.entries(models).filter(([, v]) => v === 'ready').map(([k]) => k)
  return (
    <footer className="flex items-center gap-4 px-3 h-[22px] border-t border-line bg-subtle text-[11px] text-muted" style={{ gridColumn: '1 / -1' }}>
      <span className="flex items-center gap-1"><i className="w-2 h-2 rounded-full" style={{ background: engine.ready ? 'var(--c-success)' : 'var(--c-border)' }} />{engine.ready ? (engine.backend === 'webgpu' ? 'WebGPU' : 'WASM') : '引擎未启动'}{engine.ready && ` · ${engine.mode === 'worker' ? 'Worker' : '主线程'}`}</span>
      <span>{settings.mode === 'precise' ? '精准' : '快速'}模型 · PP-OCRv4{ready.includes('B') ? ' + v3' : ''}{ready.includes('C') ? ' + v5' : ''}</span>
      {p?.stats && <span>本页 {(p.stats.ms / 1000).toFixed(2)}s</span>}
      <span className="ml-auto cursor-pointer flex items-center gap-1" onClick={() => set({ sheet: 'privacy' })}><Icon n="lock" s={11} />{ext === 0 ? '无网络连接' : `模型下载 ${ext} 次（用户触发）· 文档外联 0`}</span>
    </footer>
  )
}

/* ---------- App ---------- */
export default function App() {
  const { doc, settings, toasts, sheet } = useStore((s) => ({ doc: s.doc, settings: s.settings, toasts: s.toasts, sheet: s.sheet }))
  const set = useStore((s) => s.set)
  const [over, setOver] = useState(false)
  const [mobilePages, setMobilePages] = useState(false)
  useEffect(() => { wire(); if ('serviceWorker' in navigator && import.meta.env.PROD) navigator.serviceWorker.register('./sw.js').catch(() => {}) }, [])
  useLayoutEffect(() => { const root = document.documentElement; if (settings.theme === 'auto') delete root.dataset.theme; else root.dataset.theme = settings.theme }, [settings.theme])
  const onKey = useCallback((e: KeyboardEvent) => {
    const mod = e.metaKey || e.ctrlKey, s = useStore.getState()
    const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement).tagName)
    if (e.key === 'Escape' && mobilePages) { setMobilePages(false); return }
    if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); set({ sheet: s.sheet === 'cmd' ? null : 'cmd' }) }
    else if (mod && e.key.toLowerCase() === 'o') { e.preventDefault(); pickFiles() }
    else if (mod && e.key.toLowerCase() === 'e') { e.preventDefault(); set({ sheet: 'export' }) }
    else if (mod && e.key.toLowerCase() === 'f') { e.preventDefault(); set({ sheet: 'find' }) }
    else if (mod && e.key.toLowerCase() === 'r') { e.preventDefault(); void runOcr(s.doc.pages.map((_, i) => i)) }
    else if (mod && e.key.toLowerCase() === 'z' && !typing) { e.preventDefault(); e.shiftKey ? redo() : undo() }
    else if (mod && ['1', '2', '3'].includes(e.key)) { e.preventDefault(); set({ view: (['view', 'proof', 'compare'] as const)[+e.key - 1] }) }
    else if (!mod && !typing && s.view !== 'proof' && (e.key === 'ArrowRight' || e.key === 'PageDown')) set({ cur: Math.min(s.doc.pages.length - 1, s.cur + 1), sel: {} })
    else if (!mod && !typing && s.view !== 'proof' && (e.key === 'ArrowLeft' || e.key === 'PageUp')) set({ cur: Math.max(0, s.cur - 1), sel: {} })
    else if (!mod && !typing && (e.key === '[' || e.key === ']')) set({ cur: Math.max(0, Math.min(s.doc.pages.length - 1, s.cur + (e.key === ']' ? 1 : -1))), sel: {} })
  }, [set, mobilePages])
  useEffect(() => { window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey) }, [onKey])
  return (
    <div className="h-full grid ocr-shell" style={{ gridTemplateRows: '44px minmax(0,1fr) 22px', gridTemplateColumns: 'clamp(210px, 17vw, 276px) minmax(0,1fr) clamp(280px, 23vw, 360px)' }}
      onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={(e) => { if (e.currentTarget === e.target) setOver(false) }}
      onDrop={async (e) => { e.preventDefault(); setOver(false); try { await addFiles(await collectDropped(e.dataTransfer)) } catch (error) { toast(`读取拖入文件失败：${String((error as Error).message ?? error)}`, 'err') } }}>
      <Toolbar onTogglePages={() => setMobilePages((v) => !v)} />
      {mobilePages && <button className="mobile-page-backdrop" aria-label="关闭页面列表" onClick={() => setMobilePages(false)} />}
      <Sidebar mobileOpen={mobilePages} onClose={() => setMobilePages(false)} />
      <main className="min-h-0 min-w-0 relative"><Suspense fallback={<div className="h-full grid place-items-center text-muted">正在载入工作区…</div>}>{doc.pages.length ? <LazyViewer /> : <Empty />}</Suspense></main>
      <Inspector />
      <StatusBar />
      {sheet && <Suspense fallback={null}><LazySheets /></Suspense>}
      {over && <div className="fixed inset-0 z-50 flex items-center justify-center pointer-events-none fade-in" style={{ background: 'rgba(9,105,218,.12)', border: '3px dashed var(--c-accent)' }}><div className="glass border border-line rounded-xl px-6 py-4 text-[15px]">松开以导入文件或文件夹</div></div>}
      <div className="fixed bottom-8 left-1/2 -translate-x-1/2 z-[60] flex flex-col gap-2 items-center">
        {toasts.map((t) => <div key={t.id} className="sheet-in glass border rounded-lg px-3 py-1.5 text-[13px]" style={{ borderColor: t.kind === 'err' ? 'var(--c-danger)' : t.kind === 'ok' ? 'var(--c-success)' : 'var(--c-border)', boxShadow: '0 6px 20px var(--c-shadow)' }}>{t.msg}</div>)}
      </div>
    </div>
  )
}
void fmtBytes
