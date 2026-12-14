import { useEffect, useMemo, useRef, useState } from 'react'
import { scanLine, RULES } from '../core/fields'
import { confGroups } from '../core/lexicon'
import { allLines, lineText } from '../core/types'
import { isTransferActive } from '../core/progress'
import { unitTests, Metrics } from '../lib/bench'
import type { ExportOpts } from '../lib/exporters'
import { saveBlob } from '../lib/download'
import { cacheModelFile, CATALOG, deleteModel, PACKS } from '../lib/models'
import type { ModelDef } from '../lib/models'
import { pickFiles } from '../lib/filePicker'
import {
  ARMS, autoCropPage, commitLearning, deletePage, detectBlankPages, downloadOnly, downloadPack, findMatches, newDoc, redactDoc, refreshModels, replaceAll, resume,
  revertAll, rollbackPatch, rotatePage, runBenchmark, runOcr, saveLearn, saveSettings, toast, useStore, undo, loadModels, idsForMode,
} from '../lib/store'
import { Group, Icon, Row, Seg, Sheet, Switch, Tag, fmtBytes, pct } from './ui'

/* ---------------- 导出 ---------------- */
type Fmt = 'pdf' | 'docx' | 'txt' | 'md' | 'json' | 'xlsx' | 'csv'
const FMTS: [Fmt, string, string][] = [
  ['pdf', '可搜索 PDF', '图像 + 隐形文字层（Tr 3），选中/复制/搜索与图像字形对齐'], ['docx', 'Word DOCX', '段落缩进/对齐用属性表达，不用空格排版；表格含合并单元格'],
  ['txt', 'TXT', '保留段落与表格（制表符分隔）'], ['md', 'Markdown', '标题、列表、管道表格'], ['json', 'JSON', '每字框、置信度、候选、来源与修正记录'],
  ['xlsx', 'Excel XLSX', '表格导出，跨页表格自动拼接'], ['csv', 'CSV', '表格导出（UTF-8 BOM）'],
]
function parseRange(s: string, n: number): number[] {
  const out = new Set<number>()
  for (const part of s.split(/[,，\s]+/).filter(Boolean)) {
    const m = part.match(/^(\d+)(?:-(\d+))?$/); if (!m) continue
    const a = +m[1], b = m[2] ? +m[2] : a
    for (let i = Math.max(1, a); i <= Math.min(n, b); i++) out.add(i - 1)
  }
  return [...out].sort((a, b) => a - b)
}
function ExportSheet({ close }: { close: () => void }) {
  const { doc, cur, settings } = useStore((s) => ({ doc: s.doc, cur: s.cur, settings: s.settings }))
  const [fmt, setFmt] = useState<Fmt>('pdf'), [scope, setScope] = useState<'all' | 'cur' | 'custom'>('all'), [range, setRange] = useState(''), [busy, setBusy] = useState(''), [res, setRes] = useState('')
  const [scale, setScale] = useState(settings.exportScale), [q, setQ] = useState(settings.jpegQuality), [drop, setDrop] = useState(settings.dropHeaders)
  const idx = scope === 'all' ? doc.pages.map((_, i) => i) : scope === 'cur' ? [cur] : parseRange(range, doc.pages.length)
  const undone = idx.filter((i) => doc.pages[i].status !== 'done').length
  const run = async () => {
    if (!idx.length) { toast('页范围为空', 'err'); return }
    setBusy('生成中…'); setRes('')
    try {
      const o: ExportOpts = { pages: idx.map((i) => doc.pages[i]), dropHeaders: drop, dpi: settings.exportDpi, quality: q, scale, name: doc.name }
      const base = doc.name.replace(/\.[^.]+$/, '')
      const exporters = await import('../lib/exporters')
      let blob: Blob
      if (fmt === 'pdf') blob = await exporters.toPdf(o, (f) => setBusy(`生成 PDF ${Math.round(f * 100)}%`))
      else if (fmt === 'docx') blob = await exporters.toDocx(o)
      else if (fmt === 'xlsx') blob = await exporters.toXlsx(o)
      else if (fmt === 'txt') blob = new Blob([exporters.toTxt(o)], { type: 'text/plain;charset=utf-8' })
      else if (fmt === 'md') blob = new Blob([exporters.toMarkdown(o)], { type: 'text/markdown;charset=utf-8' })
      else if (fmt === 'csv') blob = new Blob([exporters.toCsv(o)], { type: 'text/csv;charset=utf-8' })
      else blob = new Blob([exporters.toJson(o)], { type: 'application/json' })
      saveBlob(blob, `${base}.${fmt === 'md' ? 'md' : fmt}`)
      setRes(`已导出 ${idx.length} 页 · ${fmtBytes(blob.size)}`)
    } catch (e) { toast('导出失败：' + (e as Error).message, 'err') } finally { setBusy('') }
  }
  return (
    <Sheet title="导出" onClose={close}>
      <Group title="格式">{FMTS.map(([k, n, d]) => <label key={k} className="row cursor-pointer"><div><div className="font-medium">{n}</div><div className="text-[11px] text-muted">{d}</div></div><input type="radio" name="fmt" checked={fmt === k} onChange={() => setFmt(k)} /></label>)}</Group>
      <Group title="页范围">
        <Row label="范围"><Seg value={scope} onChange={setScope} items={[['all', `全部 ${doc.pages.length}`], ['cur', '当前页'], ['custom', '自定义']]} /></Row>
        {scope === 'custom' && <Row label="页码（拆分导出）" hint="例：1-3,5,8-10"><input className="input w-40" value={range} onChange={(e) => setRange(e.target.value)} placeholder="1-3,5" /></Row>}
      </Group>
      <Group title="选项">
        <Row label="丢弃页眉页脚" hint="依据跨页重复文本识别"><Switch on={drop} set={setDrop} label="丢弃页眉页脚" /></Row>
        {fmt === 'pdf' && <>
          <Row label="图像体积压缩" hint="重采样页面图像；OCR 文字层不受影响"><input type="range" min={0.4} max={1} step={0.05} value={scale} onChange={(e) => setScale(+e.target.value)} /><span className="mono w-10 text-right">{Math.round(scale * 100)}%</span></Row>
          <Row label="JPEG 质量"><input type="range" min={0.4} max={0.95} step={0.05} value={q} onChange={(e) => setQ(+e.target.value)} /><span className="mono w-10 text-right">{Math.round(q * 100)}</span></Row>
        </>}
      </Group>
      {undone > 0 && <div className="text-attention text-[12px] mb-2 flex items-center gap-1"><Icon n="warn" s={14} />所选页中有 {undone} 页尚未识别，将只导出图像/空白文字。</div>}
      <div className="flex items-center gap-3"><button className="btn btn-primary" disabled={!!busy} onClick={run}><Icon n="download" />{busy || '导出'}</button><span className="text-muted text-[12px]">{res}</span></div>
    </Sheet>
  )
}

