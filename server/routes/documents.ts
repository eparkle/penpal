import { Router } from 'express'
import fs from 'node:fs'
import path from 'node:path'
import multer from 'multer'
import { v4 as uuid } from 'uuid'
import { config } from '../config.js'
import { getDb } from '../db.js'
import { extractPdfText } from '../pdf.js'
import type { DocumentRow } from '../types.js'

export const documentsRouter = Router()

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 40 * 1024 * 1024, files: 12 },
})

const IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif'])

function extFor(mime: string, original: string): string {
  if (mime === 'application/pdf') return '.pdf'
  if (mime === 'image/png') return '.png'
  if (mime === 'image/jpeg') return '.jpg'
  if (mime === 'image/webp') return '.webp'
  if (mime === 'image/gif') return '.gif'
  const fromName = path.extname(original)
  return fromName || '.bin'
}

documentsRouter.get('/boards/:boardId/documents', (req, res) => {
  const db = getDb()
  const board = db.prepare(`SELECT id FROM boards WHERE id = ?`).get(req.params.boardId)
  if (!board) {
    res.status(404).json({ error: 'Board not found' })
    return
  }
  const documents = db
    .prepare(
      `SELECT id, board_id, name, kind, mime_type, size_bytes, page_count, text_chars, active, scanned, created_at
       FROM documents WHERE board_id = ? ORDER BY created_at ASC`,
    )
    .all(req.params.boardId)
  const activeTextChars = (
    db
      .prepare(
        `SELECT COALESCE(SUM(text_chars), 0) AS n FROM documents
         WHERE board_id = ? AND active = 1 AND kind = 'pdf' AND scanned = 0`,
      )
      .get(req.params.boardId) as { n: number }
  ).n
  res.json({
    documents,
    activeTextChars,
    contextCharBudget: config.contextCharBudget,
    retrievalWillApply: activeTextChars > config.contextCharBudget,
  })
})

documentsRouter.post(
  '/boards/:boardId/documents',
  upload.array('files'),
  async (req, res) => {
    const db = getDb()
    const boardId = req.params.boardId
    const board = db.prepare(`SELECT id FROM boards WHERE id = ?`).get(boardId)
    if (!board) {
      res.status(404).json({ error: 'Board not found' })
      return
    }

    const files = (req.files as Express.Multer.File[]) || []
    if (!files.length) {
      res.status(400).json({ error: 'No files uploaded', results: [] })
      return
    }

    const results: Array<{
      ok: boolean
      name: string
      document?: DocumentRow
      error?: string
    }> = []

    for (const file of files) {
      const originalName = file.originalname || 'upload'
      try {
        const isPdf =
          file.mimetype === 'application/pdf' ||
          originalName.toLowerCase().endsWith('.pdf')
        const isImage = IMAGE_MIMES.has(file.mimetype)

        if (!isPdf && !isImage) {
          results.push({
            ok: false,
            name: originalName,
            error: 'Only PDF and image files (png, jpg, webp, gif) are allowed',
          })
          continue
        }

        if (isPdf) {
          const head = file.buffer.subarray(0, 5).toString('utf8')
          if (head !== '%PDF-') {
            results.push({
              ok: false,
              name: originalName,
              error: 'File does not look like a PDF (%PDF- header missing)',
            })
            continue
          }
        }

        const id = uuid()
        const storedName = `${id}${extFor(file.mimetype, originalName)}`
        const dest = path.join(config.uploadsDir, storedName)
        fs.writeFileSync(dest, file.buffer)

        let pageCount = 0
        let textChars = 0
        let scanned = 0
        const kind = isPdf ? 'pdf' : 'image'

        if (isPdf) {
          try {
            const extracted = await extractPdfText(dest)
            pageCount = extracted.pageCount
            const insertPage = db.prepare(
              `INSERT INTO pages (id, document_id, page_number, text) VALUES (?, ?, ?, ?)`,
            )
            const insertDoc = db.prepare(
              `INSERT INTO documents
               (id, board_id, name, kind, mime_type, stored_name, size_bytes, page_count, text_chars, active, scanned)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
            )

            textChars = extracted.pages.reduce((n, p) => n + p.text.length, 0)
            const avg = pageCount > 0 ? textChars / pageCount : 0
            scanned = avg < 40 ? 1 : 0

            insertDoc.run(
              id,
              boardId,
              originalName,
              kind,
              file.mimetype || 'application/pdf',
              storedName,
              file.size,
              pageCount,
              textChars,
              scanned,
            )
            for (const page of extracted.pages) {
              insertPage.run(uuid(), id, page.pageNumber, page.text)
            }
          } catch (err) {
            try {
              fs.unlinkSync(dest)
            } catch {
              /* ignore */
            }
            results.push({
              ok: false,
              name: originalName,
              error: err instanceof Error ? err.message : 'PDF extraction failed',
            })
            continue
          }
        } else {
          pageCount = 1
          db.prepare(
            `INSERT INTO documents
             (id, board_id, name, kind, mime_type, stored_name, size_bytes, page_count, text_chars, active, scanned)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 1, 0)`,
          ).run(
            id,
            boardId,
            originalName,
            kind,
            file.mimetype,
            storedName,
            file.size,
            pageCount,
          )
        }

        const document = db
          .prepare(
            `SELECT id, board_id, name, kind, mime_type, size_bytes, page_count, text_chars, active, scanned, created_at
             FROM documents WHERE id = ?`,
          )
          .get(id) as DocumentRow
        results.push({ ok: true, name: originalName, document })
      } catch (err) {
        results.push({
          ok: false,
          name: originalName,
          error: err instanceof Error ? err.message : 'Upload failed',
        })
      }
    }

    res.status(201).json({ results })
  },
)

documentsRouter.patch('/documents/:id', (req, res) => {
  const db = getDb()
  const doc = db.prepare(`SELECT * FROM documents WHERE id = ?`).get(req.params.id) as
    | DocumentRow
    | undefined
  if (!doc) {
    res.status(404).json({ error: 'Document not found' })
    return
  }
  if (typeof req.body?.active === 'boolean') {
    db.prepare(`UPDATE documents SET active = ? WHERE id = ?`).run(
      req.body.active ? 1 : 0,
      req.params.id,
    )
  }
  const updated = db
    .prepare(
      `SELECT id, board_id, name, kind, mime_type, size_bytes, page_count, text_chars, active, scanned, created_at
       FROM documents WHERE id = ?`,
    )
    .get(req.params.id)
  res.json({ document: updated })
})

documentsRouter.delete('/documents/:id', (req, res) => {
  const db = getDb()
  const doc = db.prepare(`SELECT * FROM documents WHERE id = ?`).get(req.params.id) as
    | DocumentRow
    | undefined
  if (!doc) {
    res.status(404).json({ error: 'Document not found' })
    return
  }
  db.prepare(`DELETE FROM documents WHERE id = ?`).run(req.params.id)
  try {
    fs.unlinkSync(path.join(config.uploadsDir, doc.stored_name))
  } catch {
    /* ignore */
  }
  res.json({ ok: true })
})
