import { Router } from 'express'
import fs from 'node:fs'
import path from 'node:path'
import { config } from '../config.js'
import { getDb } from '../db.js'
import type { MessageRow, ThreadRow } from '../types.js'

export const threadsRouter = Router()

threadsRouter.get('/boards/:boardId/threads', (req, res) => {
  const db = getDb()
  const board = db.prepare(`SELECT id FROM boards WHERE id = ?`).get(req.params.boardId)
  if (!board) {
    res.status(404).json({ error: 'Board not found' })
    return
  }

  const rows = db
    .prepare(
      `SELECT t.*,
         (SELECT COUNT(*) FROM messages m WHERE m.thread_id = t.id) AS message_count,
         (SELECT content FROM messages m WHERE m.thread_id = t.id AND m.role = 'user' ORDER BY m.rowid ASC LIMIT 1) AS first_question
       FROM threads t
       WHERE t.board_id = ?
       ORDER BY t.created_at DESC`,
    )
    .all(req.params.boardId) as Array<
    ThreadRow & { message_count: number; first_question: string | null }
  >

  const threads = rows.map((t) => ({
    id: t.id,
    board_id: t.board_id,
    title: t.title,
    created_at: t.created_at,
    region: JSON.parse(t.region_json),
    messageCount: t.message_count,
    firstQuestion: t.first_question,
  }))

  res.json({ threads })
})

threadsRouter.get('/threads/:id', (req, res) => {
  const db = getDb()
  const thread = db.prepare(`SELECT * FROM threads WHERE id = ?`).get(req.params.id) as
    | ThreadRow
    | undefined
  if (!thread) {
    res.status(404).json({ error: 'Thread not found' })
    return
  }
  const messages = db
    .prepare(
      `SELECT id, thread_id, role, content, mode, transcription, image_name, model,
              input_tokens, output_tokens, estimated_cost, created_at
       FROM messages WHERE thread_id = ? ORDER BY rowid ASC`,
    )
    .all(thread.id) as MessageRow[]

  res.json({
    thread: {
      id: thread.id,
      board_id: thread.board_id,
      title: thread.title,
      created_at: thread.created_at,
      region: JSON.parse(thread.region_json),
    },
    messages: messages.map((m) => ({
      ...m,
      imageUrl: m.image_name ? `/api/messages/${m.id}/image` : null,
    })),
  })
})

threadsRouter.delete('/threads/:id', (req, res) => {
  const db = getDb()
  const thread = db.prepare(`SELECT * FROM threads WHERE id = ?`).get(req.params.id) as
    | ThreadRow
    | undefined
  if (!thread) {
    res.status(404).json({ error: 'Thread not found' })
    return
  }
  const images = db
    .prepare(`SELECT image_name FROM messages WHERE thread_id = ? AND image_name IS NOT NULL`)
    .all(thread.id) as Array<{ image_name: string }>

  db.prepare(`DELETE FROM threads WHERE id = ?`).run(thread.id)
  for (const row of images) {
    try {
      fs.unlinkSync(path.join(config.imagesDir, row.image_name))
    } catch {
      /* ignore */
    }
  }
  res.json({ ok: true })
})

threadsRouter.get('/messages/:id/image', (req, res) => {
  const db = getDb()
  const msg = db
    .prepare(`SELECT image_name FROM messages WHERE id = ?`)
    .get(req.params.id) as { image_name: string | null } | undefined
  if (!msg?.image_name) {
    res.status(404).json({ error: 'Image not found' })
    return
  }
  const filePath = path.join(config.imagesDir, msg.image_name)
  if (!fs.existsSync(filePath)) {
    res.status(404).json({ error: 'Image file missing' })
    return
  }
  const ext = path.extname(msg.image_name).toLowerCase()
  const mime =
    ext === '.jpg' || ext === '.jpeg'
      ? 'image/jpeg'
      : ext === '.webp'
        ? 'image/webp'
        : 'image/png'
  res.setHeader('Content-Type', mime)
  res.setHeader('Cache-Control', 'private, max-age=3600')
  fs.createReadStream(filePath).pipe(res)
})
