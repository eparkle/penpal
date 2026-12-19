import { Router } from 'express'
import fs from 'node:fs'
import path from 'node:path'
import { v4 as uuid } from 'uuid'
import { config } from '../config.js'
import { buildCourseContext } from '../context.js'
import { getDb } from '../db.js'
import { getProvider, type ContentPart, type Turn } from '../providers/index.js'
import { SYSTEM_PROMPT, buildFinalUserText } from '../prompts.js'
import type { AskMode, MessageRow, RegionScope, ThreadRow } from '../types.js'
import {
  isValidModelName,
  parseDataUrl,
  parseReadBlock,
  parseRegion,
  titleFromQuestion,
} from '../util.js'

export const askRouter = Router()

function writeSse(res: import('express').Response, event: string, data: unknown) {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
}

function buildHistoryTurns(messages: MessageRow[]): Turn[] {
  // Only completed user/assistant pairs; merge same-role neighbours
  const cleaned: Array<{ role: 'user' | 'assistant'; content: string }> = []
  for (const m of messages) {
    if (m.role !== 'user' && m.role !== 'assistant') continue
    // Skip trailing incomplete assistant with empty content
    if (m.role === 'assistant' && !m.content.trim()) continue
    const last = cleaned[cleaned.length - 1]
    if (last && last.role === m.role) {
      last.content += `\n\n${m.content}`
    } else {
      cleaned.push({ role: m.role, content: m.content })
    }
  }

  // Drop a trailing user without assistant reply (current question is added separately)
  if (cleaned.length && cleaned[cleaned.length - 1]!.role === 'user') {
    cleaned.pop()
  }

  // Ensure alternating starting with user
  const turns: Turn[] = []
  for (const m of cleaned) {
    turns.push({
      role: m.role,
      parts: [{ type: 'text', text: m.content }],
    })
  }
  while (turns.length && turns[0]!.role !== 'user') turns.shift()
  return turns
}

