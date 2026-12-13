// F32 内置基准与回归：合成测试集 + CER / DupErr / SpaceF1 / CJK 误加空格率 / ECE
import { ctcCollapse } from '../core/engine'
import type { Img } from '../core/img'
import { PostOpts, postprocessLine } from '../core/post'
import type { RunOpts } from '../core/pipeline'
import type { Line } from '../core/types'
import { lineText } from '../core/types'
import { canvasToImg } from './sources'
import type { OcrClient } from './ocrClient'

export interface Sample { set: string; text: string; font?: string; noisy?: boolean }
const F = '"PingFang SC","Noto Sans SC","Microsoft YaHei","Hiragino Sans GB","WenQuanYi Micro Hei",sans-serif'
export const SAMPLES: Sample[] = [
  { set: '重复字符', text: 'coffee accept book bell hello' },
  { set: '重复字符', text: '哈哈哈 往往 看看 爸爸 妈妈' },
  { set: '重复字符', text: 'The committee will address all issues' },
  { set: '重复字符', text: 'bookkeeper tooth sheep little' },
  { set: '中英混排', text: '使用 Python 3.11 开发的工具' },
  { set: '中英混排', text: 'OmniDoc Studio 离线文字识别' },
  { set: '中英混排', text: '价格为 1234.56 元，共 20 件' },
  { set: '形近字', text: '甲方已经收到货款，己方未付' },
  { set: '形近字', text: '末日未来，日曰有别' },
  { set: '形近字', text: '土地士兵，大太犬' },
  { set: '空格', text: 'Hello world this is a test' },
  { set: '空格', text: '合同编号：HT-2024-0178' },
  { set: '空格', text: '目　录' },
  { set: '数字串', text: '身份证 110105199003078888' },
  { set: '数字串', text: '电话 13800138000 邮编 100080' },
  { set: '退化', text: '甲方应于合同签订后七日内支付货款', noisy: true },
  { set: '退化', text: 'Quality inspection report 2024', noisy: true },
]

export function renderSamples(samples: Sample[]): Img {
  const rowH = 96, W = 1300, H = samples.length * rowH + 60
  const c = document.createElement('canvas'); c.width = W; c.height = H
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H)
  samples.forEach((s, i) => {
    ctx.fillStyle = '#111'; ctx.font = `38px ${s.font ?? F}`; ctx.textBaseline = 'middle'
    ctx.fillText(s.text, 50, 60 + i * rowH + 30)
  })
  // 固定种子的局部噪声：同一基准集每次像素完全一致，便于比较引擎与策略。
  let seed = 0x4f435232
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296 }
  samples.forEach((s, i) => {
    if (!s.noisy) return
    const d = ctx.getImageData(0, 30 + i * rowH, W, rowH - 10)
    for (let k = 0; k < d.data.length; k += 4) { const n = (random() - 0.5) * 70; d.data[k] += n; d.data[k + 1] += n; d.data[k + 2] += n }
    ctx.putImageData(d, 0, 30 + i * rowH)
  })
  return canvasToImg(c)
}

/* ---------- 指标 ---------- */
const compact = (s: string) => s.replace(/[\s\u3000]/g, '')
export function lev(a: string[], b: string[]): { d: number; map: number[] } {
  const n = a.length, m = b.length
  const D = Array.from({ length: n + 1 }, (_, i) => { const r = new Uint32Array(m + 1); r[0] = i; return r })
  for (let j = 0; j <= m; j++) D[0][j] = j
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) D[i][j] = Math.min(D[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1), D[i - 1][j] + 1, D[i][j - 1] + 1)
  // map: a 的下标 → b 的下标（对齐）
  const map = new Array(n).fill(-1)
  let i = n, j = m
  while (i > 0 && j > 0) {
    if (D[i][j] === D[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)) { map[i - 1] = j - 1; i--; j-- }
    else if (D[i][j] === D[i - 1][j] + 1) i--
    else j--
  }
  return { d: D[n][m], map }
}
export interface Metrics { cer: number; dup: number; spaceF1: number; cjkSpace: number; chars: number; errs: number; ece: number }
export function dupErr(pred: string, gt: string): number {
  const runs = (s: string) => { const m = new Map<string, number>(); for (const r of s.matchAll(/(.)\1+/gu)) m.set(r[1], Math.max(m.get(r[1]) ?? 0, r[0].length)); return m }
  const pr = runs(compact(pred)), gr = runs(compact(gt))
  let extra = 0
  for (const [c, n] of pr) extra += Math.max(0, n - (gr.get(c) ?? 1))
  return extra
}
export function spaceSets(pred: string, gt: string): { tp: number; fp: number; fn: number } {
  const pc = Array.from(compact(pred)), gc = Array.from(compact(gt))
  const idxOf = (s: string) => { const set = new Set<number>(); let k = 0; for (const ch of s) { if (/[\s\u3000]/.test(ch)) { if (k > 0) set.add(k - 1) } else k++ } return set }
  const ps = idxOf(pred), gs = idxOf(gt)
  const { map } = lev(pc, gc)
  const mapped = new Set<number>()
  for (const i of ps) if (map[i] >= 0) mapped.add(map[i])
  let tp = 0
  for (const i of mapped) if (gs.has(i)) tp++
  return { tp, fp: mapped.size - tp, fn: gs.size - tp }
}
export const cjkSpaceCount = (s: string) => ({ bad: (s.match(/[\u3400-\u9fff][ \u3000]+(?=[\u3400-\u9fff])/g) ?? []).length, pairs: Math.max(0, (compact(s).match(/[\u3400-\u9fff]{2}/g) ?? []).length) })