/* ---------------- 模型管理 ---------------- */
function chooseLocalModel(model: ModelDef) {
  const input = document.createElement('input')
  input.type = 'file'; input.accept = '.onnx,.wasm,application/octet-stream'
  input.onchange = async () => {
    const file = input.files?.[0]
    if (!file) return
    try {
      await cacheModelFile(model, file)
      const state = useStore.getState()
      state.set({ models: { ...state.models, [model.id]: 'cached' }, dl: { ...state.dl, [model.id]: { l: model.size, total: model.size, note: '本地文件导入 · SHA-256 ✓' } } })
      toast(`${model.name} 已校验并保存到本地缓存`, 'ok')
    } catch (error) { toast(`模型导入失败：${String((error as Error).message ?? error)}`, 'err') }
  }
  input.click()
}
function ModelsSheet({ close }: { close: () => void }) {
  const { models, dl, settings, engine } = useStore((s) => ({ models: s.models, dl: s.dl, settings: s.settings, engine: s.engine }))
  const [busy, setBusy] = useState(false), [activePack, setActivePack] = useState<'fast' | 'precise' | 'pro' | null>(null)
  const pack = async (id: 'fast' | 'precise' | 'pro') => {
    if (busy) return
    setBusy(true); setActivePack(id)
    try { await downloadPack(id) } finally { setBusy(false); setActivePack(null) }
  }
  const selfTest = () => {
    useStore.getState().set({ sheet: 'bench' })
    window.setTimeout(() => void runBenchmark(), 0)
  }
  const idsInPack = PACKS.find((p) => p.id === activePack)?.ids ?? []
  const activeModelId = idsInPack.find((id) => (dl[id]?.l ?? 0) < (dl[id]?.total ?? CATALOG.find((m) => m.id === id)!.size))
  const activeDownload = activeModelId ? [activeModelId, dl[activeModelId]] as const : null
  const packBytes = idsInPack.reduce((sum, id) => sum + (dl[id]?.l ?? 0), 0)
  const packTotal = idsInPack.reduce((sum, id) => sum + CATALOG.find((m) => m.id === id)!.size, 0)
  const packProgress = activePack ? Math.max(0, Math.min(100, Math.round(packBytes / packTotal * 100))) : null
  return (
    <Sheet title="模型管理 · 离线包" onClose={close} wide>
      <div className="flex gap-2 mb-3 flex-wrap">
        {PACKS.map((p) => {
          const sz = p.ids.reduce((a, id) => a + CATALOG.find((m) => m.id === id)!.size, 0)
          const selected = p.id === (settings.mode === 'fast' ? 'fast' : settings.engineB === 'C' ? 'pro' : 'precise')
          return <button key={p.id} type="button" className={`btn ${selected ? 'btn-primary' : ''}`} disabled={busy} aria-pressed={selected} onClick={() => void pack(p.id)}><Icon n="download" />{p.name} · {fmtBytes(sz)}{selected ? ' · 当前' : ''}</button>
        })}
        <button className="btn" type="button" disabled={busy} onClick={() => void refreshModels()}>刷新状态</button>
        <button className="btn btn-primary" type="button" disabled={busy} onClick={selfTest}><Icon n="play" />下载并测试识别</button>
      </div>
      {busy && <div className="mb-3 rounded-md border border-line bg-subtle p-2 text-[12px]" role="status" aria-live="polite">
        <div className="flex justify-between gap-2"><span>{activeDownload ? `下载 ${activeDownload[0]} · ${activeDownload[1].note}` : '正在初始化推理引擎 / 校验模型'}</span><b>{packProgress === null ? '…' : `${packProgress}%`}</b></div>
        <div className="h-1.5 mt-1 bg-line rounded"><div className="h-1.5 bg-accent rounded transition-[width] duration-200" style={{ width: `${packProgress ?? 4}%` }} /></div>
      </div>}
      <Group title="推理后端">
        <Row label="执行后端" hint={`当前：${engine.ready ? engine.backend : '未初始化'} · ${engine.mode === 'worker' ? 'Worker 线程' : engine.mode === 'main' ? '主线程' : '—'}。WebGPU 为实验性，失败自动回退 WASM`}><Seg value={settings.backend} onChange={(v) => saveSettings({ backend: v })} items={[['wasm', 'WASM (SIMD)'], ['webgpu', 'WebGPU']]} /></Row>
        <Row label="引擎 B（复核）" hint="B = PP-OCRv3（快）；C = PP-OCRv5 server（最准但慢，需专业包）"><Seg value={settings.engineB} onChange={(v) => saveSettings({ engineB: v })} items={[['B', 'B · v3'], ['C', 'C · v5']]} /></Row>
      </Group>
      <Group title="模型文件（SHA-256 校验，存于浏览器 Cache Storage）">
        {CATALOG.map((m) => {
          const st = models[m.id] ?? 'none', d = dl[m.id]
          const downloading = isTransferActive(d)
          const failed = !!d?.note.includes('失败')
          return (
            <div key={m.id} className="row !items-start">
              <div className="min-w-0">
                <div className="font-medium flex items-center gap-2">{m.name}{st === 'ready' ? <Tag c="success">已加载</Tag> : st === 'cached' ? <Tag c="accent">已下载 · 可切换</Tag> : failed ? <Tag c="danger">下载失败 · 可重试</Tag> : downloading ? <Tag c="attention">下载中</Tag> : <Tag>未下载</Tag>}</div>
                <div className="text-[11px] text-muted">{m.desc} · {fmtBytes(m.size)}</div>
                {failed && <div className="text-[11px] text-danger break-words">{d?.note}</div>}
                <div className="mono text-[10px] text-muted truncate" title={m.sha256}>sha256 {m.sha256.slice(0, 20)}…</div>
                {d && downloading && <div className="mt-1.5"><div className="flex justify-between text-[10px] text-muted"><span>{d.note}</span><span>{Math.max(0, Math.min(100, Math.round((d.l / d.total) * 100)))}%</span></div><div className="h-1 mt-0.5 bg-line rounded"><div className="h-1 bg-accent rounded transition-[width] duration-200" style={{ width: `${Math.max(0, Math.min(100, (d.l / d.total) * 100))}%` }} /></div></div>}
              </div>
              <div className="flex gap-1 flex-none">
                {st === 'none' && <button type="button" className="btn btn-sm" disabled={downloading} onClick={() => void downloadOnly(m.id)}>{downloading ? '下载中…' : failed ? '重试下载' : '下载'}</button>}
                {st !== 'ready' && <button type="button" className="btn btn-sm" onClick={() => chooseLocalModel(m)}>导入本地</button>}
                {st !== 'none' && <button className="btn btn-sm btn-danger" onClick={async () => {
                  await deleteModel(m)
                  const current = useStore.getState()
                  current.set({ models: { ...current.models, [m.id]: st === 'ready' ? 'ready' : 'none' }, dl: { ...current.dl, [m.id]: { l: 0, total: m.size, note: '缓存已删除' } } })
                  toast(st === 'ready' ? '已删除本地缓存；当前会话仍在内存中可继续使用' : '已删除模型缓存', 'info')
                  void refreshModels()
                }}>删除缓存</button>}
              </div>
            </div>
          )
        })}
      </Group>
      <p className="text-[12px] text-muted">模型来自开源 PP-OCR ONNX 转换版。网络下载受阻时，可用“导入本地”载入相同版本的 ONNX/WASM 文件；系统会先做 SHA-256 校验后才缓存。模型缓存后可离线识别；网络面板可查看请求失败原因。</p>
    </Sheet>
  )
}

