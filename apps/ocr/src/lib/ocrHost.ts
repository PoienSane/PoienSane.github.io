// OCR 宿主：Worker 与主线程共用同一份逻辑
import { Engine } from '../core/engine'
import type { Img } from '../core/img'
import { ocrImage, prepareBase } from '../core/pipeline'
import type { RunOpts } from '../core/runOptions'
import { loadLexicon } from '../core/lexicon'
import type { PreOpts } from '../core/preprocess'
import { byId, getModelBytes, onNet } from './models'
import { parseDict } from './dictionaries'

// @ts-ignore 直接引用打包版 ORT（内嵌 wasm 加载器，仅 .wasm 需要外部提供）
import * as ortWasm from '../vendor/ort.wasm.bundle.min.mjs'
// @ts-ignore WebGPU 版（同样已去除 import.meta.url）；只在 OCR Worker / 主线程回退中加载
import * as ortGpu from '../vendor/ort.webgpu.bundle.min.mjs'

/* eslint-disable @typescript-eslint/no-explicit-any */
export type Req =
  | { t: 'ping' }
  | { t: 'init'; backend: 'wasm' | 'webgpu' }
  | { t: 'load'; ids: string[] }
  | { t: 'prepare'; img: Img; pre: PreOpts }
  | { t: 'ocr'; img: Img; opts: RunOpts; keepEnh?: boolean }
  | { t: 'temp'; v: number }
  | { t: 'status' }
export interface HostRes { result: any; transfer?: Transferable[] }

export class OcrHost {
  engine: Engine | null = null
  ort: any = null
  backend: 'wasm' | 'webgpu' = 'wasm'
  loaded = new Set<string>()
  private stopNet: () => void
  constructor(private emit: (ev: any) => void) { this.stopNet = onNet((e) => this.emit({ t: 'net', e })) }
  dispose() { this.stopNet(); this.engine = null; this.ort = null; this.loaded.clear() }

  private async initOrt(backend: 'wasm' | 'webgpu') {
    let ort: any = ortWasm
    let wasmId: 'wasm' | 'wasmgpu' = 'wasm'
    if (backend === 'webgpu' && (globalThis as any).navigator?.gpu) {
      try {
        ort = ortGpu
        wasmId = 'wasmgpu'; this.backend = 'webgpu'
      } catch { ort = ortWasm; this.backend = 'wasm' }
    } else this.backend = 'wasm'
    const bytes = await getModelBytes(byId(wasmId), (l, t, n) => this.emit({ t: 'dl', id: wasmId, l, total: t, note: n }))
    ort.env.wasm.numThreads = 1
    ort.env.wasm.proxy = false
    ort.env.wasm.wasmBinary = bytes
    this.ort = ort
    this.engine = new Engine(ort)
    this.loaded.clear()
  }

  async handle(req: Req): Promise<HostRes> {
    switch (req.t) {
      case 'ping': return { result: 'pong' }
      case 'init': await this.initOrt(req.backend); return { result: { backend: this.backend } }
      case 'status': return { result: { loaded: [...this.loaded], backend: this.backend, ready: !!this.engine } }
      case 'temp': if (this.engine) this.engine.temperature = req.v; return { result: true }
      case 'load': {
        if (!this.engine) await this.initOrt(this.backend)
        for (const id of req.ids) {
          if (this.loaded.has(id) || id === 'wasm' || id === 'wasmgpu') continue
          const def = byId(id)
          const bytes = await getModelBytes(def, (l, t, n) => this.emit({ t: 'dl', id, l, total: t, note: n }))
          const dict = def.dict ? await parseDict(def.dict) : undefined
          const providers = this.backend === 'webgpu' ? ['webgpu', 'wasm'] : ['wasm']
          this.emit({ t: 'dl', id, l: def.size, total: def.size, note: '创建会话…' })
          try { await this.engine!.load(id, bytes, dict, providers) }
          catch (e) {
            if (providers[0] === 'webgpu') await this.engine!.load(id, bytes, dict, ['wasm'])
            else throw e
          }
          this.loaded.add(id)
        }
        return { result: [...this.loaded] }
      }
      case 'prepare': {
        const r = await prepareBase(this.engine!, req.img, req.pre)
        return { result: { img: r.img, orient: r.orient, skew: r.skew, blank: r.blank }, transfer: [r.img.data.buffer] }
      }
      case 'ocr': {
        if (!this.engine?.has('det') || !this.engine.has(req.opts.keyA)) throw new Error('模型未加载，请先在“模型管理”中下载')
        const opts = { ...req.opts, useB: req.opts.useB && this.engine.has(req.opts.keyB) }
        await loadLexicon()
        const out = await ocrImage(this.engine, req.img, opts, (stage, frac) => this.emit({ t: 'progress', stage, frac }))
        const transfer: Transferable[] = []
        const res: any = { blocks: out.blocks, issues: out.issues, stats: out.stats, notes: out.notes, raw: out.raw }
        if (req.keepEnh && out.enh) { res.enh = out.enh; transfer.push(out.enh.data.buffer) }
        return { result: res, transfer }
      }
    }
  }
}
