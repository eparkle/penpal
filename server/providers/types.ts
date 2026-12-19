import type { ThinkingLevelName } from '../config.js'
import type { TokenUsage } from '../types.js'

export type ContentPart =
  | { type: 'text'; text: string }
  | { type: 'image'; mimeType: string; dataBase64: string }
  | { type: 'file'; mimeType: string; dataBase64: string; name?: string }

export interface Turn {
  role: 'user' | 'assistant'
  parts: ContentPart[]
}

export interface StreamRequest {
  model: string
  system: string
  turns: Turn[]
  thinking?: ThinkingLevelName
  signal?: AbortSignal
}

export type StreamEvent =
  | { type: 'delta'; text: string }
  | { type: 'notice'; text: string }
  | { type: 'usage'; usage: TokenUsage }

export interface Provider {
  name: string
  stream(req: StreamRequest): AsyncGenerator<StreamEvent>
  listModels(): Promise<string[]>
  test(model: string): Promise<{
    ok: boolean
    error?: string
    latencyMs: number
    usage?: TokenUsage
  }>
}