/* ---------------- 设置 ---------------- */
function SettingsSheet({ close }: { close: () => void }) {
  const s = useStore((x) => x.settings)
  return (
    <Sheet title="设置" onClose={close}>
      <Group title="外观与显示">
        <Row label="主题"><Seg value={s.theme} onChange={(v) => { saveSettings({ theme: v }) }} items={[['auto', '跟随系统'], ['light', '浅色'], ['dark', '深色']]} /></Row>
        <Row label="显示空白符" hint="· 空格　□ 全角空格　→ 制表符　¶ 换行"><Switch on={s.showWs} set={(v) => saveSettings({ showWs: v })} label="显示空白符" /></Row>
      </Group>
      <Group title="空格与格式（F13）">
        <Row label="中英之间" hint="保真：按原稿间距；规范：统一加一个空格"><Seg value={s.spaceMode} onChange={(v) => saveSettings({ spaceMode: v })} items={[['fidelity', '保真'], ['normalize', '规范']]} /></Row>
        <Row label="字距排版标题（如 目 录）" hint="CJK 之间默认永不加空格"><Seg value={s.spacedTitle} onChange={(v) => saveSettings({ spacedTitle: v })} items={[['merge', '合并'], ['keep', '保留']]} /></Row>
        <Row label="LM 权重 λ" hint="上限 0.4；语言模型只做裁判"><input type="range" min={0} max={0.4} step={0.05} value={s.lambda} onChange={(e) => saveSettings({ lambda: +e.target.value })} /><span className="mono w-8">{s.lambda.toFixed(2)}</span></Row>
        <Row label="替换增益门槛 δ"><input type="range" min={0.1} max={1.5} step={0.05} value={s.delta} onChange={(e) => saveSettings({ delta: +e.target.value })} /><span className="mono w-8">{s.delta.toFixed(2)}</span></Row>
      </Group>
      <Group title="导出默认值"><Row label="丢弃页眉页脚"><Switch on={s.dropHeaders} set={(v) => saveSettings({ dropHeaders: v })} label="丢弃页眉页脚" /></Row></Group>
      <div className="flex gap-2"><button className="btn" onClick={() => { void newDoc(); close() }}>新建空文档</button></div>
    </Sheet>
  )
}

