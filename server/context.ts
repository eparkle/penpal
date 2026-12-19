import fs from 'node:fs'
import path from 'node:path'
import { config } from './config.js'
import { getDb } from './db.js'
import type { ContentPart } from './providers/types.js'
import type { DocumentRow } from './types.js'

export interface ContextBuildResult {
  textBlock: string
  inlineParts: ContentPart[]
  pagesUsed: number
  isExcerpt: boolean
  skipped: string[]
}

interface PageHit {
  document_id: string
  name: string
  page_number: number
  text: string
  pages_total: number
}

function tokenizeQuery(question: string, confirmedReading?: string): string {
  const raw = `${question} ${confirmedReading || ''}`
  const words = raw
    .toLowerCase()
    .replace(/[^a-z0-9_\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2)
  const unique = [...new Set(words)].slice(0, 24)
  return unique.map((w) => `"${w.replace(/"/g, '')}"`).join(' OR ')
}

function formatDocuments(
  docs: Array<{ name: string; pages_total: number; pages: Array<{ n: number; text: string }> }>,
): string {
  const blocks = docs.map((doc) => {
    const body = doc.pages.map((p) => `[p.${p.n}]\n${p.text}`).join('\n\n')
    return `<document name="${escapeAttr(doc.name)}" pages_total="${doc.pages_total}">\n${body}\n</document>`
  })
  return `<course_materials>\n${blocks.join('\n\n')}\n</course_materials>`
}

function escapeAttr(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')
}

export function buildCourseContext(opts: {
  boardId: string
  question: string
  confirmedReading?: string
}): ContextBuildResult {
  const db = getDb()
  const docs = db
    .prepare(
      `SELECT * FROM documents WHERE board_id = ? AND active = 1 ORDER BY created_at ASC`,
    )
    .all(opts.boardId) as DocumentRow[]

  const skipped: string[] = []
  const textDocs = docs.filter((d) => d.kind === 'pdf' && !d.scanned)
  const scannedPdfs = docs.filter((d) => d.kind === 'pdf' && d.scanned)
  const images = docs.filter((d) => d.kind === 'image')

  const allPages: PageHit[] = []
  for (const doc of textDocs) {
    const pages = db
      .prepare(
        `SELECT page_number, text FROM pages WHERE document_id = ? ORDER BY page_number ASC`,
      )
      .all(doc.id) as Array<{ page_number: number; text: string }>
    for (const p of pages) {
      allPages.push({
        document_id: doc.id,
        name: doc.name,
        page_number: p.page_number,
        text: p.text,
        pages_total: doc.page_count,
      })
    }
  }

  const fullTextLen = allPages.reduce((n, p) => n + p.text.length, 0)
  let selected = allPages
  let isExcerpt = false

  if (fullTextLen > config.contextCharBudget) {
    isExcerpt = true
    const ftsQuery = tokenizeQuery(opts.question, opts.confirmedReading)
    const hitIds = new Set<number>()
    const ranked: PageHit[] = []

    if (ftsQuery) {
      try {
        const rows = db
          .prepare(
            `SELECT p.document_id, d.name, p.page_number, p.text, d.page_count AS pages_total
             FROM pages_fts f
             JOIN pages p ON p.rowid = f.rowid
             JOIN documents d ON d.id = p.document_id
             WHERE pages_fts MATCH ? AND d.board_id = ? AND d.active = 1
             ORDER BY bm25(pages_fts)
             LIMIT 40`,
          )
          .all(ftsQuery, opts.boardId) as PageHit[]
        for (const row of rows) {
          const key = `${row.document_id}:${row.page_number}`
          if (hitIds.has(hashKey(key))) continue
          hitIds.add(hashKey(key))
          ranked.push(row)
        }
      } catch {
        // FTS query can fail on odd tokens; fall through to opening pages
      }
    }

    // Round-robin opening pages for leftover budget
    const byDoc = new Map<string, PageHit[]>()
    for (const p of allPages) {
      const list = byDoc.get(p.document_id) || []
      list.push(p)
      byDoc.set(p.document_id, list)
    }
    const docIds = [...byDoc.keys()]
    let idx = 0
    let guard = 0
    while (guard < allPages.length) {
      const docId = docIds[idx % docIds.length]!
      const list = byDoc.get(docId) || []
      const page = list.shift()
      if (page) {
        const key = hashKey(`${page.document_id}:${page.page_number}`)
        if (!hitIds.has(key)) {
          hitIds.add(key)
          ranked.push(page)
        }
      }
      idx += 1
      guard += 1
      if (docIds.every((id) => (byDoc.get(id) || []).length === 0)) break
    }

    selected = []
    let used = 0
    for (const page of ranked) {
      const next = used + page.text.length
      if (next > config.contextCharBudget && selected.length > 0) break
      selected.push(page)
      used = next
    }
  }

  // Group for formatting
  const grouped = new Map<
    string,
    { name: string; pages_total: number; pages: Array<{ n: number; text: string }> }
  >()
  for (const p of selected) {
    const g = grouped.get(p.document_id) || {
      name: p.name,
      pages_total: p.pages_total,
      pages: [],
    }
    g.pages.push({ n: p.page_number, text: p.text })
    grouped.set(p.document_id, g)
  }

  const textBlock =
    grouped.size > 0
      ? formatDocuments([...grouped.values()].map((g) => ({
          ...g,
          pages: g.pages.sort((a, b) => a.n - b.n),
        })))
      : ''

  const inlineParts: ContentPart[] = []
  let inlineBytes = 0
  const maxInline = 12 * 1024 * 1024

  for (const doc of scannedPdfs.slice(0, 2)) {
    const filePath = path.join(config.uploadsDir, doc.stored_name)
    if (!fs.existsSync(filePath)) {
      skipped.push(`${doc.name} (missing file)`)
      continue
    }
    const buf = fs.readFileSync(filePath)
    if (inlineBytes + buf.length > maxInline) {
      skipped.push(`${doc.name} (inline budget)`)
      continue
    }
    inlineBytes += buf.length
    inlineParts.push({
      type: 'file',
      mimeType: doc.mime_type || 'application/pdf',
      dataBase64: buf.toString('base64'),
      name: doc.name,
    })
  }

  for (const doc of images.slice(0, 6)) {
    const filePath = path.join(config.uploadsDir, doc.stored_name)
    if (!fs.existsSync(filePath)) {
      skipped.push(`${doc.name} (missing file)`)
      continue
    }
    const buf = fs.readFileSync(filePath)
    if (inlineBytes + buf.length > maxInline) {
      skipped.push(`${doc.name} (inline budget)`)
      continue
    }
    inlineBytes += buf.length
    inlineParts.push({
      type: 'image',
      mimeType: doc.mime_type,
      dataBase64: buf.toString('base64'),
    })
  }

  if (scannedPdfs.length > 2) {
    for (const d of scannedPdfs.slice(2)) skipped.push(`${d.name} (scanned PDF cap)`)
  }
  if (images.length > 6) {
    for (const d of images.slice(6)) skipped.push(`${d.name} (image cap)`)
  }

  return {
    textBlock,
    inlineParts,
    pagesUsed: selected.length,
    isExcerpt,
    skipped,
  }
}

function hashKey(s: string): number {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0
  return h
}
