import { config } from '../config.js'
import { createGeminiProvider } from './gemini.js'
import { createMockProvider } from './mock.js'
import type { Provider } from './types.js'

let provider: Provider | null = null

export function getProvider(): Provider {
  if (provider) return provider
  if (config.provider === 'gemini') {
    provider = createGeminiProvider()
  } else {
    provider = createMockProvider()
  }
  return provider
}

export type { Provider, StreamEvent, StreamRequest, Turn, ContentPart } from './types.js'