/* ---------------- 基准 ---------------- */
const GATES: [keyof Metrics, string, (v: number) => boolean, (v: number) => string][] = [
  ['cer', 'CER 字符错误率', (v) => v <= 0.01, (v) => pct(v)], ['dup', 'DupErr 重复字符错误数（目标 0）', (v) => v === 0, (v) => String(v)],
  ['spaceF1', 'SpaceF1 空格 F1', (v) => v >= 0.99, (v) => pct(v)], ['cjkSpace', 'CJK 误加空格率', (v) => v <= 0.0005, (v) => pct(v, 3)],
]
function BenchSheet({ close }: { close: () => void }) {
  const { bench, busy, golden } = useStore((s) => ({ bench: s.bench, busy: s.benchBusy, golden: s.golden }))
  const ut = useMemo(() => unitTests(), [])
  return (
    <Sheet title="基准与回归（F32）" onClose={close} wide>
      <div className="flex items-center gap-3 mb-3">
        <button className="btn btn-primary" disabled={!!busy} onClick={() => void runBenchmark()}><Icon n="play" />{busy || '运行内置基准'}</button>
        <span className="text-[12px] text-muted">在浏览器内渲染 {17} 行合成测试页（重复字符 / 中英混排 / 形近字 / 空格 / 数字串 / 退化），全程本地。黄金集 {golden ? `${golden.raw.length} 行` : '未建立'}。</span>
      </div>
      <Group title="发布门禁">
        {GATES.map(([k, n, ok, f]) => {
          const v = bench?.metrics[k]
          return <Row key={k} label={n}><span className="mono">{v === undefined ? '—' : f(v as number)}</span>{v !== undefined && (ok(v as number) ? <Tag c="success">通过</Tag> : <Tag c="danger">未通过</Tag>)}</Row>
        })}
        <Row label="ECE 校准误差" hint="CTC 温度缩放校准，目标 ≤ 0.03"><span className="mono">—（需大样本集，见 Loop A）</span></Row>
      </Group>
      {bench && <>
        <Group title="分场景">
          {Object.entries(bench.bySet).map(([k, m]) => <Row key={k} label={k}><span className="mono text-muted">CER {pct(m.cer)} · Dup {m.dup} · SpaceF1 {pct(m.spaceF1, 1)}</span></Row>)}
        </Group>
        <Group title={`逐行结果（${bench.rows.filter((r) => r.ok).length}/${bench.rows.length} 完全一致 · ${(bench.ms / 1000).toFixed(1)}s）`}>
          {bench.rows.map((r, i) => <div key={i} className="row !items-start"><div className="min-w-0"><div className="text-[11px] text-muted">{r.set}</div><div className="rec-text !text-[13px]">标准：{r.gt}</div><div className={`rec-text !text-[13px] ${r.ok ? 'text-success' : 'text-danger'}`}>识别：{r.pred || '（无）'}</div></div>{r.ok ? <Tag c="success">一致</Tag> : <Tag c="danger">差异</Tag>}</div>)}
        </Group>
      </>}
      <Group title="CTC 解码单元测试（L2 防线）">
        {ut.map((t, i) => <Row key={i} label={t.name} hint={t.detail}>{t.ok ? <Tag c="success">通过</Tag> : <Tag c="danger">失败</Tag>}</Row>)}
      </Group>
    </Sheet>
  )
}

