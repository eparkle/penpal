import { Router } from 'express'
import { v4 as uuid } from 'uuid'
import fs from 'node:fs'
import path from 'node:path'
import { config } from '../config.js'
import { getDb } from '../db.js'
import type { BoardRow, DocumentRow, MessageRow, ThreadRow } from '../types.js'

export const boardsRouter = Router()

boardsRouter.get('/boards', (_req, res) => {
  const db = getDb()
  const boards = db
    .prepare(
      `SELECT id, name, created_at, updated_at FROM boards ORDER BY created_at ASC`,
    )
    .all()
  res.json({ boards })
})

boardsRouter.post('/boards', (req, res) => {
  const db = getDb()
  const name =
    typeof req.body?.name === 'string' && req.body.name.trim()
      ? req.body.name.trim()
      : `Board ${(db.prepare('SELECT COUNT(*) AS n FROM boards').get() as { n: number }).n + 1}`
  const id = uuid()
  db.prepare(`INSERT INTO boards (id, name, snapshot) VALUES (?, ?, NULL)`).run(id, name)
  const board = db
    .prepare(`SELECT id, name, created_at, updated_at FROM boards WHERE id = ?`)
    .get(id)
  res.status(201).json({ board })
})

boardsRouter.get('/boards/:id', (req, res) => {
  const db = getDb()
  const board = db.prepare(`SELECT * FROM boards WHERE id = ?`).get(req.params.id) as
    | BoardRow
    | undefined
  if (!board) {
    res.status(404).json({ error: 'Board not found' })
    return
  }
  let snapshot: unknown = null
  if (board.snapshot) {
    try {
      snapshot = JSON.parse(board.snapshot)
    } catch {
      snapshot = null
    }
  }
  res.json({
    board: {
      id: board.id,
      name: board.name,
      created_at: board.created_at,
      updated_at: board.updated_at,
      snapshot,
    },
  })
})

boardsRouter.put('/boards/:id/snapshot', (req, res) => {
  const db = getDb()
  const board = db.prepare(`SELECT id FROM boards WHERE id = ?`).get(req.params.id)
  if (!board) {
    res.status(404).json({ error: 'Board not found' })
    return
  }
  const snapshot = req.body?.snapshot
  if (snapshot === undefined) {
    res.status(400).json({ error: 'snapshot is required' })
    return
  }
  db.prepare(
    `UPDATE boards SET snapshot = ?, updated_at = datetime('now') WHERE id = ?`,
  ).run(JSON.stringify(snapshot), req.params.id)
  res.json({ ok: true })
})

boardsRouter.patch('/boards/:id', (req, res) => {
  const db = getDb()
  const board = db.prepare(`SELECT id FROM boards WHERE id = ?`).get(req.params.id)
  if (!board) {
    res.status(404).json({ error: 'Board not found' })
    return
  }
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : ''
  if (!name) {
    res.status(400).json({ error: 'name is required' })
    return
  }
  db.prepare(
    `UPDATE boards SET name = ?, updated_at = datetime('now') WHERE id = ?`,
  ).run(name, req.params.id)
  const updated = db
    .prepare(`SELECT id, name, created_at, updated_at FROM boards WHERE id = ?`)
    .get(req.params.id)
  res.json({ board: updated })
})

boardsRouter.delete('/boards/:id', (req, res) => {
  const db = getDb()
  const count = (db.prepare(`SELECT COUNT(*) AS n FROM boards`).get() as { n: number }).n
  if (count <= 1) {
    res.status(400).json({ error: 'Cannot delete the last board' })
    return
  }
  const board = db.prepare(`SELECT id FROM boards WHERE id = ?`).get(req.params.id)
  if (!board) {
    res.status(404).json({ error: 'Board not found' })
    return
  }

  const docs = db
    .prepare(`SELECT * FROM documents WHERE board_id = ?`)
    .all(req.params.id) as DocumentRow[]
  const threads = db
    .prepare(`SELECT * FROM threads WHERE board_id = ?`)
    .all(req.params.id) as ThreadRow[]
  const messageImages: string[] = []
  for (const t of threads) {
    const msgs = db
      .prepare(`SELECT image_name FROM messages WHERE thread_id = ? AND image_name IS NOT NULL`)
      .all(t.id) as Array<Pick<MessageRow, 'image_name'>>
    for (const m of msgs) {
      if (m.image_name) messageImages.push(m.image_name)
    }
  }

  db.prepare(`DELETE FROM boards WHERE id = ?`).run(req.params.id)

  for (const doc of docs) {
    try {
      fs.unlinkSync(path.join(config.uploadsDir, doc.stored_name))
    } catch {
      /* ignore */
    }
  }
  for (const name of messageImages) {
    try {
      fs.unlinkSync(path.join(config.imagesDir, name))
    } catch {
      /* ignore */
    }
  }

  res.json({ ok: true })
})
