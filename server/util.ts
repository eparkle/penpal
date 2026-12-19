import type { RegionScope } from './types.js'

const MODEL_RE = /^[a-zA-Z0-9._:-]{1,128}$/

export function isValidModelName(model: string): boolean {
  return MODEL_RE.test(model)
}

export function parseRegion(raw: unknown): RegionScope | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  if (r.kind === 'none') return { kind: 'none' }
  if (r.kind === 'board') return { kind: 'board' }
  if (r.kind === 'region') {
    const x = Number(r.x)
    const y = Number(r.y)
    const w = Number(r.w)
    const h = Number(r.h)
    if (![x, y, w, h].every(Number.isFinite) || w <= 0 || h <= 0) return null
    return { kind: 'region', x, y, w, h }
  }
  return null
}

export function parseDataUrl(dataUrl: string): { mimeType: string; buffer: Buffer } | null {
  const m = /^data:(image\/(?:png|jpeg|jpg|webp));base64,(.+)$/i.exec(dataUrl)
  if (!m) return null
  let mimeType = m[1]!.toLowerCase()
  if (mimeType === 'image/jpg') mimeType = 'image/jpeg'
  try {
    const buffer = Buffer.from(m[2]!, 'base64')
    if (!buffer.length) return null
    return { mimeType, buffer }
  } catch {
    return null
  }
}

export function titleFromQuestion(question: string): string {
  const cleaned = question.replace(/\s+/g, ' ').trim()
  if (cleaned.length <= 60) return cleaned || 'Untitled question'
  return `${cleaned.slice(0, 57)}...`
}

export function parseReadBlock(content: string): { reading: string | null; answer: string } {
  const open = content.indexOf('<read>')
  if (open === -1) return { reading: null, answer: content }
  const close = content.indexOf('</read>', open)
  if (close === -1) {
    return {
      reading: content.slice(open + 6),
      answer: '',
    }
  }
  return {
    reading: content.slice(open + 6, close).trim(),
    answer: (content.slice(0, open) + content.slice(close + 7)).trim(),
  }
}
