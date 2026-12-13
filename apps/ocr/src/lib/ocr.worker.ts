import { OcrHost, Req } from './ocrHost'

const ctx = self as unknown as { postMessage: (m: unknown, t?: Transferable[]) => void; onmessage: ((e: MessageEvent) => void) | null }
const host = new OcrHost((ev) => ctx.postMessage({ ev }))
ctx.onmessage = async (e: MessageEvent) => {
  const { id, req } = e.data as { id: number; req: Req }
  try {
    const r = await host.handle(req)
    ctx.postMessage({ id, ok: true, result: r.result }, r.transfer ?? [])
  } catch (err) {
    ctx.postMessage({ id, ok: false, error: String((err as Error)?.message ?? err) })
  }
}
