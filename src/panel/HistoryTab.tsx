import type { ThreadSummary } from '../types'

interface Props {
  threads: ThreadSummary[]
  activeThreadId: string | null
  onOpen: (id: string) => void
  onDelete: (id: string) => void
}

export function HistoryTab({ threads, activeThreadId, onOpen, onDelete }: Props) {
  if (!threads.length) {
    return <div className="empty-tab">No questions yet on this board.</div>
  }

  return (
    <div className="history-list">
      {threads.map((t) => (
        <div
          key={t.id}
          className={`history-item ${activeThreadId === t.id ? 'active' : ''}`}
        >
          <button type="button" className="history-main" onClick={() => onOpen(t.id)}>
            <div className="history-title">{t.title}</div>
            <div className="history-meta">
              {formatTime(t.created_at)} · {scopeLabel(t.region)} · {t.messageCount} messages
            </div>
          </button>
          <button
            type="button"
            className="btn ghost danger-text"
            onClick={() => onDelete(t.id)}
            aria-label="Delete thread"
          >
            Delete
          </button>
        </div>
      ))}
    </div>
  )
}

function scopeLabel(region: ThreadSummary['region']) {
  if (region.kind === 'region') return 'Region'
  if (region.kind === 'board') return 'Whole board'
  return 'No board'
}

function formatTime(iso: string) {
  try {
    return new Date(iso.endsWith('Z') || iso.includes('+') ? iso : `${iso}Z`).toLocaleString(
      undefined,
      { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' },
    )
  } catch {
    return iso
  }
}