/* ---------------- 学习 / 词库 ---------------- */
function LearnSheet({ close }: { close: () => void }) {
  const learn = useStore((s) => s.learn)
  const [word, setWord] = useState(''), [prot, setProt] = useState(''), [msg, setMsg] = useState('')
  const subs = Object.entries(learn.pending.subs), top = Object.entries(learn.confBias).sort((a, b) => b[1] - a[1]).slice(0, 8)
  const file = useRef<HTMLInputElement>(null)
  return (
    <Sheet title="本地纠错学习 · 词库 · 策略（F22 / F33）" onClose={close} wide>
      <Group title="Loop B · 本地补丁（不微调主干网络）" right={<Tag c={learn.pending.space.length + subs.length ? 'attention' : 'muted'}>待学习 {subs.length} 组替换 / {learn.pending.space.length} 条空格</Tag>}>
        <Row label="从你的纠错生成补丁" hint="补丁先在内置黄金集上验证：CER / DupErr / SpaceF1 / CJK 空格任一退步即拒绝"><button className="btn btn-primary btn-sm" onClick={async () => setMsg(await commitLearning())}>验证并提交</button></Row>
        {msg && <div className="row text-[12px]">{msg}</div>}
        {top.length > 0 && <div className="row !items-start"><span className="text-muted">易混字矩阵（贝叶斯计数）</span><span className="mono text-right">{top.map(([k, v]) => `${k.replace('>', '→')}×${v}`).join('  ')}</span></div>}
        <Row label="空格回归权重" hint="a·f_geom + b·f_model + c·f_lex + d"><span className="mono">a={learn.w.a.toFixed(2)} b={learn.w.b.toFixed(2)} c={learn.w.c.toFixed(2)} d={learn.w.d.toFixed(2)}</span></Row>
      </Group>
      <Group title="补丁历史（可回滚 / 导出 / 导入）">
        {learn.patches.length === 0 && <div className="row text-muted">暂无补丁</div>}
        {[...learn.patches].reverse().map((p) => (
          <div key={p.id} className="row">
            <div><div>{p.label} <Tag c={p.status === 'applied' ? 'success' : p.status === 'rejected' ? 'danger' : 'muted'}>{p.status === 'applied' ? '已生效' : p.status === 'rejected' ? '已拒绝' : '已回滚'}</Tag></div>
              <div className="text-[11px] text-muted">{new Date(p.ts).toLocaleString()} · 黄金集 CER {p.before ? pct(p.before.cer) : '—'} → {p.after ? pct(p.after.cer) : '—'}</div></div>
            {p.status === 'applied' && <button className="btn btn-sm" onClick={() => rollbackPatch(p.id)}>回滚</button>}
          </div>
        ))}
        <div className="row gap-2 justify-start">
          <button className="btn btn-sm" onClick={() => saveBlob(new Blob([JSON.stringify({ userDict: learn.userDict, protectedTexts: learn.protectedTexts, confBias: learn.confBias, w: learn.w, temp: learn.temp }, null, 1)], { type: 'application/json' }), 'omnidoc-patch.json')}>导出补丁</button>
          <button className="btn btn-sm" onClick={() => file.current?.click()}>导入补丁</button>
          <input ref={file} type="file" accept=".json" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; try { const j = JSON.parse(await f.text()); saveLearn({ ...learn, userDict: [...new Set([...learn.userDict, ...(j.userDict ?? [])])], protectedTexts: [...new Set([...learn.protectedTexts, ...(j.protectedTexts ?? [])])], confBias: { ...learn.confBias, ...(j.confBias ?? {}) } }); toast('补丁已导入', 'ok') } catch { toast('补丁文件无效', 'err') } }} />
          <span className="text-[11px] text-muted">补丁仅在本地；是否发给开发者完全由你决定，应用不会自动上传。</span>
        </div>
      </Group>
      <div className="grid grid-cols-2 gap-3">
        <Group title={`用户词库 · ${learn.userDict.length}`}>
          <div className="row gap-2"><input className="input flex-1" value={word} onChange={(e) => setWord(e.target.value)} placeholder="人名 / 术语" onKeyDown={(e) => { if (e.key === 'Enter' && word.trim()) { saveLearn({ ...learn, userDict: [...new Set([...learn.userDict, word.trim()])] }); setWord('') } }} /><button className="btn btn-sm" onClick={() => { if (word.trim()) { saveLearn({ ...learn, userDict: [...new Set([...learn.userDict, word.trim()])] }); setWord('') } }}>添加</button></div>
          {learn.userDict.map((w) => <div key={w} className="row"><span className="rec-text !text-[14px]">{w}</span><button className="btn btn-ghost btn-sm" onClick={() => saveLearn({ ...learn, userDict: learn.userDict.filter((x) => x !== w) })}><Icon n="x" s={12} /></button></div>)}
        </Group>
        <Group title={`保护区（此处保持原样） · ${learn.protectedTexts.length}`}>
          <div className="row gap-2"><input className="input flex-1" value={prot} onChange={(e) => setProt(e.target.value)} placeholder="需原样保留的文本" onKeyDown={(e) => { if (e.key === 'Enter' && prot.trim()) { saveLearn({ ...learn, protectedTexts: [...new Set([...learn.protectedTexts, prot.trim()])] }); setProt('') } }} /><button className="btn btn-sm" onClick={() => { if (prot.trim()) { saveLearn({ ...learn, protectedTexts: [...new Set([...learn.protectedTexts, prot.trim()])] }); setProt('') } }}>添加</button></div>
          {learn.protectedTexts.map((w) => <div key={w} className="row"><span className="mono">{w}</span><button className="btn btn-ghost btn-sm" onClick={() => saveLearn({ ...learn, protectedTexts: learn.protectedTexts.filter((x) => x !== w) })}><Icon n="x" s={12} /></button></div>)}
        </Group>
      </div>
      <Group title="Loop C · 策略选择（Thompson Sampling 上下文老虎机）">
        {Object.keys(learn.bandit).length === 0 && <div className="row text-muted">尚无样本。在「设置 → 识别」或检查器中开启“自适应策略”后，每处理一页都会更新。</div>}
        {Object.entries(learn.bandit).map(([ctx, arms]) => (
          <div key={ctx} className="row !items-start"><span className="mono">{ctx}</span><span className="mono text-right text-muted">{ARMS.map((a, i) => (arms[i] ? `${a.name}: n=${arms[i].n} r̄=${arms[i].m.toFixed(2)}` : null)).filter(Boolean).join(' · ')}</span></div>
        ))}
        <div className="row text-[11px] text-muted">回报 = −风险字符率×10 − 复核行占比×2 − 0.02×耗时(s)，含长度一致性约束，避免“输出变短降低风险”的奖励黑客。</div>
      </Group>
    </Sheet>
  )
}

