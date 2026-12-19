import type { AskMode, RegionScope } from '../types'

type ScopeChoice = 'region' | 'board' | 'none'

interface Props {
  scope: ScopeChoice
  onScopeChange: (s: ScopeChoice) => void
  mode: AskMode
  onModeChange: (m: AskMode) => void
  question: string
  onQuestionChange: (q: string) => void
  onSend: () => void
  onStop: () => void
  streaming: boolean
  threadLocked: boolean
  threadRegion: RegionScope | null
  onNewQuestion: () => void
  hasRegion: boolean
  onStartRegion: () => void
  disabled?: boolean
}

export function Composer({
  scope,
  onScopeChange,
  mode,
  onModeChange,
  question,
  onQuestionChange,
  onSend,
  onStop,
  streaming,
  threadLocked,
  threadRegion,
  onNewQuestion,
  hasRegion,
  onStartRegion,
  disabled,
}: Props) {
  const scopeLabel =
    threadRegion?.kind === 'region'
      ? 'a selected region'
      : threadRegion?.kind === 'board'
        ? 'the whole board'
        : 'no board image'

  return (
    <div className="composer">
      {threadLocked ? (
        <div className="followup-bar">
          <span>Following up on: {scopeLabel}</span>
          <button type="button" className="btn ghost" onClick={onNewQuestion}>
            New question
          </button>
        </div>
      ) : (
        <div className="scope-row">
          <ScopeButton
            active={scope === 'region'}
            onClick={() => {
              onScopeChange('region')
              if (!hasRegion) onStartRegion()
            }}
            label="Region"
          />
          <ScopeButton
            active={scope === 'board'}
            onClick={() => onScopeChange('board')}
            label="Whole board"
          />
          <ScopeButton
            active={scope === 'none'}
            onClick={() => onScopeChange('none')}
            label="No board"
          />
        </div>
      )}

      <div className="mode-row">
        <button
          type="button"
          className={`mode-toggle ${mode === 'nudge' ? 'active' : ''}`}
          onClick={() => onModeChange('nudge')}
        >
          Nudge
        </button>
        <button
          type="button"
          className={`mode-toggle ${mode === 'explain' ? 'active' : ''}`}
          onClick={() => onModeChange('explain')}
        >
          Explain
        </button>
      </div>

      <textarea
        className="question-input"
        placeholder={
          mode === 'nudge'
            ? 'Ask for a hint… (Enter to send, Shift+Enter for newline)'
            : 'Ask for a full explanation…'
        }
        value={question}
        rows={3}
        disabled={disabled}
        onChange={(e) => onQuestionChange(e.target.value)}
        onKeyDown={(e) => {
          // Keep focus keys out of tldraw shortcuts while composing
          e.stopPropagation()
          if (streaming) return
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault()
            onSend()
          }
        }}
      />

      <div className="composer-actions">
        {streaming ? (
          <button type="button" className="btn danger" onClick={onStop}>
            Stop
          </button>
        ) : (
          <button
            type="button"
            className="btn primary"
            onClick={onSend}
            disabled={disabled || !question.trim()}
          >
            Send
          </button>
        )}
      </div>
    </div>
  )
}

function ScopeButton({
  active,
  onClick,
  label,
}: {
  active: boolean
  onClick: () => void
  label: string
}) {
  return (
    <button type="button" className={`scope-btn ${active ? 'active' : ''}`} onClick={onClick}>
      {label}
    </button>
  )
}
