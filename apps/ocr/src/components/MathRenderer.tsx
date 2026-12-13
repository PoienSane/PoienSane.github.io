import { useMemo } from 'react'
import katex from 'katex'
import 'katex/dist/katex.min.css'

export default function MathRenderer({ latex }: { latex: string }) {
  const html = useMemo(() => katex.renderToString(latex, { throwOnError: false, strict: 'ignore', output: 'htmlAndMathml' }), [latex])
  return <div className="math-preview overflow-x-auto rounded bg-subtle px-2 py-1" aria-label={`公式预览：${latex}`} dangerouslySetInnerHTML={{ __html: html }} />
}
