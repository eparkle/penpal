import type { ThemePreference } from '../theme'
import type { AppConfig, BoardSummary, UsageInfo } from '../types'

interface Props {
  boards: BoardSummary[]
  boardId: string | null
  onBoardChange: (id: string) => void
  onNewBoard: () => void
  config: AppConfig | null
  models: string[]
  model: string
  onModelChange: (m: string) => void
  onTest: () => void
  testResult: string | null
  usage: UsageInfo | null
  themePreference: ThemePreference
  onThemeChange: (preference: ThemePreference) => void
}

export function HeaderBar({
  boards,
  boardId,
  onBoardChange,
  onNewBoard,
  config,
  models,
  model,
  onModelChange,
  onTest,
  testResult,
  usage,
  themePreference,
  onThemeChange,
}: Props) {
  const options = [...new Set([...(config?.knownModels || []), ...models, model].filter(Boolean))]

  return (
    <header className="panel-header">
      <div className="brand-row">
        <div className="brand">Board Tutor</div>
        <div className="brand-actions">
          <label className="theme-toggle">
            <span>Theme</span>
            <select
              value={themePreference}
              onChange={(e) => onThemeChange(e.target.value as ThemePreference)}
              aria-label="Theme"
            >
              <option value="system">System</option>
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </select>
          </label>
          {usage && (
            <div className="cost-chip" title="Estimated from third-party price tables">
              about ${usage.monthEstimatedCost.toFixed(2)} this month
            </div>
          )}
        </div>
      </div>

      {config && !config.hasApiKey && config.provider === 'gemini' && (
        <div className="banner warn">
          No API key found. Add <code>GEMINI_API_KEY</code> to <code>.env</code> and restart.
        </div>
      )}
      {config?.provider === 'mock' && (
        <div className="banner info">Mock provider — answers are canned (no credits spent).</div>
      )}

      <div className="header-controls">
        <label className="field">
          <span>Board</span>
          <div className="row">
            <select
              value={boardId || ''}
              onChange={(e) => onBoardChange(e.target.value)}
              disabled={!boards.length}
            >
              {boards.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
            <button type="button" className="btn ghost" onClick={onNewBoard}>
              New board
            </button>
          </div>
        </label>

        <label className="field">
          <span>Model</span>
          <div className="row">
            <select value={model} onChange={(e) => onModelChange(e.target.value)}>
              {options.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
            <button type="button" className="btn ghost" onClick={onTest}>
              Test
            </button>
          </div>
        </label>
        {testResult && <div className="test-result">{testResult}</div>}
      </div>
    </header>
  )
}
