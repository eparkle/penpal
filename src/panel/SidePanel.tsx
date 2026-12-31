import type { ThemePreference } from '../theme'
import type { AskMode, ChatMessage, DocumentInfo, PanelTab, RegionScope, ThreadSummary } from '../types'
import { Composer } from './Composer'
import { HistoryTab } from './HistoryTab'
import { MaterialsTab } from './MaterialsTab'
import { MessageList } from './MessageList'
import { HeaderBar } from './HeaderBar'
import type { AppConfig, BoardSummary, UsageInfo } from '../types'

interface Props {
  tab: PanelTab
  onTabChange: (t: PanelTab) => void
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
  messages: ChatMessage[]
  streaming: boolean
  error: string | null
  notice: string | null
  scope: 'region' | 'board' | 'none'
  onScopeChange: (s: 'region' | 'board' | 'none') => void
  mode: AskMode
  onModeChange: (m: AskMode) => void
  question: string
  onQuestionChange: (q: string) => void
  onSend: () => void
  onStop: () => void
  threadId: string | null
  threadRegion: RegionScope | null
  onNewQuestion: () => void
  hasRegion: boolean
  onStartRegion: () => void
  onReask: (reading: string) => void
  onQuickAction: (mode: AskMode, prompt: string) => void
  threads: ThreadSummary[]
  onOpenThread: (id: string) => void
  onDeleteThread: (id: string) => void
  documents: DocumentInfo[]
  activeTextChars: number
  contextCharBudget: number
  retrievalWillApply: boolean
  uploadErrors: string[]
  onUpload: (files: FileList | File[]) => Promise<void>
  onToggleDoc: (id: string, active: boolean) => void
  onDeleteDoc: (id: string) => void
  themePreference: ThemePreference
  onThemeChange: (preference: ThemePreference) => void
}

export function SidePanel(props: Props) {
  return (
    <aside className="side-panel">
      <HeaderBar
        boards={props.boards}
        boardId={props.boardId}
        onBoardChange={props.onBoardChange}
        onNewBoard={props.onNewBoard}
        config={props.config}
        models={props.models}
        model={props.model}
        onModelChange={props.onModelChange}
        onTest={props.onTest}
        testResult={props.testResult}
        usage={props.usage}
        themePreference={props.themePreference}
        onThemeChange={props.onThemeChange}
      />

      <div className="tabs">
        {(['ask', 'history', 'materials'] as PanelTab[]).map((t) => (
          <button
            key={t}
            type="button"
            className={`tab ${props.tab === t ? 'active' : ''}`}
            onClick={() => props.onTabChange(t)}
          >
            {t[0]!.toUpperCase() + t.slice(1)}
          </button>
        ))}
      </div>

      <div className="tab-body">
        {props.tab === 'ask' && (
          <div className="ask-tab">
            {props.error && <div className="banner warn">{props.error}</div>}
            {props.notice && <div className="banner info">{props.notice}</div>}
            <MessageList
              messages={props.messages}
              onReask={props.onReask}
              onQuickAction={props.onQuickAction}
              streaming={props.streaming}
            />
            <Composer
              scope={props.scope}
              onScopeChange={props.onScopeChange}
              mode={props.mode}
              onModeChange={props.onModeChange}
              question={props.question}
              onQuestionChange={props.onQuestionChange}
              onSend={props.onSend}
              onStop={props.onStop}
              streaming={props.streaming}
              threadLocked={Boolean(props.threadId)}
              threadRegion={props.threadRegion}
              onNewQuestion={props.onNewQuestion}
              hasRegion={props.hasRegion}
              onStartRegion={props.onStartRegion}
            />
          </div>
        )}

        {props.tab === 'history' && (
          <HistoryTab
            threads={props.threads}
            activeThreadId={props.threadId}
            onOpen={props.onOpenThread}
            onDelete={props.onDeleteThread}
          />
        )}

        {props.tab === 'materials' && (
          <MaterialsTab
            documents={props.documents}
            activeTextChars={props.activeTextChars}
            contextCharBudget={props.contextCharBudget}
            retrievalWillApply={props.retrievalWillApply}
            onUpload={props.onUpload}
            onToggle={props.onToggleDoc}
            onDelete={props.onDeleteDoc}
            errors={props.uploadErrors}
          />
        )}
      </div>
    </aside>
  )
}
