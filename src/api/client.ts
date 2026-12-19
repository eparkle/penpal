import type {
  AppConfig,
  AskMode,
  BoardDetail,
  BoardSummary,
  DocumentInfo,
  RegionScope,
  ThreadDetail,
  ThreadSummary,
  UsageInfo,
  ChatMessage,
} from '../types'

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, init)
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`)
  }
  return data as T
}

export function getConfig() {
  return request<AppConfig>('/api/config')
}

export function getModels() {
  return request<{ models: string[] }>('/api/models')
}

export function getUsage() {
  return request<UsageInfo>('/api/usage')
}

export function testModel(model: string) {
  return request<{
    ok: boolean
    error?: string
    latencyMs: number
    usage?: { estimatedCost: number; inputTokens: number; outputTokens: number; model: string }
  }>('/api/test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model }),
  })
}

export function listBoards() {
  return request<{ boards: BoardSummary[] }>('/api/boards')
}

export function createBoard(name?: string) {
  return request<{ board: BoardSummary }>('/api/boards', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name }),
  })
}

export function getBoard(id: string) {
  return request<{ board: BoardDetail }>(`/api/boards/${id}`)
}

export function saveSnapshot(id: string, snapshot: unknown) {
  return request<{ ok: boolean }>(`/api/boards/${id}/snapshot`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ snapshot }),
  })
}

export function listDocuments(boardId: string) {
  return request<{
    documents: DocumentInfo[]
    activeTextChars: number
    contextCharBudget: number
    retrievalWillApply: boolean
  }>(`/api/boards/${boardId}/documents`)
}

export async function uploadDocuments(boardId: string, files: FileList | File[]) {
  const form = new FormData()
  for (const file of Array.from(files)) form.append('files', file)
  const res = await fetch(`/api/boards/${boardId}/documents`, { method: 'POST', body: form })
  const data = await res.json()
  if (!res.ok) throw new Error(data.error || 'Upload failed')
  return data as {
    results: Array<{ ok: boolean; name: string; document?: DocumentInfo; error?: string }>
  }
}

export function setDocumentActive(id: string, active: boolean) {
  return request<{ document: DocumentInfo }>(`/api/documents/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ active }),
  })
}

export function deleteDocument(id: string) {
  return request<{ ok: boolean }>(`/api/documents/${id}`, { method: 'DELETE' })
}

export function listThreads(boardId: string) {
  return request<{ threads: ThreadSummary[] }>(`/api/boards/${boardId}/threads`)
}

export function getThread(id: string) {
  return request<{ thread: ThreadDetail; messages: ChatMessage[] }>(`/api/threads/${id}`)
}

export function deleteThread(id: string) {
  return request<{ ok: boolean }>(`/api/threads/${id}`, { method: 'DELETE' })
}

export interface AskRequest {
  boardId: string
  threadId?: string
  question: string
  mode: AskMode
  region: RegionScope
  image?: string
  confirmedReading?: string
  model?: string
}

export type AskSseHandler = {
  onMeta?: (data: {
    threadId: string
    userMessageId: string
    hasImage: boolean
    contextPages: number
    isExcerpt: boolean
    skipped: string[]
  }) => void
  onDelta?: (text: string) => void
  onNotice?: (text: string) => void
  onUsage?: (usage: {
    inputTokens: number
    outputTokens: number
    cachedTokens?: number
    estimatedCost: number
    model: string
  }) => void
  onError?: (message: string) => void
  onDone?: (data: { messageId: string; stopped?: boolean }) => void
}

export async function askStream(
  body: AskRequest,
  handlers: AskSseHandler,
  signal?: AbortSignal,
): Promise<void> {
  const res = await fetch('/api/ask', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  })

  if (!res.ok || !res.body) {
    let message = `Ask failed (${res.status})`
    try {
      const data = await res.json()
      if (data.error) message = data.error
    } catch {
      /* ignore */
    }
    throw new Error(message)
  }

  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let eventName = 'message'

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split('\n')
    buffer = lines.pop() || ''

    for (const line of lines) {
      if (line.startsWith(':')) continue
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim()
        continue
      }
      if (line.startsWith('data:')) {
        const raw = line.slice(5).trim()
        if (!raw) continue
        const data = JSON.parse(raw)
        if (eventName === 'meta') handlers.onMeta?.(data)
        else if (eventName === 'delta') handlers.onDelta?.(data.text)
        else if (eventName === 'notice') handlers.onNotice?.(data.text)
        else if (eventName === 'usage') handlers.onUsage?.(data)
        else if (eventName === 'error') handlers.onError?.(data.message)
        else if (eventName === 'done') handlers.onDone?.(data)
        eventName = 'message'
      }
    }
  }
}