export function evalLines(preds: string[], gts: string[], confs?: { conf: number; ok: boolean }[]): Metrics {
  let errs = 0, chars = 0, dup = 0, tp = 0, fp = 0, fn = 0, bad = 0, pairs = 0
  preds.forEach((p, i) => {
    const g = gts[i] ?? ''
    const a = Array.from(compact(p)), b = Array.from(compact(g))
    errs += lev(a, b).d; chars += b.length
    dup += dupErr(p, g)
    const s = spaceSets(p, g); tp += s.tp; fp += s.fp; fn += s.fn
    const c = cjkSpaceCount(p); bad += c.bad; pairs += c.pairs
  })
  const prec = tp / Math.max(1, tp + fp), rec = tp / Math.max(1, tp + fn)
  let ece = 0
  if (confs?.length) {
    for (let b = 0; b < 10; b++) {
      const bin = confs.filter((c) => Math.min(9, Math.floor(c.conf * 10)) === b)
      if (!bin.length) continue
      const acc = bin.filter((c) => c.ok).length / bin.length, cf = bin.reduce((a, c) => a + c.conf, 0) / bin.length
      ece += (bin.length / confs.length) * Math.abs(acc - cf)
    }
  }
  return { cer: errs / Math.max(1, chars), dup, spaceF1: tp + fp + fn === 0 ? 1 : (2 * prec * rec) / Math.max(1e-9, prec + rec), cjkSpace: bad / Math.max(1, pairs), chars, errs, ece }
}

/* ---------- 黄金集（Loop B 回归用） ---------- */
export interface Golden { raw: Line[]; gt: string[]; sets: string[] }
export function evalGolden(g: Golden, post: PostOpts): Metrics {
  const lines = JSON.parse(JSON.stringify(g.raw)) as Line[]
  for (const l of lines) postprocessLine(l, post)
  return evalLines(lines.map(lineText), g.gt)
}

export interface BenchResult { metrics: Metrics; bySet: Record<string, Metrics>; rows: { set: string; gt: string; pred: string; ok: boolean }[]; ms: number; golden: Golden; matched: number }
export async function runBench(client: OcrClient, opts: RunOpts, progress: (s: string, f: number) => void): Promise<BenchResult> {
  const t0 = performance.now()
  const img = renderSamples(SAMPLES)
  progress('识别合成测试页', 0.1)
  const res = await client.call<{ blocks: { lines: Line[] }[]; raw?: Line[] }>({ t: 'ocr', img, opts: { ...opts, keepRaw: true, pre: { ...opts.pre, deskew: false, orient: false } } }, [img.data.buffer])
  const lines = res.blocks.flatMap((b) => b.lines).sort((a, b) => a.box[1] - b.box[1] || a.box[0] - b.box[0])
  const raw = (res.raw ?? []).sort((a, b) => a.box[1] - b.box[1] || a.box[0] - b.box[0])
  // 按行高度位置匹配 GT
  const rowH = 96
  const preds: string[] = new Array(SAMPLES.length).fill(''), raws: Line[][] = SAMPLES.map(() => [])
  for (const l of lines) { const i = Math.round((((l.box[1] + l.box[3]) / 2 - 90) / rowH)); if (i >= 0 && i < SAMPLES.length) preds[i] += (preds[i] ? ' ' : '') + lineText(l) }
  for (const l of raw) { const i = Math.round((((l.box[1] + l.box[3]) / 2 - 90) / rowH)); if (i >= 0 && i < SAMPLES.length) raws[i].push(l) }
  const gts = SAMPLES.map((s) => s.text)
  const metrics = evalLines(preds, gts)
  const bySet: Record<string, Metrics> = {}
  for (const set of [...new Set(SAMPLES.map((s) => s.set))]) {
    const idx = SAMPLES.map((s, i) => (s.set === set ? i : -1)).filter((i) => i >= 0)
    bySet[set] = evalLines(idx.map((i) => preds[i]), idx.map((i) => gts[i]))
  }
  const rows = SAMPLES.map((s, i) => ({ set: s.set, gt: s.text, pred: preds[i], ok: compact(preds[i]) === compact(s.text) && preds[i].replace(/\u3000/g, ' ') === s.text.replace(/\u3000/g, ' ') }))
  const gIdx = raws.map((r, i) => (r.length === 1 ? i : -1)).filter((i) => i >= 0)
  const golden: Golden = { raw: gIdx.map((i) => raws[i][0]), gt: gIdx.map((i) => gts[i]), sets: gIdx.map((i) => SAMPLES[i].set) }
  progress('完成', 1)
  return { metrics, bySet, rows, ms: performance.now() - t0, golden, matched: preds.filter(Boolean).length }
}

/* ---------- 单元测试（L2 CTC 解码） ---------- */
export function unitTests(): { name: string; ok: boolean; detail: string }[] {
  const dec = (idx: number[]) => ctcCollapse(idx, 0).map((r) => r.id).join(',')
  const T: [string, number[], string][] = [
    ['book：o 之间无 blank 的重复帧只算一个 o', [1, 2, 2, 0, 2, 3], '1,2,2,3'],
    ['cc：两个 c 之间有 blank 保留为 cc', [4, 4, 0, 4, 4], '4,4'],
    ['cc：单个 c 的连续帧折叠为 c', [4, 4, 4], '4'],
    ['哈哈：blank 分隔的叠字保留', [5, 0, 5], '5,5'],
    ['往往：blank 分隔的叠字保留', [6, 7, 0, 6, 7], '6,7,6,7'],
    ['blank 开头/结尾被去除', [0, 0, 8, 0, 0], '8'],
  ]
  return T.map(([name, idx, exp]) => { const got = dec(idx); return { name, ok: got === exp, detail: `期望 [${exp}] 得到 [${got}]` } })
}
