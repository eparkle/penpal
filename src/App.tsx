import { useCallback, useEffect, useRef, useState } from 'react'
import {
  askStream,
  createBoard,
  deleteDocument,
  deleteThread,
  getBoard,
  getConfig,
  getModels,
  getThread,
  getUsage,
  listBoards,
  listDocuments,
  listThreads,
  saveSnapshot,
  setDocumentActive,
  testModel,
  uploadDocuments,
} from './api/client'
import { BoardCanvas } from './canvas/BoardCanvas'
import type { BoardCanvasApi } from './canvas/types'
import { SidePanel } from './panel/SidePanel'
import { useTheme } from './useTheme'
import type {
  AppConfig,
  AskMode,
  BoardSummary,
  ChatMessage,
  DocumentInfo,
  PanelTab,
  RegionScope,
  ThreadSummary,
  UsageInfo,
} from './types'

export default function App() {
  const { preference, resolved, setPreference } = useTheme()
  const canvasRef = useRef<BoardCanvasApi>(null)
  const abortRef = useRef<AbortController | null>(null)
  const pendingSave = useRef<{ boardId: string; snapshot: unknown } | null>(null)

  const [config, setConfig] = useState<AppConfig | null>(null)
  const [models, setModels] = useState<string[]>([])
  const [model, setModel] = useState('gemini-4-hydrogen')
  const [usage, setUsage] = useState<UsageInfo | null>(null)
  const [testResult, setTestResult] = useState<string | null>(null)

  const [boards, setBoards] = useState<BoardSummary[]>([])
  const [boardId, setBoardId] = useState<string | null>(null)
  const [snapshot, setSnapshot] = useState<unknown | null>(null)
  const [snapshotKey, setSnapshotKey] = useState(0)

  const [selectingRegion, setSelectingRegion] = useState(false)
  const [region, setRegion] = useState<Extract<RegionScope, { kind: 'region' }> | null>(null)
  const [scope, setScope] = useState<'region' | 'board' | 'none'>('region')

  const [tab, setTab] = useState<PanelTab>('ask')
  const [mode, setMode] = useState<AskMode>('nudge')
  const [question, setQuestion] = useState('')
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [threadId, setThreadId] = useState<string | null>(null)
  const [threadRegion, setThreadRegion] = useState<RegionScope | null>(null)
  const [streaming, setStreaming] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const [threads, setThreads] = useState<ThreadSummary[]>([])
  const [documents, setDocuments] = useState<DocumentInfo[]>([])
  const [activeTextChars, setActiveTextChars] = useState(0)
  const [contextCharBudget, setContextCharBudget] = useState(100_000)
  const [retrievalWillApply, setRetrievalWillApply] = useState(false)
  const [uploadErrors, setUploadErrors] = useState<string[]>([])

  const refreshUsage = useCallback(async () => {
    try {
      setUsage(await getUsage())
    } catch {
      /* ignore */
    }
  }, [])

  const refreshThreads = useCallback(async (id: string) => {
    try {
      const data = await listThreads(id)
      setThreads(data.threads)
    } catch {
      /* ignore */
    }
  }, [])

  const refreshDocuments = useCallback(async (id: string) => {
    try {
      const data = await listDocuments(id)
      setDocuments(data.documents)
      setActiveTextChars(data.activeTextChars)
      setContextCharBudget(data.contextCharBudget)
      setRetrievalWillApply(data.retrievalWillApply)
    } catch {
      /* ignore */
    }
  }, [])

  useEffect(() => {
    void (async () => {
      try {
        const cfg = await getConfig()
        setConfig(cfg)
        setModel(cfg.defaultModel)
        setContextCharBudget(cfg.contextCharBudget)
        const boardList = await listBoards()
        setBoards(boardList.boards)
        const savedId = localStorage.getItem('boardTutor.activeBoardId')
        const initial =
          boardList.boards.find((b) => b.id === savedId)?.id || boardList.boards[0]?.id || null
        if (initial) setBoardId(initial)
        await refreshUsage()
        try {
          const live = await getModels()
          setModels(live.models)
        } catch {
          setModels([...cfg.knownModels])
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load app')
      }
    })()
  }, [refreshUsage])

  useEffect(() => {
    if (!boardId) return
    localStorage.setItem('boardTutor.activeBoardId', boardId)
    let cancelled = false
    void (async () => {
      try {
        const data = await getBoard(boardId)
        if (cancelled) return
        setSnapshot(data.board.snapshot)
        setSnapshotKey((k) => k + 1)
        setMessages([])
        setThreadId(null)
        setThreadRegion(null)
        setRegion(null)
        setError(null)
        await refreshThreads(boardId)
        await refreshDocuments(boardId)
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load board')
      }
    })()
    return () => {
      cancelled = true
    }
  }, [boardId, refreshDocuments, refreshThreads])

  const flushPendingSave = useCallback(async () => {
    const pending = pendingSave.current
    pendingSave.current = null
    if (!pending) return
    try {
      await saveSnapshot(pending.boardId, pending.snapshot)
    } catch (err) {
      console.error('Failed to save board', err)
    }
  }, [])

  const handlePersist = useCallback((id: string, snap: unknown) => {
    pendingSave.current = { boardId: id, snapshot: snap }
    void saveSnapshot(id, snap).catch((err) => console.error(err))
  }, [])

  const switchBoard = useCallback(
    async (nextId: string) => {
      if (nextId === boardId) return
      // Capture current board synchronously, fire save without waiting
      const api = canvasRef.current
      const currentSnap = api?.getSnapshot()
      if (boardId && currentSnap) {
        void saveSnapshot(boardId, currentSnap)
      }
      await flushPendingSave()
      setBoardId(nextId)
    },
    [boardId, flushPendingSave],
  )

  const handleNewBoard = useCallback(async () => {
    const api = canvasRef.current
    const currentSnap = api?.getSnapshot()
    if (boardId && currentSnap) void saveSnapshot(boardId, currentSnap)
    const { board } = await createBoard()
    setBoards((prev) => [...prev, board])
    setBoardId(board.id)
  }, [boardId])

  const handleRegionChange = useCallback(
    (r: Extract<RegionScope, { kind: 'region' }> | null) => {
      if (threadId && r) {
        // Choosing a new region while a thread is open starts a new thread
        setThreadId(null)
        setThreadRegion(null)
        setMessages([])
      }
      setRegion(r)
      if (r) setScope('region')
    },
    [threadId],
  )

  const runAsk = useCallback(
    async (opts: {
      question: string
      mode: AskMode
      confirmedReading?: string
      forceNewThread?: boolean
    }) => {
      if (!boardId || !opts.question.trim()) return
      setError(null)
      setNotice(null)

      const activeThread = opts.forceNewThread ? null : threadId
      const lockedRegion = opts.forceNewThread ? null : threadRegion

      let askRegion: RegionScope
      if (activeThread && lockedRegion) {
        askRegion = lockedRegion
      } else if (scope === 'none') {
        askRegion = { kind: 'none' }
      } else if (scope === 'board') {
        askRegion = { kind: 'board' }
      } else if (region) {
        askRegion = region
      } else {
        setSelectingRegion(true)
        setError('Select a region first (or choose Whole board / No board).')
        return
      }

      let image: string | undefined
      let localImage: string | undefined
      if (askRegion.kind !== 'none') {
        const exported = await canvasRef.current?.exportScope(askRegion)
        if (!exported || !exported.ok) {
          setError(exported && !exported.ok ? exported.error : 'Could not export the board')
          return
        }
        image = exported.dataUrl
        localImage = exported.dataUrl
        if (exported.warning) setNotice(exported.warning)
      }

      const userLocalId = `local-user-${Date.now()}`
      const assistantLocalId = `local-asst-${Date.now()}`
      const userMsg: ChatMessage = {
        id: userLocalId,
        thread_id: activeThread || 'pending',
        role: 'user',
        content: opts.question.trim(),
        mode: opts.mode,
        transcription: opts.confirmedReading ?? null,
        image_name: null,
        localImageUrl: localImage || null,
        imageUrl: null,
        model,
        input_tokens: null,
        output_tokens: null,
        estimated_cost: null,
        created_at: new Date().toISOString(),
      }
      const asstMsg: ChatMessage = {
        id: assistantLocalId,
        thread_id: activeThread || 'pending',
        role: 'assistant',
        content: '',
        mode: opts.mode,
        transcription: null,
        image_name: null,
        model,
        input_tokens: null,
        output_tokens: null,
        estimated_cost: null,
        created_at: new Date().toISOString(),
        streaming: true,
      }

      setMessages((prev) => [...prev, userMsg, asstMsg])
      setQuestion('')
      setStreaming(true)

      const ac = new AbortController()
      abortRef.current = ac

      try {
        await askStream(
          {
            boardId,
            threadId: activeThread || undefined,
            question: opts.question.trim(),
            mode: opts.mode,
            region: askRegion,
            image,
            confirmedReading: opts.confirmedReading,
            model,
          },
          {
            onMeta: (meta) => {
              setThreadId(meta.threadId)
              setThreadRegion(askRegion)
              setMessages((prev) =>
                prev.map((m) => {
                  if (m.id === userLocalId) {
                    return {
                      ...m,
                      id: meta.userMessageId,
                      thread_id: meta.threadId,
                      imageUrl: `/api/messages/${meta.userMessageId}/image`,
                    }
                  }
                  if (m.id === assistantLocalId) {
                    return { ...m, thread_id: meta.threadId }
                  }
                  return m
                }),
              )
              if (meta.isExcerpt) {
                setNotice(
                  `Using ${meta.contextPages} material page(s) as excerpts` +
                    (meta.skipped.length ? ` · skipped: ${meta.skipped.join(', ')}` : ''),
                )
              }
            },
            onDelta: (text) => {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantLocalId || (m.streaming && m.role === 'assistant')
                    ? { ...m, content: m.content + text }
                    : m,
                ),
              )
            },
            onNotice: (text) => setNotice(text),
            onUsage: (u) => {
              setMessages((prev) =>
                prev.map((m) =>
                  m.streaming && m.role === 'assistant'
                    ? {
                        ...m,
                        model: u.model,
                        input_tokens: u.inputTokens,
                        output_tokens: u.outputTokens,
                        estimated_cost: u.estimatedCost,
                      }
                    : m,
                ),
              )
            },
            onError: (message) => setError(message),
            onDone: (data) => {
              setMessages((prev) =>
                prev.map((m) =>
                  m.streaming && m.role === 'assistant'
                    ? { ...m, id: data.messageId, streaming: false }
                    : m,
                ),
              )
            },
          },
          ac.signal,
        )
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          setError(err instanceof Error ? err.message : 'Ask failed')
        }
        setMessages((prev) =>
          prev.map((m) => (m.streaming ? { ...m, streaming: false } : m)),
        )
      } finally {
        setStreaming(false)
        abortRef.current = null
        await refreshUsage()
        if (boardId) await refreshThreads(boardId)
      }
    },
    [boardId, model, region, refreshThreads, refreshUsage, scope, threadId, threadRegion],
  )

  return (
    <div className="app-shell">
      <BoardCanvas
        key={snapshotKey}
        ref={canvasRef}
        boardId={boardId || 'pending'}
        snapshot={snapshot}
        onPersist={handlePersist}
        selectingRegion={selectingRegion}
        onSelectingRegionChange={setSelectingRegion}
        region={region}
        onRegionChange={handleRegionChange}
        colorScheme={resolved}
      />
      <SidePanel
        tab={tab}
        onTabChange={setTab}
        boards={boards}
        boardId={boardId}
        onBoardChange={(id) => void switchBoard(id)}
        onNewBoard={() => void handleNewBoard()}
        config={config}
        models={models}
        model={model}
        onModelChange={setModel}
        onTest={() => {
          void (async () => {
            setTestResult('Testing…')
            try {
              const r = await testModel(model)
              setTestResult(
                r.ok
                  ? `OK in ${r.latencyMs}ms` +
                      (r.usage ? ` · est. $${r.usage.estimatedCost.toFixed(5)}` : '')
                  : r.error || 'Failed',
              )
            } catch (err) {
              setTestResult(err instanceof Error ? err.message : 'Test failed')
            }
          })()
        }}
        testResult={testResult}
        usage={usage}
        messages={messages}
        streaming={streaming}
        error={error}
        notice={notice}
        scope={scope}
        onScopeChange={(s) => {
          setScope(s)
          if (s === 'region' && !region) setSelectingRegion(true)
        }}
        mode={mode}
        onModeChange={setMode}
        question={question}
        onQuestionChange={setQuestion}
        onSend={() => void runAsk({ question, mode })}
        onStop={() => abortRef.current?.abort()}
        threadId={threadId}
        threadRegion={threadRegion}
        onNewQuestion={() => {
          setThreadId(null)
          setThreadRegion(null)
          setMessages([])
        }}
        hasRegion={Boolean(region)}
        onStartRegion={() => setSelectingRegion(true)}
        onReask={(reading) =>
          void runAsk({
            question: question.trim() || 'Please answer again using the corrected reading.',
            mode,
            confirmedReading: reading,
          })
        }
        onQuickAction={(m, prompt) => {
          setMode(m)
          void runAsk({ question: prompt, mode: m })
        }}
        threads={threads}
        onOpenThread={(id) => {
          void (async () => {
            const data = await getThread(id)
            setThreadId(data.thread.id)
            setThreadRegion(data.thread.region)
            setMessages(
              data.messages.map((m) => ({
                ...m,
                imageUrl: m.image_name ? `/api/messages/${m.id}/image` : null,
              })),
            )
            setTab('ask')
            if (data.thread.region.kind === 'region') {
              setRegion(data.thread.region)
              canvasRef.current?.zoomToRegion(data.thread.region)
            }
          })()
        }}
        onDeleteThread={(id) => {
          void (async () => {
            await deleteThread(id)
            if (threadId === id) {
              setThreadId(null)
              setThreadRegion(null)
              setMessages([])
            }
            if (boardId) await refreshThreads(boardId)
          })()
        }}
        documents={documents}
        activeTextChars={activeTextChars}
        contextCharBudget={contextCharBudget}
        retrievalWillApply={retrievalWillApply}
        uploadErrors={uploadErrors}
        onUpload={async (files) => {
          if (!boardId) return
          const result = await uploadDocuments(boardId, files)
          setUploadErrors(
            result.results.filter((r) => !r.ok).map((r) => `${r.name}: ${r.error}`),
          )
          await refreshDocuments(boardId)
        }}
        onToggleDoc={(id, active) => {
          void (async () => {
            await setDocumentActive(id, active)
            if (boardId) await refreshDocuments(boardId)
          })()
        }}
        onDeleteDoc={(id) => {
          void (async () => {
            await deleteDocument(id)
            if (boardId) await refreshDocuments(boardId)
          })()
        }}
        themePreference={preference}
        onThemeChange={setPreference}
      />
    </div>
  )
}
