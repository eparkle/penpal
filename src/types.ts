export type RegionScope =
  | { kind: 'region'; x: number; y: number; w: number; h: number }
  | { kind: 'board' }
  | { kind: 'none' }

export type AskMode = 'nudge' | 'explain'

export type PanelTab = 'ask' | 'history' | 'materials'

export interface BoardSummary {
  id: string
  name: string
  created_at: string
  updated_at: string
}

export interface BoardDetail extends BoardSummary {
  snapshot: unknown | null
}

export interface AppConfig {
  provider: string
  hasApiKey: boolean
  defaultModel: string
  knownModels: string[]
  thinking: { nudge: string; explain: string }
  contextCharBudget: number
}

export interface UsageInfo {
  monthEstimatedCost: number
  inputTokens: number
  outputTokens: number
  answerCount: number
}

export interface DocumentInfo {
  id: string
  board_id: string
  name: string
  kind: 'pdf' | 'image'
  mime_type: string
  size_bytes: number
  page_count: number
  text_chars: number
  active: number
  scanned: number
  created_at: string
}

export interface ThreadSummary {
  id: string
  board_id: string
  title: string
  created_at: string
  region: RegionScope
  messageCount: number
  firstQuestion: string | null
}

export interface ChatMessage {
  id: string
  thread_id: string
  role: 'user' | 'assistant'
  content: string
  mode: AskMode | null
  transcription: string | null
  image_name: string | null
  imageUrl?: string | null
  localImageUrl?: string | null
  model: string | null
  input_tokens: number | null
  output_tokens: number | null
  estimated_cost: number | null
  created_at: string
  streaming?: boolean
}

export interface ThreadDetail {
  id: string
  board_id: string
  title: string
  created_at: string
  region: RegionScope
}
