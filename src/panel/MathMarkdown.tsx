import Markdown from 'react-markdown'
import remarkMath from 'remark-math'
import rehypeKatex from 'rehype-katex'
import 'katex/dist/katex.min.css'
import { normalizeMathDelimiters } from '../lib/mathMarkdown'

export function MathMarkdown({ content }: { content: string }) {
  const text = normalizeMathDelimiters(content || '')
  return (
    <Markdown
      remarkPlugins={[remarkMath]}
      rehypePlugins={[[rehypeKatex, { throwOnError: false, strict: 'ignore' }]]}
    >
      {text}
    </Markdown>
  )
}
