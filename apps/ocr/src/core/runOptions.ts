import { defaultPre } from './preprocess'
import type { PreOpts } from './preprocess'
import { defaultPost } from './post'
import type { PostOpts } from './post'
import type { Box } from './types'

export interface RunOpts {
  mode: 'fast' | 'precise'
  useB: boolean
  views: boolean
  tau: number
  lang: 'auto' | 'zh' | 'en'
  pre: PreOpts
  post: PostOpts
  maskBoxes?: Box[]
  keepRaw?: boolean
  keyA: string
  keyB: string
  detLimit?: number
}

export const defaultRun: RunOpts = {
  mode: 'precise', useB: true, views: true, tau: 0.9, lang: 'auto',
  pre: defaultPre, post: defaultPost, keyA: 'A', keyB: 'B',
}