/* ---------------- 查找替换 ---------------- */
function FindSheet({ close }: { close: () => void }) {
  const sel = useStore((s) => s.sel), doc = useStore((s) => s.doc), cur = useStore((s) => s.cur)
  const selText = (() => { const p = doc.pages[cur]; if (!p || !sel.lineId) return ''; const l = allLines(p).find((x) => x.id === sel.lineId); return l && sel.ci !== undefined ? l.chars[sel.ci]?.text ?? '' : '' })()
  const [find, setFind] = useState(selText.trim()), [repl, setRepl] = useState(''), [regex, setRegex] = useState(false), [scope, setScope] = useState<'page' | 'doc'>('doc'), [ci, setCi] = useState(false), [msg, setMsg] = useState('')
  const matches = useMemo(() => findMatches(find, regex, scope, ci), [find, regex, scope, ci, doc, useStore.getState().rev]) // eslint-disable-line react-hooks/exhaustive-deps
  const group = confGroups(find).flatMap((g) => [...g]).filter((c) => c !== find)
  return (
    <Sheet title="全局查找替换（F21）" onClose={close}>
      <Group>
        <Row label="查找"><input autoFocus className="input w-64" value={find} onChange={(e) => setFind(e.target.value)} /></Row>
        <Row label="替换为"><input className="input w-64" value={repl} onChange={(e) => setRepl(e.target.value)} /></Row>
        <Row label="选项"><label className="flex gap-1 items-center"><input type="checkbox" checked={regex} onChange={(e) => setRegex(e.target.checked)} />正则</label><label className="flex gap-1 items-center"><input type="checkbox" checked={ci} onChange={(e) => setCi(e.target.checked)} />忽略大小写</label><Seg value={scope} onChange={setScope} items={[['page', '本页'], ['doc', '全文']]} /></Row>
      </Group>
      {group.length > 0 && !regex && <div className="mb-3 text-[12px]"><span className="text-muted">同形字批量修正：把全文的「{find}」改为</span> {[...new Set(group)].map((c) => <button key={c} className="btn btn-sm mx-0.5" onClick={() => setRepl(c)}>{c}</button>)}</div>}
      <div className="flex items-center gap-3 mb-2"><button className="btn btn-primary" disabled={!matches.length} onClick={() => { const n = replaceAll(find, repl, regex, scope, ci); setMsg(`已替换 ${n} 行（⌘Z 一次撤销整批替换）`) }}>全部替换（{matches.length} 处）</button><span className="text-[12px] text-muted">{msg}</span></div>
      <div className="group max-h-56 overflow-auto">
        {matches.slice(0, 80).map((m, i) => { const t = lineText(m.line); return <button key={`${m.pageIdx}-${m.line.id}-${m.idx}-${i}`} type="button" className="row w-full text-left" title="跳转到此匹配" onClick={() => useStore.getState().set({ cur: m.pageIdx, view: 'proof', sel: { lineId: m.line.id, ci: Array.from(t.slice(0, m.idx)).length }, sheet: null })}><span className="mono text-muted w-10">P{m.pageIdx + 1}</span><span className="rec-text !text-[13px] flex-1 truncate">{t.slice(Math.max(0, m.idx - 12), m.idx)}<mark className="bg-sel text-fg">{t.slice(m.idx, m.idx + m.len)}</mark>{t.slice(m.idx + m.len, m.idx + m.len + 14)}</span><span className="text-muted">↵</span></button> })}
      </div>
    </Sheet>
  )
}

/* ---------------- 隐私 ---------------- */
function PrivacySheet({ close }: { close: () => void }) {
  const net = useStore((s) => s.net)
  const ext = net.filter((n) => n.ok)
  return (
    <Sheet title="隐私保证（F35）" onClose={close} wide>
      <Group title="承诺">
        <Row label="文档内容永不出本机" hint="OCR 在本地 WASM/WebGPU 中运行；没有任何上传接口"><Tag c="success">已强制</Tag></Row>
        <Row label="CSP 白名单" hint="connect-src 仅允许 self 与模型/运行时下载域名（huggingface / hf-mirror / jsdelivr / unpkg）"><Tag c="success">已启用</Tag></Row>
        <Row label="本会话文档类外联请求"><span className="mono">0</span></Row>
        <Row label="本会话模型/运行时下载（用户触发）"><span className="mono">{ext.length}</span></Row>
      </Group>
      <Group title="网络请求日志">
        {net.length === 0 && <div className="row text-muted">本会话尚无任何网络请求。模型下载一次后缓存在本地，之后可完全离线。</div>}
        {net.map((n, i) => <div key={i} className="row !items-start"><div className="min-w-0"><div className="mono truncate" title={n.url}>{n.url}</div><div className="text-[11px] text-muted">{new Date(n.t).toLocaleTimeString()} · {n.kind === 'runtime' ? '运行时' : '模型'} · {fmtBytes(n.bytes)} · {n.ms}ms · {n.note}</div></div>{n.ok ? <Tag c="success">OK</Tag> : <Tag c="danger">失败</Tag>}</div>)}
      </Group>
    </Sheet>
  )
}

