import { estimateCost } from '../cost.js'
import type { Provider, StreamEvent, StreamRequest } from './types.js'

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }))
      return
    }
    const t = setTimeout(resolve, ms)
    const onAbort = () => {
      clearTimeout(t)
      reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }))
    }
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

function countParts(req: StreamRequest) {
  let images = 0
  let files = 0
  let textChars = 0
  for (const turn of req.turns) {
    for (const part of turn.parts) {
      if (part.type === 'image') images += 1
      else if (part.type === 'file') files += 1
      else textChars += part.text.length
    }
  }
  return { images, files, textChars, historyTurns: req.turns.length }
}

function extractQuestion(req: StreamRequest): string {
  const last = req.turns[req.turns.length - 1]
  if (!last) return ''
  const text = last.parts
    .filter((p): p is { type: 'text'; text: string } => p.type === 'text')
    .map((p) => p.text)
    .join('\n')
  const m = text.match(/<question>\s*([\s\S]*?)\s*<\/question>/i)
  return m?.[1]?.trim() || text.slice(0, 200)
}

function detectMode(req: StreamRequest): 'nudge' | 'explain' | 'unknown' {
  const last = req.turns[req.turns.length - 1]
  const text =
    last?.parts
      .filter((p): p is { type: 'text'; text: string } => p.type === 'text')
      .map((p) => p.text)
      .join('\n') || ''
  if (/MODE:\s*NUDGE/i.test(text)) return 'nudge'
  if (/MODE:\s*EXPLAIN/i.test(text)) return 'explain'
  return 'unknown'
}

function buildMockAnswer(req: StreamRequest): string {
  const stats = countParts(req)
  const mode = detectMode(req)
  const question = extractQuestion(req)
  const hasImage = stats.images > 0
  const confirmed = req.turns.some((t) =>
    t.parts.some((p) => p.type === 'text' && p.text.includes('<confirmed_reading>')),
  )

  const lines: string[] = []
  if (hasImage) {
    lines.push('<read>')
    if (confirmed) {
      lines.push('Using the student-confirmed reading of the board.')
    } else {
      lines.push('Mock transcription of board work:')
      lines.push('$F = ma$')
      lines.push('[unclear: maybe $v_0 = 3$]')
    }
    lines.push('</read>')
    lines.push('')
  }

  if (mode === 'nudge') {
    lines.push(
      `**Nudge (mock).** You asked: "${question.slice(0, 120)}". Check whether your free-body diagram includes every force that appears in the materials.`,
    )
    lines.push('')
    lines.push(
      `What would the next equation look like if you resolve forces along the incline? _(Mock echo: thinking=${req.thinking ?? 'default'}, images=${stats.images}, files=${stats.files}, historyTurns=${stats.historyTurns}, systemChars=${req.system.length}, userTextChars=${stats.textChars}.)_`,
    )
  } else if (mode === 'explain') {
    lines.push('## Idea')
    lines.push(
      'Newton\'s second law relates net force to acceleration: $$\\sum \\vec F = m\\vec a$$.',
    )
    lines.push('')
    lines.push('## Steps')
    lines.push('1. Identify the system and choose axes along / perpendicular to the motion.')
    lines.push('2. Write the force components that appear on the board.')
    lines.push('3. Solve for the unknown and check units.')
    lines.push('')
    lines.push(`**Result (mock):** $a = g(\\sin\\theta - \\mu\\cos\\theta)$.`)
    lines.push('')
    lines.push(
      `Sanity check: if $\\mu=0$, this reduces to $g\\sin\\theta$. _(Mock echo: model=${req.model}, thinking=${req.thinking ?? 'default'}, images=${stats.images}, files=${stats.files}, historyTurns=${stats.historyTurns}.)_`,
    )
    lines.push('')
    lines.push(`You asked: "${question.slice(0, 160)}"`)
  } else {
    lines.push(`Mock reply for: ${question}`)
  }

  return lines.join('\n')
}

export function createMockProvider(): Provider {
  return {
    name: 'mock',

    async *stream(req: StreamRequest): AsyncGenerator<StreamEvent> {
      const answer = buildMockAnswer(req)
      const chunkSize = 28
      for (let i = 0; i < answer.length; i += chunkSize) {
        if (req.signal?.aborted) {
          throw Object.assign(new Error('Aborted'), { name: 'AbortError' })
        }
        // Slightly slower than a real first-token delay so Stop is usable in demos
        await sleep(35, req.signal)
        yield { type: 'delta', text: answer.slice(i, i + chunkSize) }
      }

      const inputTokens = Math.max(80, Math.round(req.system.length / 4 + countParts(req).textChars / 4))
      const outputTokens = Math.max(40, Math.round(answer.length / 4))
      yield {
        type: 'usage',
        usage: {
          inputTokens,
          outputTokens,
          cachedTokens: 0,
          estimatedCost: estimateCost(req.model, inputTokens, outputTokens),
          model: req.model,
        },
      }
    },

    async listModels() {
      return ['gemini-4-hydrogen', 'gemini-4-neon', 'gemini-4-carbon']
    },

    async test(model: string) {
      const start = Date.now()
      await sleep(40)
      const inputTokens = 12
      const outputTokens = 8
      return {
        ok: true,
        latencyMs: Date.now() - start,
        usage: {
          inputTokens,
          outputTokens,
          estimatedCost: estimateCost(model, inputTokens, outputTokens),
          model,
        },
      }
    },
  }
}
