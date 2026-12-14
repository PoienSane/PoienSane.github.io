// 模型目录、下载、SHA-256 校验、Cache Storage 持久化（下载一次，之后完全离线）
export interface ModelDef {
  id: 'det' | 'A' | 'B' | 'C' | 'ori' | 'wasm' | 'wasmgpu'
  name: string; desc: string; size: number; sha256: string; urls: string[]
  dict?: 'v4' | 'v5'; tier: 'fast' | 'precise' | 'pro' | 'runtime'
}
const HF = 'https://huggingface.co', HFM = 'https://hf-mirror.com'
const rapid = (p: string) => [`${HF}/SWHL/RapidOCR/resolve/main/${p}`, `${HFM}/SWHL/RapidOCR/resolve/main/${p}`]
const monkt = (p: string) => [`${HF}/monkt/paddleocr-onnx/resolve/main/${p}`, `${HFM}/monkt/paddleocr-onnx/resolve/main/${p}`]
export const ORT_VER = '1.31.1'
const ortUrls = (f: string) => [`https://cdn.jsdelivr.net/npm/onnxruntime-web@${ORT_VER}/dist/${f}`, `https://unpkg.com/onnxruntime-web@${ORT_VER}/dist/${f}`]

export const CATALOG: ModelDef[] = [
  { id: 'wasm', name: 'ONNX Runtime · WASM 内核', desc: 'ORT Web 1.31 CPU/SIMD 后端（必需）', size: 14848852, sha256: '4b884c203b0fa48d057be3332c65513ff85aa3c5bddd6946acc0fab7ecda001d', urls: ortUrls('ort-wasm-simd-threaded.wasm'), tier: 'runtime' },
  { id: 'det', name: 'PP-OCRv4 检测 (mobile)', desc: 'DBNet 文本检测，横排/旋转/轻度弯曲', size: 4745517, sha256: 'd2a7720d45a54257208b1e13e36a8479894cb74155a5efe29462512d42f49da9', urls: rapid('PP-OCRv4/ch_PP-OCRv4_det_infer.onnx'), tier: 'fast' },
  { id: 'A', name: '引擎 A · PP-OCRv4 识别 (mobile)', desc: '简体/繁体/英文/数字，6625 类 CTC', size: 10857958, sha256: '48fc40f24f6d2a207a2b1091d3437eb3cc3eb6b676dc3ef9c37384005483683b', urls: rapid('PP-OCRv4/ch_PP-OCRv4_rec_infer.onnx'), dict: 'v4', tier: 'fast' },
  { id: 'B', name: '引擎 B · PP-OCRv3 识别 (mobile)', desc: '与 A 训练版本不同，错误相关性低；用于级联复核与 ROVER 投票', size: 10690752, sha256: '897a3ededb38fee0dae2c1ccee38241f37df202c9509e3abca02e9217c5ee615', urls: rapid('PP-OCRv3/ch_PP-OCRv3_rec_infer.onnx'), dict: 'v4', tier: 'precise' },
  { id: 'ori', name: '文档方向分类 (PP-LCNet)', desc: '0/90/180/270° 页面方向判定', size: 6784410, sha256: 'f5516822af9262711e197ff224a8a9d884f8046a6321b762e34f8cbf082c45ef', urls: monkt('preprocessing/doc-orientation/PP-LCNet_x1_0_doc_ori.onnx'), tier: 'precise' },
  { id: 'C', name: '引擎 C · PP-OCRv5 识别 (server)', desc: '18383 字大字典，精度最高，但很慢；可替代 B 做复核', size: 84468836, sha256: '26fa4f47060f58e25962b9af6beaee05c8182b90e026c4ecc6db165d9dfdc38a', urls: monkt('languages/chinese/rec.onnx'), dict: 'v5', tier: 'pro' },
  { id: 'wasmgpu', name: 'ONNX Runtime · WebGPU 内核', desc: '实验性：WebGPU 加速（需浏览器支持）', size: 29520971, sha256: '5ab8361783822d02a57d1e97cf2514bceb451a628f2b29ae0d7b6e618201ff8f', urls: ortUrls('ort-wasm-simd-threaded.jsep.wasm'), tier: 'pro' },
]
export const byId = (id: string) => CATALOG.find((m) => m.id === id)!
export const PACKS: { id: 'fast' | 'precise' | 'pro'; name: string; ids: ModelDef['id'][] }[] = [
  { id: 'fast', name: '快速包', ids: ['wasm', 'det', 'A'] },
  { id: 'precise', name: '精准包（推荐）', ids: ['wasm', 'det', 'A', 'B', 'ori'] },
  { id: 'pro', name: '专业包', ids: ['wasm', 'det', 'A', 'B', 'ori', 'C'] },
]

/* ---------- 网络请求日志（F35） ---------- */
export interface NetEntry { t: number; url: string; kind: 'model' | 'runtime'; bytes: number; ok: boolean; ms: number; note?: string }
type NetListener = (e: NetEntry) => void
const listeners = new Set<NetListener>()
export const onNet = (f: NetListener) => { listeners.add(f); return () => listeners.delete(f) }
const logNet = (e: NetEntry) => listeners.forEach((f) => f(e))