/* ---------------- 页面工具 + 脱敏 ---------------- */
function ToolsSheet({ close }: { close: () => void }) {
  const { doc, cur } = useStore((s) => ({ doc: s.doc, cur: s.cur }))
  const [kinds, setKinds] = useState<string[]>(['身份证', '银行卡', '手机号', '邮箱']), [scope, setScope] = useState<'cur' | 'all'>('all'), [msg, setMsg] = useState('')
  const idx = scope === 'cur' ? [cur] : doc.pages.map((_, i) => i)
  const preview = useMemo(() => { let n = 0; for (const i of idx) { const p = doc.pages[i]; if (p) for (const l of allLines(p)) for (const s of scanLine(l).spans) if (s.redact && kinds.includes(s.kind)) n++ } return n }, [idx.join(','), kinds, doc]) // eslint-disable-line react-hooks/exhaustive-deps
  const page = doc.pages[cur]
  return (
    <Sheet title="页面工具 · 脱敏" onClose={close}>
      <Group title="页面整理（F28 / F29）">
        <Row label={`当前页 ${cur + 1}`}><button className="btn btn-sm" onClick={() => void rotatePage(cur, -1)}><Icon n="rotate" s={12} />左转</button><button className="btn btn-sm" onClick={() => void rotatePage(cur, 1)}><Icon n="rotate" s={12} />右转</button><button className="btn btn-sm btn-danger" onClick={() => deletePage(cur)}><Icon n="trash" s={12} />删除</button></Row>
        <Row label="智能裁切" hint="根据文字/图像前景边界裁去宽空白，保留安全边距；⌘Z 可撤销"><button className="btn btn-sm" onClick={async () => setMsg((await autoCropPage(cur)) ? '智能裁切完成' : '未发现可安全去除的边距')}>执行</button></Row>
        <Row label="空白页清理" hint="检测墨迹占比极低的页面（双面扫描产生）"><button className="btn btn-sm" onClick={async () => { const b = await detectBlankPages(); setMsg(b.length ? `发现空白页：${b.map((i) => i + 1).join(', ')}` : '没有空白页'); if (b.length && confirm(`删除 ${b.length} 个空白页？`)) [...b].reverse().forEach((i) => deletePage(i)) }}>检测</button></Row>
        <Row label="合并文档" hint="继续导入文件即追加到当前文档"><button className="btn btn-sm" onClick={() => pickFiles()}>追加文件</button></Row>
        <Row label="拆分" hint="在导出面板选择“自定义页范围”即可拆分导出"><span className="text-muted">{page ? `共 ${doc.pages.length} 页` : ''}</span></Row>
      </Group>
      <Group title="OCR 驱动的真脱敏（F31）">
        <Row label="类型">{RULES.filter((r) => r.redact).map((r) => <label key={r.kind} className="flex items-center gap-1"><input type="checkbox" checked={kinds.includes(r.kind)} onChange={(e) => setKinds(e.target.checked ? [...kinds, r.kind] : kinds.filter((k) => k !== r.kind))} />{r.kind}</label>)}</Row>
        <Row label="范围"><Seg value={scope} onChange={setScope} items={[['cur', '当前页'], ['all', '全部页']]} /></Row>
        <Row label="将处理" hint="图像像素涂黑并删除文字层；⌘Z 可一次恢复本批所有页面（仅限当前会话），导出或刷新后不可撤销"><span className="mono">{preview} 处</span><button className="btn btn-sm btn-danger" disabled={!preview} onClick={async () => { if (!confirm(`将从图像和文字层移除 ${preview} 处敏感信息。可在当前会话用一次 ⌘Z 撤销本批。继续？`)) return; const n = await redactDoc(kinds, idx); setMsg(`已移除 ${n} 个字符及对应像素`) }}>执行脱敏</button></Row>
      </Group>
      <div className="text-[12px] text-muted">{msg}</div>
    </Sheet>
  )
}

