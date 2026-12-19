import path from 'node:path'
import { fileURLToPath } from 'node:url'
import dotenv from 'dotenv'

dotenv.config()

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

export type ThinkingLevelName = 'default' | 'minimal' | 'low' | 'medium' | 'high'

export type ProviderName = 'mock' | 'gemini'

function envString(name: string, fallback: string): string {
  const value = process.env[name]
  return value && value.trim() ? value.trim() : fallback
}

function envInt(name: string, fallback: number): number {
  const raw = process.env[name]
  if (!raw) return fallback
  const n = Number.parseInt(raw, 10)
  return Number.isFinite(n) ? n : fallback
}

function envThinking(name: string, fallback: ThinkingLevelName): ThinkingLevelName {
  const raw = envString(name, fallback).toLowerCase()
  const allowed: ThinkingLevelName[] = ['default', 'minimal', 'low', 'medium', 'high']
  return (allowed.includes(raw as ThinkingLevelName) ? raw : fallback) as ThinkingLevelName
}

const providerRaw = envString('PROVIDER', 'mock').toLowerCase()
const provider: ProviderName = providerRaw === 'gemini' ? 'gemini' : 'mock'

export const config = {
  root,
  host: envString('HOST', '127.0.0.1'),
  port: envInt('PORT', 8787),
  provider,
  geminiApiKey: process.env.GEMINI_API_KEY?.trim() || process.env.GOOGLE_API_KEY?.trim() || '',
  defaultModel: envString('DEFAULT_MODEL', 'gemini-4-hydrogen'),
  contextCharBudget: envInt('CONTEXT_CHAR_BUDGET', 100_000),
  thinking: {
    nudge: envThinking('THINKING_NUDGE', 'medium'),
    explain: envThinking('THINKING_EXPLAIN', 'high'),
  },
  dataDir: path.join(root, 'data'),
  dbPath: path.join(root, 'data', 'board-tutor.sqlite'),
  uploadsDir: path.join(root, 'data', 'uploads'),
  imagesDir: path.join(root, 'data', 'question-images'),
  knownModels: ['gemini-4-hydrogen', 'gemini-4-neon'] as const,
  maxImageBytes: 12 * 1024 * 1024,
  maxJsonBodyBytes: 100 * 1024 * 1024,
}

export function hasApiKey(): boolean {
  return Boolean(config.geminiApiKey)
}
