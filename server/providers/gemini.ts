import { GoogleGenAI, ThinkingLevel } from '@google/genai'
import { config, type ThinkingLevelName } from '../config.js'
import { estimateCost } from '../cost.js'
import type { ContentPart, Provider, StreamEvent, StreamRequest, Turn } from './types.js'

function mapThinking(level?: ThinkingLevelName): ThinkingLevel | undefined {
  if (!level || level === 'default') return undefined
  const map: Record<string, ThinkingLevel> = {
    minimal: ThinkingLevel.MINIMAL,
    low: ThinkingLevel.LOW,
    medium: ThinkingLevel.MEDIUM,
    high: ThinkingLevel.HIGH,
  }
  return map[level]
}

function partToGemini(part: ContentPart) {
  if (part.type === 'text') {
    return { text: part.text }
  }
  return {
    inlineData: {
      mimeType: part.mimeType,
      data: part.dataBase64,
    },
  }
}

function turnsToContents(turns: Turn[]) {
  return turns.map((turn) => ({
    role: turn.role === 'assistant' ? 'model' : 'user',
    parts: turn.parts.map(partToGemini),
  }))
}

function redactKey(text: string): string {
  const key = config.geminiApiKey
  if (!key) return text
  return text.split(key).join('[REDACTED_API_KEY]')
}

function mapError(err: unknown): Error {
  const raw = err instanceof Error ? err.message : String(err)
  const msg = redactKey(raw)
  const lower = msg.toLowerCase()
  if (lower.includes('api key') || lower.includes('401') || lower.includes('permission') || lower.includes('billing')) {
    return new Error(
      'Gemini rejected the request (auth or billing). Check that GEMINI_API_KEY is a paid-tier key and restart the server.',
    )
  }
  if (lower.includes('not found') || lower.includes('unknown model') || lower.includes('404')) {
    return new Error('Unknown or unavailable model. Pick another model from the list or press Test.')
  }
  if (lower.includes('429') || lower.includes('rate') || lower.includes('quota')) {
    return new Error('Rate limited by Gemini. Wait a moment and try again.')
  }
  return new Error(msg || 'Gemini request failed.')
}

export function createGeminiProvider(): Provider {
  if (!config.geminiApiKey) {
    throw new Error('GEMINI_API_KEY is required when PROVIDER=gemini')
  }
  const ai = new GoogleGenAI({ apiKey: config.geminiApiKey })

  async function* streamOnce(
    req: StreamRequest,
    withThinking: boolean,
  ): AsyncGenerator<StreamEvent> {
    const thinkingLevel = withThinking ? mapThinking(req.thinking) : undefined
    const stream = await ai.models.generateContentStream({
      model: req.model,
      contents: turnsToContents(req.turns),
      config: {
        systemInstruction: req.system,
        abortSignal: req.signal,
        ...(thinkingLevel
          ? { thinkingConfig: { thinkingLevel } }
          : {}),
      },
    })

    let inputTokens = 0
    let outputTokens = 0
    let cachedTokens = 0

    for await (const chunk of stream) {
      const text = chunk.text
      if (text) yield { type: 'delta', text }

      const usage = chunk.usageMetadata
      if (usage) {
        inputTokens = usage.promptTokenCount ?? inputTokens
        outputTokens =
          (usage.candidatesTokenCount ?? 0) + (usage.thoughtsTokenCount ?? 0) || outputTokens
        cachedTokens = usage.cachedContentTokenCount ?? cachedTokens
      }
    }

    yield {
      type: 'usage',
      usage: {
        inputTokens,
        outputTokens,
        cachedTokens,
        estimatedCost: estimateCost(req.model, inputTokens, outputTokens, cachedTokens),
        model: req.model,
      },
    }
  }

  return {
    name: 'gemini',

    async *stream(req: StreamRequest): AsyncGenerator<StreamEvent> {
      try {
        yield* streamOnce(req, true)
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        if (/thinking/i.test(msg) && req.thinking && req.thinking !== 'default') {
          yield {
            type: 'notice',
            text: 'This model rejected the thinking level; retrying without it.',
          }
          try {
            yield* streamOnce(req, false)
            return
          } catch (err2) {
            throw mapError(err2)
          }
        }
        throw mapError(err)
      }
    },

    async listModels() {
      const names: string[] = []
      const pager = await ai.models.list()
      for await (const model of pager) {
        const name = (model.name || '').replace(/^models\//, '')
        if (name.startsWith('gemini')) names.push(name)
      }
      return names.sort()
    },

    async test(model: string) {
      const start = Date.now()
      try {
        const result = await ai.models.generateContent({
          model,
          contents: 'Reply with exactly: ok',
        })
        const text = result.text || ''
        const usage = result.usageMetadata
        const inputTokens = usage?.promptTokenCount ?? 0
        const outputTokens =
          (usage?.candidatesTokenCount ?? 0) + (usage?.thoughtsTokenCount ?? 0)
        return {
          ok: /ok/i.test(text) || text.length > 0,
          latencyMs: Date.now() - start,
          usage: {
            inputTokens,
            outputTokens,
            estimatedCost: estimateCost(model, inputTokens, outputTokens),
            model,
          },
        }
      } catch (err) {
        return {
          ok: false,
          error: mapError(err).message,
          latencyMs: Date.now() - start,
        }
      }
    },
  }
}
