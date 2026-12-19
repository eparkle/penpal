export type RegionScope =
  | { kind: 'region'; x: number; y: number; w: number; h: number }
  | { kind: 'board' }
  | { kind: 'none' }

export type AskMode = 'nudge' | 'explain'

export type DocumentKind = 'pdf' | 'image'

export type MessageRole = 'user' | 'assistant'

export interface BoardRow {
  id: string
  name: string
  snapshot: string | null
  created_at: string
  updated_at: string
}

export interface DocumentRow {
  id: string
  board_id: string
  name: string
  kind: DocumentKind
  mime_type: string
  stored_name: string
  size_bytes: number
  page_count: number
  text_chars: number
  active: number
  scanned: number
  created_at: string
}

export interface ThreadRow {
  id: string
  board_id: string
  region_json: string
  title: string
  created_at: string
}

export interface MessageRow {
  id: string
  thread_id: string
  role: MessageRole
  content: string
  mode: AskMode | null
  transcription: string | null
  image_name: string | null
  model: string | null
  input_tokens: number | null
  output_tokens: number | null
  estimated_cost: number | null
  created_at: string
}

export interface TokenUsage {
  inputTokens: number
  outputTokens: number
  cachedTokens?: number
  estimatedCost: number
  model: string
}
