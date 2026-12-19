import { useRef, useState } from 'react'
import type { DocumentInfo } from '../types'

interface Props {
  documents: DocumentInfo[]
  activeTextChars: number
  contextCharBudget: number
  retrievalWillApply: boolean
  onUpload: (files: FileList | File[]) => Promise<void>
  onToggle: (id: string, active: boolean) => void
  onDelete: (id: string) => void
  errors: string[]
}

export function MaterialsTab({
  documents,
  activeTextChars,
  contextCharBudget,
  retrievalWillApply,
  onUpload,
  onToggle,
  onDelete,
  errors,
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const [busy, setBusy] = useState(false)

  const handleFiles = async (files: FileList | File[] | null) => {
    if (!files || !files.length) return
    setBusy(true)
    try {
      await onUpload(files)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="materials">
      <div
        className={`dropzone ${dragging ? 'dragging' : ''}`}
        onDragOver={(e) => {
          e.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDragging(false)
          void handleFiles(e.dataTransfer.files)
        }}
        onClick={() => inputRef.current?.click()}
      >
        <p>Drop PDFs or images here, or click to browse</p>
        <input
          ref={inputRef}
          type="file"
          accept=".pdf,image/png,image/jpeg,image/webp,image/gif"
          multiple
          hidden
          onChange={(e) => void handleFiles(e.target.files)}
        />
      </div>

      {busy && <div className="muted">Uploading…</div>}

      <div className="materials-stats">
        Active text ≈ {Math.round(activeTextChars / 4).toLocaleString()} tokens (
        {activeTextChars.toLocaleString()} chars)
        {retrievalWillApply && (
          <div className="banner warn tight">
            Over the {contextCharBudget.toLocaleString()}-char budget — keyword retrieval will
            select pages.
          </div>
        )}
      </div>

      {errors.map((err) => (
        <div key={err} className="banner warn tight">
          {err}
        </div>
      ))}

      <div className="doc-list">
        {documents.map((doc) => (
          <div key={doc.id} className="doc-item">
            <div className="doc-info">
              <div className="doc-name">{doc.name}</div>
              <div className="doc-meta">
                {doc.kind === 'pdf'
                  ? `${doc.page_count} page${doc.page_count === 1 ? '' : 's'} · ${formatBytes(doc.size_bytes)}`
                  : formatBytes(doc.size_bytes)}
              </div>
              {doc.scanned === 1 && (
                <div className="banner warn tight">
                  No extractable text — will be sent as a file
                </div>
              )}
            </div>
            <label className="check">
              <input
                type="checkbox"
                checked={doc.active === 1}
                onChange={(e) => onToggle(doc.id, e.target.checked)}
              />
              Use as context
            </label>
            <button type="button" className="btn ghost danger-text" onClick={() => onDelete(doc.id)}>
              Delete
            </button>
          </div>
        ))}
        {!documents.length && <div className="empty-tab">No materials uploaded yet.</div>}
      </div>
    </div>
  )
}

function formatBytes(n: number) {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / (1024 * 1024)).toFixed(1)} MB`
}