/* ---------------- 命令面板 ---------------- */
function CmdPalette({ close }: { close: () => void }) {
  const [q, setQ] = useState(''), [i, setI] = useState(0)
  const s = useStore.getState()
  const open = (sheet: NonNullable<ReturnType<typeof useStore.getState>['sheet']>) => () => s.set({ sheet })
  const all: { l: string; h?: string; keywords?: string; f: () => void }[] = [
    { l: '导入文件…', h: '⌘O', keywords: '打开 添加 pdf word 图片', f: () => pickFiles() }, { l: '导入文件夹…', keywords: '目录 批量 添加', f: () => pickFiles(true) },
    { l: '识别当前页', keywords: 'OCR 扫描 本页', f: () => void runOcr([s.cur]) }, { l: '识别全部页面', h: '⌘R', keywords: 'OCR 扫描 全文', f: () => void runOcr(s.doc.pages.map((_, i) => i)) },
    { l: '识别未处理页面', keywords: 'OCR 待处理', f: () => void runOcr(s.doc.pages.map((p, i) => (p.status !== 'done' ? i : -1)).filter((i) => i >= 0)) },
    ...(s.doc.pages.some((p) => p.status === 'error') ? [{ l: `重试失败页面（${s.doc.pages.filter((p) => p.status === 'error').length}）`, keywords: 'OCR 错误 重新运行', f: () => void runOcr(s.doc.pages.map((p, i) => p.status === 'error' ? i : -1).filter((i) => i >= 0)) }] : []),
    { l: '导出、转换与拆分…', h: '⌘E', keywords: 'PDF Word DOCX XLSX TXT Markdown', f: open('export') }, { l: '查找与替换…', h: '⌘F', keywords: '搜索 查找 文本', f: open('find') },
    { l: '查看文档', h: '⌘1', keywords: '视图 PDF', f: () => s.set({ view: 'view' }) }, { l: '校对识别结果', h: '⌘2', keywords: '视图 文字', f: () => s.set({ view: 'proof' }) }, { l: '对比原图与结果', h: '⌘3', keywords: '视图', f: () => s.set({ view: 'compare' }) },
    { l: '模型与离线包', keywords: '下载 引擎 精准', f: open('models') }, { l: '识别基准与回归', keywords: '性能 测试', f: open('bench') }, { l: '词库与识别学习', keywords: '字典 保护区', f: open('learn') },
    { l: '隐私与网络日志', keywords: '安全', f: open('privacy') }, { l: '页面整理、裁切与脱敏', keywords: '旋转 删除 合并 页面', f: open('tools') }, { l: '偏好设置', keywords: '主题 快捷键 空格', f: open('settings') },
    { l: '撤销上一步', h: '⌘Z', keywords: '恢复', f: undo }, { l: '还原本页自动修正', keywords: '撤回 OCR', f: () => { const p = s.doc.pages[s.cur]; if (p) revertAll(p.id) } },
    { l: '切换空白符显示', keywords: '空格 格式', f: () => saveSettings({ showWs: !s.settings.showWs }) },
    { l: '切换精准 / 快速识别', keywords: '模式 精度', f: () => saveSettings({ mode: s.settings.mode === 'precise' ? 'fast' : 'precise' }) },
    { l: '预加载识别模型', keywords: '准备 离线', f: () => void loadModels(idsForMode()).then(() => toast('模型已加载', 'ok')).catch((e) => toast(String(e.message), 'err')) },
    ...(s.canResume ? [{ l: '恢复上次会话', keywords: '项目 文档', f: () => void resume() }] : []),
  ]
  const query = q.trim().toLocaleLowerCase()
  const cmds = all.filter((c) => !query || `${c.l} ${c.keywords ?? ''}`.toLocaleLowerCase().includes(query))
  const fire = (c: typeof all[number]) => { try { localStorage.setItem('omnidoc.lastCommand', c.l) } catch { /* private mode */ } close(); setTimeout(c.f, 0) }
  const run = (k: number) => { const c = cmds[k]; if (c) fire(c) }
  useEffect(() => setI(0), [q])
  const quick = ['识别当前页', '导出、转换与拆分…', '查找与替换…'].map((label) => all.find((c) => c.l === label)).filter((c): c is typeof all[number] => !!c)
  let last = ''
  try { last = localStorage.getItem('omnidoc.lastCommand') ?? '' } catch { /* private mode */ }
  return (
    <div className="fixed inset-0 z-50 flex justify-center pt-16 fade-in" style={{ background: 'rgba(1,4,9,.35)' }} onMouseDown={(e) => { if (e.target === e.currentTarget) close() }}>
      <div className="sheet-in glass border border-line rounded-xl w-[620px] max-w-[92vw] self-start overflow-hidden" style={{ boxShadow: '0 12px 40px var(--c-shadow)' }}>
        <div className="flex items-center gap-2 px-3 border-b border-line"><Icon n="search" s={17} /><input autoFocus role="combobox" aria-expanded="true" aria-controls="command-list" aria-activedescendant={cmds[i] ? `command-${i}` : undefined} className="w-full h-12 bg-transparent outline-none text-[15px]" placeholder="你想做什么？搜索“识别、裁切、转换、主题…”" value={q} onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Escape') close(); else if (e.key === 'ArrowDown') { e.preventDefault(); setI((v) => Math.min(Math.max(0, cmds.length - 1), v + 1)) } else if (e.key === 'ArrowUp') { e.preventDefault(); setI((v) => Math.max(0, v - 1)) } else if (e.key === 'Enter') run(i) }} /></div>
        {!query && <div className="px-3 py-2 border-b border-line"><div className="text-[10px] text-muted mb-1.5">常用操作</div><div className="grid grid-cols-3 gap-1.5">{quick.map((command) => <button key={command.l} className="command-quick" onClick={() => fire(command)}><Icon n={command.l.includes('识别') ? 'play' : command.l.includes('导出') ? 'download' : 'search'} s={14} /><span>{command.l}</span></button>)}</div></div>}
        {last && !query && <div className="px-4 py-1.5 text-[10px] text-muted">最近使用：{last}</div>}
        <div id="command-list" role="listbox" aria-label="可用命令" className="max-h-[48vh] overflow-auto py-1">
          {cmds.map((c, k) => <button id={`command-${k}`} role="option" aria-selected={k === i} key={c.l} className="w-full flex items-center justify-between px-4 h-8 text-left border-0 bg-transparent cursor-pointer" style={{ background: k === i ? 'var(--c-sel)' : 'transparent' }} onMouseEnter={() => setI(k)} onClick={() => fire(c)}><span>{c.l}</span>{c.h && <span className="kbd">{c.h}</span>}</button>)}
          {cmds.length === 0 && <div className="px-4 py-3 text-muted">没有匹配项。试试“OCR”“PDF”“主题”或“导出”。</div>}
        </div>
        <div className="flex justify-end gap-2 px-3 py-1.5 border-t border-line text-[10px] text-muted"><span>↑↓ 选择</span><span>Enter 执行</span><span>Esc 关闭</span></div>
      </div>
    </div>
  )
}

export function Sheets() {
  const sheet = useStore((s) => s.sheet), set = useStore((s) => s.set)
  const close = () => set({ sheet: null })
  switch (sheet) {
    case 'export': return <ExportSheet close={close} />
    case 'models': return <ModelsSheet close={close} />
    case 'settings': return <SettingsSheet close={close} />
    case 'bench': return <BenchSheet close={close} />
    case 'learn': return <LearnSheet close={close} />
    case 'find': return <FindSheet close={close} />
    case 'privacy': return <PrivacySheet close={close} />
    case 'tools': return <ToolsSheet close={close} />
    case 'cmd': return <CmdPalette close={close} />
    default: return null
  }
}