const CACHE = 'omnidoc-models-v1'
export async function isCached(def: ModelDef): Promise<boolean> {
  try { const c = await caches.open(CACHE); return !!(await c.match(def.urls[0])) } catch { return false }
}
export async function deleteModel(def: ModelDef) {
  try { const c = await caches.open(CACHE); await c.delete(def.urls[0]) } catch { /* ignore */ }
}
export async function cacheModelFile(def: ModelDef, file: File): Promise<void> {
  if (!file.size) throw new Error('所选文件为空')
  const bytes = await file.arrayBuffer()
  const hash = await sha256Hex(bytes)
  if (!hash) throw new Error('当前浏览器不支持 SHA-256，无法安全导入模型文件')
  if (hash !== def.sha256) throw new Error(`模型校验失败：文件不是 ${def.name} 的匹配版本`)
  const cache = await caches.open(CACHE)
  await cache.put(def.urls[0], new Response(bytes, { headers: { 'content-type': 'application/octet-stream' } }))
}
export async function sha256Hex(buf: ArrayBuffer): Promise<string | null> {
  if (!globalThis.crypto?.subtle) return null
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', buf))
  return [...h].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export type DlProgress = (loaded: number, total: number, note: string) => void
/** 取得模型字节：先查缓存，否则逐镜像下载 → 校验 → 写缓存 */
async function fetchModelBytes(def: ModelDef, onProgress?: DlProgress): Promise<Uint8Array> {
  let cache: Cache | null = null
  try { cache = await caches.open(CACHE) } catch { cache = null }
  if (cache) {
    const hit = await cache.match(def.urls[0])
    if (hit) {
      const b = new Uint8Array(await hit.arrayBuffer())
      const hex = await sha256Hex(b.buffer)
      if (!hex || hex === def.sha256) { onProgress?.(b.length, b.length, hex ? '本地缓存 · SHA-256 ✓' : '本地缓存 · 无 SubtleCrypto'); return b }
      await cache.delete(def.urls[0])
      logNet({ t: Date.now(), url: def.urls[0], kind: def.id === 'wasm' || def.id === 'wasmgpu' ? 'runtime' : 'model', bytes: b.length, ok: false, ms: 0, note: '缓存 SHA-256 不匹配，已清除并重新下载' })
    }
  }
  let lastErr: unknown = null
  let partial: Uint8Array[] = [], got = 0
  for (const url of def.urls) {
    const t0 = Date.now()
    try {
      const res = await fetch(url, { mode: 'cors', ...(got ? { headers: { Range: `bytes=${got}-` } } : {}) })
      if (res.status === 416 && got) { partial = []; got = 0; throw new Error('镜像拒绝断点续传，已重置分片') }
      if (!res.ok || !res.body) throw new Error('HTTP ' + res.status)
      let resumed = got > 0
      const contentRange = res.headers.get('content-range')
      if (resumed && (res.status !== 206 || !contentRange?.startsWith(`bytes ${got}-`))) {
        if (res.status === 200) { partial = []; got = 0; resumed = false }
        else throw new Error(`断点续传响应不匹配（${contentRange ?? res.status}）`)
      }
      const rangeTotal = contentRange?.match(/\/(\d+)$/)?.[1]
      const total = Number(rangeTotal) || (+(res.headers.get('content-length') ?? 0) || def.size) + (resumed ? got : 0)
      onProgress?.(got, total, `${new URL(url).host}${resumed ? ' · 续传' : ''}`)
      const reader = res.body.getReader()
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        partial.push(value); got += value.length
        onProgress?.(got, total, `${new URL(url).host}${resumed ? ' · 续传' : ''}`)
      }
      if (got < total) throw new Error(`下载流提前结束（${got}/${total}），将从已收分片续传`)
      const out = new Uint8Array(got); let o = 0
      for (const c of partial) { out.set(c, o); o += c.length }
      const hex = await sha256Hex(out.buffer)
      if (hex && hex !== def.sha256) { partial = []; got = 0; throw new Error(`SHA-256 校验失败（${hex.slice(0, 12)}…），已丢弃错误分片`) }
      logNet({ t: Date.now(), url, kind: def.id === 'wasm' || def.id === 'wasmgpu' ? 'runtime' : 'model', bytes: got, ok: true, ms: Date.now() - t0, note: hex ? 'SHA-256 ✓' : '无 SubtleCrypto，跳过校验' })
      if (cache) {
        try {
          await cache.put(def.urls[0], new Response(out, { headers: { 'content-type': 'application/octet-stream' } }))
          onProgress?.(got, total, '本地缓存已写入 · SHA-256 ✓')
        } catch (e) {
          const note = `已下载但缓存失败：${String((e as Error).message ?? e)}`
          onProgress?.(got, total, note)
          logNet({ t: Date.now(), url: def.urls[0], kind: 'model', bytes: got, ok: false, ms: 0, note })
        }
      } else onProgress?.(got, total, '已下载 · 浏览器缓存不可用')
      return out
    } catch (e) {
      lastErr = e
      logNet({ t: Date.now(), url, kind: def.id === 'wasm' || def.id === 'wasmgpu' ? 'runtime' : 'model', bytes: got, ok: false, ms: Date.now() - t0, note: String((e as Error).message ?? e) })
    }
  }
  throw new Error(`模型 ${def.name} 下载失败：${(lastErr as Error)?.message ?? lastErr}`)
}
const inflight = new Map<string, { promise: Promise<Uint8Array>; listeners: Set<DlProgress> }>()
export function getModelBytes(def: ModelDef, onProgress?: DlProgress): Promise<Uint8Array> {
  let task = inflight.get(def.id)
  if (!task) {
    const listeners = new Set<DlProgress>()
    task = { promise: Promise.resolve(new Uint8Array()), listeners }
    const current = task
    current.promise = fetchModelBytes(def, (loaded, total, note) => current.listeners.forEach((fn) => fn(loaded, total, note)))
      .finally(() => { if (inflight.get(def.id) === current) inflight.delete(def.id) })
    inflight.set(def.id, current)
  }
  if (onProgress) task.listeners.add(onProgress)
  return task.promise
}
