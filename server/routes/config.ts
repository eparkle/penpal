import { Router } from 'express'
import { config, hasApiKey } from '../config.js'
import { getProvider } from '../providers/index.js'
import { isValidModelName } from '../util.js'
import { getDb } from '../db.js'

export const configRouter = Router()

configRouter.get('/config', (_req, res) => {
  res.json({
    provider: config.provider,
    hasApiKey: hasApiKey(),
    defaultModel: config.defaultModel,
    knownModels: config.knownModels,
    thinking: config.thinking,
    contextCharBudget: config.contextCharBudget,
  })
})

configRouter.get('/models', async (_req, res) => {
  try {
    const models = await getProvider().listModels()
    res.json({ models })
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to list models',
      models: [...config.knownModels],
    })
  }
})

configRouter.post('/test', async (req, res) => {
  const model = typeof req.body?.model === 'string' ? req.body.model : config.defaultModel
  if (!isValidModelName(model)) {
    res.status(400).json({ ok: false, error: 'Invalid model name' })
    return
  }
  try {
    const result = await getProvider().test(model)
    res.json(result)
  } catch (err) {
    res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Test failed',
      latencyMs: 0,
    })
  }
})

configRouter.get('/usage', (_req, res) => {
  const db = getDb()
  const row = db
    .prepare(
      `SELECT
         COALESCE(SUM(estimated_cost), 0) AS cost,
         COALESCE(SUM(input_tokens), 0) AS input_tokens,
         COALESCE(SUM(output_tokens), 0) AS output_tokens,
         COUNT(*) AS answers
       FROM messages
       WHERE role = 'assistant'
         AND created_at >= datetime('now', 'start of month')`,
    )
    .get() as {
    cost: number
    input_tokens: number
    output_tokens: number
    answers: number
  }

  res.json({
    monthEstimatedCost: row.cost,
    inputTokens: row.input_tokens,
    outputTokens: row.output_tokens,
    answerCount: row.answers,
  })
})
