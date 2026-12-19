/** Estimated $/1M tokens. Third-party figures — label as estimates in UI. */
const PRICES: Record<string, { input: number; output: number }> = {
  'gemini-4-hydrogen': { input: 1.5, output: 7.5 },
  'gemini-4-neon': { input: 3, output: 15 },
  'gemini-4-carbon': { input: 4, output: 20 },
  'gemini-4-argon': { input: 4, output: 20 },
  'gemini-3.8-flash': { input: 0.75, output: 3.75 },
}

const DEFAULT_PRICE = { input: 2, output: 10 }

export function priceForModel(model: string): { input: number; output: number } {
  const key = Object.keys(PRICES).find((k) => model === k || model.startsWith(k))
  return key ? PRICES[key]! : DEFAULT_PRICE
}

export function estimateCost(
  model: string,
  inputTokens: number,
  outputTokens: number,
  cachedTokens = 0,
): number {
  const price = priceForModel(model)
  // Cached input billed at ~10% of input (common Gemini caching discount estimate)
  const billableInput = Math.max(0, inputTokens - cachedTokens) + cachedTokens * 0.1
  return (billableInput * price.input + outputTokens * price.output) / 1_000_000
}
