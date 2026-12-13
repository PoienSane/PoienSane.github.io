import dictV4Url from '../assets/dict_v4.txt?url'
import dictV5Url from '../assets/dict_v5.txt?url'
import { splitDictText } from '../core/dictParser'

const pending = new Map<'v4' | 'v5', Promise<string[]>>()

/** Keep the large recognition vocabularies out of the startup JS bundle. */
export function parseDict(kind: 'v4' | 'v5'): Promise<string[]> {
  const cached = pending.get(kind)
  if (cached) return cached
  const url = kind === 'v4' ? dictV4Url : dictV5Url
  const loading = fetch(url).then(async (response) => {
    if (!response.ok) throw new Error(`字典下载失败：HTTP ${response.status}`)
    const text = await response.text()
    const chars = splitDictText(text)
    if (!chars.length) throw new Error(`字典 ${kind} 为空`)
    return chars
  }).catch((error) => {
    pending.delete(kind)
    throw error
  })
  pending.set(kind, loading)
  return loading
}
