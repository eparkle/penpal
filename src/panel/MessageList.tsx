import { useEffect, useRef, useState } from 'react'
import type { AskMode, ChatMessage } from '../types'
import { splitReadBlock } from '../lib/mathMarkdown'
import { MathMarkdown } from './MathMarkdown'

interface Props {
  messages: ChatMessage[]
  onReask: (reading: string) => void
  onQuickAction: (mode: AskMode, prompt: string) => void
  streaming: boolean
}

export function MessageList({ messages, onReask, onQuickAction, streaming }: Props) {
  const bottomRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, streaming])

  const lastAssistantIdx = [...messages]
    .map((m, i) => ({ m, i }))
    .reverse()
    .find((x) => x.m.role === 'assistant')?.i

  return (
    <div className="message-list">
      {messages.length === 0 && (
        <div className="empty-ask">
          Draw on the board, select a region (or whole board), then ask a question.
        </div>
      )}
      {messages.map((msg, idx) =>
        msg.role === 'user' ? (
          <UserBubble key={msg.id} message={msg} />
        ) : (
          <AssistantBubble
            key={msg.id}
            message={msg}
            showActions={idx === lastAssistantIdx && !streaming}
            onReask={onReask}
            onQuickAction={onQuickAction}
          />
        ),
      )}
      <div ref={bottomRef} />
    </div>
  )
}

function UserBubble({ message }: { message: ChatMessage }) {
  const src = message.localImageUrl || message.imageUrl
  return (
    <div className="bubble user">
      {src && (
        <a href={src} target="_blank" rel="noreferrer" className="thumb-link">
          <img src={src} alt="Selected board region" className="thumb" />
        </a>
      )}
      <div className="bubble-body">{message.content}</div>
      {message.mode && <span className={`mode-badge ${message.mode}`}>{message.mode}</span>}
    </div>
  )
}

function AssistantBubble({
  message,
  showActions,
  onReask,
  onQuickAction,
}: {
  message: ChatMessage
  showActions: boolean
  onReask: (reading: string) => void
  onQuickAction: (mode: AskMode, prompt: string) => void
}) {
  const parsed = splitReadBlock(message.content)
  const initialReading = message.transcription ?? parsed.reading ?? ''
  const [open, setOpen] = useState(true)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(initialReading)

  useEffect(() => {
    if (!editing) setDraft(message.transcription ?? parsed.reading ?? '')
  }, [message.transcription, message.content, editing, parsed.reading])

  const reading = editing ? draft : message.transcription ?? parsed.reading
  const answer = parsed.answer

  return (
    <div className={`bubble assistant ${message.streaming ? 'streaming' : ''}`}>
      {(reading || parsed.readingOpen) && (
        <div className="read-block">
          <button type="button" className="read-toggle" onClick={() => setOpen((v) => !v)}>
            {open ? '▾' : '▸'} What I read{parsed.readingOpen ? '…' : ''}
          </button>
          {open && (
            <div className="read-body">
              {editing ? (
                <textarea
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  rows={6}
                />
              ) : (
                <MathMarkdown content={reading || ''} />
              )}
              <div className="read-actions">
                {!editing ? (
                  <button type="button" className="btn ghost" onClick={() => setEditing(true)}>
                    Edit
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      className="btn primary"
                      onClick={() => {
                        setEditing(false)
                        onReask(draft)
                      }}
                    >
                      Re-ask with this reading
                    </button>
                    <button
                      type="button"
                      className="btn ghost"
                      onClick={() => {
                        setEditing(false)
                        setDraft(initialReading)
                      }}
                    >
                      Cancel
                    </button>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="bubble-body">
        <MathMarkdown content={answer} />
      </div>

      {(message.model || message.estimated_cost != null) && (
        <div className="meta-line">
          {[
            message.model,
            message.input_tokens != null && message.output_tokens != null
              ? `${message.input_tokens + message.output_tokens} tokens`
              : null,
            message.estimated_cost != null
              ? `est. $${message.estimated_cost.toFixed(4)}`
              : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </div>
      )}

      {showActions && (
        <div className="quick-actions">
          <button
            type="button"
            className="btn ghost"
            onClick={() => onQuickAction('nudge', 'Another hint, please.')}
          >
            Another hint
          </button>
          <button
            type="button"
            className="btn ghost"
            onClick={() => onQuickAction('explain', 'Explain fully.')}
          >
            Explain fully
          </button>
        </div>
      )}
    </div>
  )
}
