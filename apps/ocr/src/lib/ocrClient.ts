// OCR 客户端：优先 Worker，失败自动回退主线程
import OcrWorker from './ocr.worker?worker'
import type { OcrHost, Req } from './ocrHost'

/* eslint-disable @typescript-eslint/no-explicit-any */
type Ev = { t: string; [k: string]: any }
export class OcrClient {
  mode: 'worker' | 'main' = 'worker'
  private worker: Worker | null = null
  private host: OcrHost | null = null
  private seq = 0
  private pending = new Map<number, { res: (v: any) => void; rej: (e: Error) => void }>()
  private evListeners = new Set<(e: Ev) => void>()
  private ready: Promise<void> | null = null
  onEvent(f: (e: Ev) => void) { this.evListeners.add(f); return () => this.evListeners.delete(f) }
  private fire(ev: Ev) { this.evListeners.forEach((f) => f(ev)) }

  private startWorker(): Promise<boolean> {
    return new Promise((resolve) => {
      let w: Worker | null = null, id = 0, done = false
      const finish = (ok: boolean) => {
        if (done) return
        done = true; clearTimeout(timer)
        if (id) this.pending.delete(id)
        if (!ok) { w?.terminate(); if (this.worker === w) this.worker = null }
        resolve(ok)
      }
      const timer = setTimeout(() => finish(false), 6000)
      try {
        w = new OcrWorker()
        w.onerror = () => finish(false)
        w.onmessage = (e: MessageEvent) => {
          const m = e.data
          if (m.ev) { this.fire(m.ev); return }
          const p = this.pending.get(m.id)
          if (!p) return
          this.pending.delete(m.id)
          if (m.id === id) { finish(!!m.ok); return }
          m.ok ? p.res(m.result) : p.rej(new Error(m.error))
        }
        this.worker = w
        id = ++this.seq
        this.pending.set(id, { res: () => finish(true), rej: () => finish(false) })
        w.postMessage({ id, req: { t: 'ping' } })
      } catch { finish(false) }
    })
  }
  private async useMain() {
    this.mode = 'main'
    this.worker?.terminate(); this.worker = null
    for (const pending of this.pending.values()) pending.rej(new Error('Worker 已切换到主线程'))
    this.pending.clear()
    this.host?.dispose()
    const { OcrHost } = await import('./ocrHost')
    this.host = new OcrHost((ev) => this.fire(ev))
  }
  forceMain() { this.ready = this.useMain() }
  async start() {
    if (!this.ready) this.ready = (async () => { if (!(await this.startWorker())) await this.useMain() })()
    return this.ready
  }
  private async send<T>(req: Req, transfer?: Transferable[]): Promise<T> {
    await this.start()
    if (this.mode === 'main') return (await this.host!.handle(req)).result as T
    return new Promise<T>((res, rej) => {
      const id = ++this.seq
      this.pending.set(id, { res, rej })
      this.worker!.postMessage({ id, req }, transfer ?? [])
    })
  }
  /** Worker 初始化/模型加载失败时可安全重试；像素已转移的请求不可重放。 */
  async call<T>(req: Req, transfer?: Transferable[], retry = true): Promise<T> {
    try { return await this.send<T>(req, transfer) }
    catch (e) {
      const replayable = req.t === 'init' || req.t === 'load' || req.t === 'status' || req.t === 'temp'
      if (retry && this.mode === 'worker' && replayable) {
        await this.useMain()
        return this.send<T>(req)
      }
      throw e
    }
  }
}
export const ocrClient = new OcrClient()