askRouter.post('/ask', async (req, res) => {
  const db = getDb()
  const body = req.body || {}
  const boardId = typeof body.boardId === 'string' ? body.boardId : ''
  const question = typeof body.question === 'string' ? body.question.trim() : ''
  const mode: AskMode = body.mode === 'explain' ? 'explain' : 'nudge'
  const region = parseRegion(body.region)
  const model =
    typeof body.model === 'string' && body.model.trim()
      ? body.model.trim()
      : config.defaultModel
  const confirmedReading =
    typeof body.confirmedReading === 'string' ? body.confirmedReading : undefined
  const threadIdIn = typeof body.threadId === 'string' ? body.threadId : undefined

  if (!boardId || !db.prepare(`SELECT id FROM boards WHERE id = ?`).get(boardId)) {
    res.status(400).json({ error: 'Board not found' })
    return
  }
  if (!question) {
    res.status(400).json({ error: 'question is required' })
    return
  }
  if (!region) {
    res.status(400).json({ error: 'Invalid region' })
    return
  }
  if (!isValidModelName(model)) {
    res.status(400).json({ error: 'Invalid model name' })
    return
  }

  let imagePart: ContentPart | null = null
  let imageName: string | null = null
  if (typeof body.image === 'string' && body.image) {
    const parsed = parseDataUrl(body.image)
    if (!parsed) {
      res.status(400).json({ error: 'Image must be a png, jpeg, or webp data URL' })
      return
    }
    if (parsed.buffer.length > config.maxImageBytes) {
      res.status(400).json({ error: 'Image exceeds 12 MB limit' })
      return
    }
    const ext =
      parsed.mimeType === 'image/jpeg'
        ? '.jpg'
        : parsed.mimeType === 'image/webp'
          ? '.webp'
          : '.png'
    imageName = `${uuid()}${ext}`
    fs.writeFileSync(path.join(config.imagesDir, imageName), parsed.buffer)
    imagePart = {
      type: 'image',
      mimeType: parsed.mimeType,
      dataBase64: parsed.buffer.toString('base64'),
    }
  }

  if (region.kind !== 'none' && !imagePart) {
    res.status(400).json({ error: 'Board or region questions require an image' })
    return
  }

  let thread: ThreadRow
  let existingMessages: MessageRow[] = []

  if (threadIdIn) {
    const existing = db.prepare(`SELECT * FROM threads WHERE id = ?`).get(threadIdIn) as
      | ThreadRow
      | undefined
    if (!existing || existing.board_id !== boardId) {
      res.status(400).json({ error: 'Thread not found for this board' })
      return
    }
    thread = existing
    existingMessages = db
      .prepare(`SELECT * FROM messages WHERE thread_id = ? ORDER BY rowid ASC`)
      .all(thread.id) as MessageRow[]
  } else {
    const id = uuid()
    db.prepare(
      `INSERT INTO threads (id, board_id, region_json, title) VALUES (?, ?, ?, ?)`,
    ).run(id, boardId, JSON.stringify(region), titleFromQuestion(question))
    thread = db.prepare(`SELECT * FROM threads WHERE id = ?`).get(id) as ThreadRow
  }

  // Existing threads keep original region for scope display; follow-ups still send fresh image
  const threadRegion = JSON.parse(thread.region_json) as RegionScope

  const userMessageId = uuid()
  db.prepare(
    `INSERT INTO messages (id, thread_id, role, content, mode, transcription, image_name, model)
     VALUES (?, ?, 'user', ?, ?, ?, ?, ?)`,
  ).run(
    userMessageId,
    thread.id,
    question,
    mode,
    confirmedReading ?? null,
    imageName,
    model,
  )

  const context = buildCourseContext({
    boardId,
    question,
    confirmedReading,
  })

  // Course text lives in the system instruction for prompt-cache stability.
  // Inline files + board image + mode/question text are in the final user turn.
  const finalText = buildFinalUserText({
    mode,
    region: threadRegion,
    question,
    confirmedReading,
  })

  const history = buildHistoryTurns(existingMessages)
  const userParts: ContentPart[] = [...context.inlineParts]
  if (imagePart) {
    userParts.push(imagePart)
  }
  userParts.push({ type: 'text', text: finalText })

  const turns: Turn[] = [...history, { role: 'user', parts: userParts }]
  const thinking = mode === 'nudge' ? config.thinking.nudge : config.thinking.explain
  const system =
    SYSTEM_PROMPT +
    (context.textBlock
      ? `\n\n${context.isExcerpt ? 'Note: course materials below may be excerpts.\n\n' : ''}${context.textBlock}`
      : '')

  res.status(200)
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8')
  res.setHeader('Cache-Control', 'no-cache, no-transform')
  res.setHeader('Connection', 'keep-alive')
  res.flushHeaders?.()

  writeSse(res, 'meta', {
    threadId: thread.id,
    userMessageId,
    hasImage: Boolean(imagePart),
    contextPages: context.pagesUsed,
    isExcerpt: context.isExcerpt,
    skipped: context.skipped,
  })

  const abort = new AbortController()
  let clientLeft = false
  let responseEnded = false

  const onClose = () => {
    if (!responseEnded) {
      clientLeft = true
      abort.abort()
    }
  }
  res.on('close', onClose)

  const keepAlive = setInterval(() => {
    if (!responseEnded) res.write(': keep-alive\n\n')
  }, 10_000)

  const assistantId = uuid()
  let assistantText = ''
  let usageSaved: {
    input_tokens: number | null
    output_tokens: number | null
    estimated_cost: number | null
    model: string
  } = {
    input_tokens: null,
    output_tokens: null,
    estimated_cost: null,
    model,
  }

  const saveAssistant = () => {
    const { reading } = parseReadBlock(assistantText)
    const existing = db
      .prepare(`SELECT id FROM messages WHERE id = ?`)
      .get(assistantId) as { id: string } | undefined
    if (existing) {
      db.prepare(
        `UPDATE messages SET content = ?, transcription = ?, input_tokens = ?, output_tokens = ?, estimated_cost = ?, model = ?
         WHERE id = ?`,
      ).run(
        assistantText,
        reading,
        usageSaved.input_tokens,
        usageSaved.output_tokens,
        usageSaved.estimated_cost,
        usageSaved.model,
        assistantId,
      )
    } else {
      db.prepare(
        `INSERT INTO messages
         (id, thread_id, role, content, mode, transcription, image_name, model, input_tokens, output_tokens, estimated_cost)
         VALUES (?, ?, 'assistant', ?, ?, ?, NULL, ?, ?, ?, ?)`,
      ).run(
        assistantId,
        thread.id,
        assistantText,
        mode,
        reading,
        usageSaved.model,
        usageSaved.input_tokens,
        usageSaved.output_tokens,
        usageSaved.estimated_cost,
      )
    }
  }

  try {
    const provider = getProvider()
    for await (const event of provider.stream({
      model,
      system,
      turns,
      thinking,
      signal: abort.signal,
    })) {
      if (clientLeft) break
      if (event.type === 'delta') {
        assistantText += event.text
        writeSse(res, 'delta', { text: event.text })
      } else if (event.type === 'notice') {
        writeSse(res, 'notice', { text: event.text })
      } else if (event.type === 'usage') {
        usageSaved = {
          input_tokens: event.usage.inputTokens,
          output_tokens: event.usage.outputTokens,
          estimated_cost: event.usage.estimatedCost,
          model: event.usage.model,
        }
        writeSse(res, 'usage', event.usage)
      }
    }

    saveAssistant()
    if (!clientLeft) {
      writeSse(res, 'done', { messageId: assistantId })
    }
  } catch (err) {
    // Save partial reply on abort or error
    if (assistantText) saveAssistant()
    const isAbort =
      (err instanceof Error && err.name === 'AbortError') ||
      (err instanceof Error && /abort/i.test(err.message))
    if (!clientLeft) {
      if (isAbort) {
        writeSse(res, 'done', { messageId: assistantId, stopped: true })
      } else {
        writeSse(res, 'error', {
          message: err instanceof Error ? err.message : 'Ask failed',
        })
        if (assistantText) {
          writeSse(res, 'done', { messageId: assistantId, stopped: true })
        }
      }
    }
  } finally {
    clearInterval(keepAlive)
    responseEnded = true
    res.off('close', onClose)
    if (!res.writableEnded) res.end()
  }
})
