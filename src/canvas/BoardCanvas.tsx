import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import {
  Tldraw,
  getSnapshot,
  loadSnapshot,
  type Editor,
  type TLEditorSnapshot,
  type TLStoreSnapshot,
} from 'tldraw'
import 'tldraw/tldraw.css'
import type { ResolvedTheme } from '../theme'
import type { RegionScope } from '../types'
import { exportBoardScope } from './exportBoard'
import { RegionOverlay } from './RegionOverlay'
import type { BoardCanvasApi } from './types'

interface Props {
  boardId: string
  snapshot: unknown | null
  onPersist: (boardId: string, snapshot: unknown) => void
  selectingRegion: boolean
  onSelectingRegionChange: (v: boolean) => void
  region: Extract<RegionScope, { kind: 'region' }> | null
  onRegionChange: (region: Extract<RegionScope, { kind: 'region' }> | null) => void
  colorScheme: ResolvedTheme
}

export const BoardCanvas = forwardRef<BoardCanvasApi, Props>(function BoardCanvas(
  {
    boardId,
    snapshot,
    onPersist,
    selectingRegion,
    onSelectingRegionChange,
    region,
    onRegionChange,
    colorScheme,
  },
  ref,
) {
  const editorRef = useRef<Editor | null>(null)
  const boardIdRef = useRef(boardId)
  const loadingRef = useRef(false)
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [editor, setEditor] = useState<Editor | null>(null)
  const colorSchemeRef = useRef(colorScheme)

  useEffect(() => {
    colorSchemeRef.current = colorScheme
  }, [colorScheme])

  useEffect(() => {
    if (!editor) return
    editor.user.updateUserPreferences({ colorScheme })
  }, [editor, colorScheme])

  useEffect(() => {
    boardIdRef.current = boardId
  }, [boardId])

  useImperativeHandle(ref, () => ({
    getEditor: () => editorRef.current,
    getSnapshot: () => {
      const ed = editorRef.current
      if (!ed) return null
      return getSnapshot(ed.store)
    },
    loadSnapshot: (snap) => {
      const ed = editorRef.current
      if (!ed) return
      loadingRef.current = true
      try {
        if (snap) {
          loadSnapshot(ed.store, snap as TLEditorSnapshot | TLStoreSnapshot)
        } else {
          ed.selectAll()
          const ids = ed.getSelectedShapeIds()
          if (ids.length) ed.deleteShapes(ids)
          ed.setCamera({ x: 0, y: 0, z: 1 })
        }
      } finally {
        queueMicrotask(() => {
          loadingRef.current = false
        })
      }
    },
    clearBoard: () => {
      const ed = editorRef.current
      if (!ed) return
      loadingRef.current = true
      ed.selectAll()
      const ids = ed.getSelectedShapeIds()
      if (ids.length) ed.deleteShapes(ids)
      ed.setCamera({ x: 0, y: 0, z: 1 })
      queueMicrotask(() => {
        loadingRef.current = false
      })
    },
    exportScope: async (scope) => {
      const ed = editorRef.current
      if (!ed) return { ok: false, error: 'Board not ready' }
      return exportBoardScope(ed, scope)
    },
    zoomToRegion: (r) => {
      const ed = editorRef.current
      if (!ed) return
      ed.zoomToBounds(
        { x: r.x, y: r.y, w: r.w, h: r.h },
        { inset: 48, animation: { duration: 220 } },
      )
    },
  }))

  // Load snapshot when board changes (after editor exists)
  useEffect(() => {
    const ed = editorRef.current
    if (!ed) return
    loadingRef.current = true
    try {
      if (snapshot) {
        loadSnapshot(ed.store, snapshot as TLEditorSnapshot | TLStoreSnapshot)
      } else {
        ed.selectAll()
        const ids = ed.getSelectedShapeIds()
        if (ids.length) ed.deleteShapes(ids)
        ed.setCamera({ x: 0, y: 0, z: 1 })
      }
    } finally {
      queueMicrotask(() => {
        loadingRef.current = false
      })
    }
  }, [boardId, snapshot])

  useEffect(() => {
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current)
    }
  }, [])

  return (
    <div className="board-pane">
      <Tldraw
        colorScheme={colorScheme}
        onMount={(ed) => {
          editorRef.current = ed
          setEditor(ed)
          ed.user.updateUserPreferences({ colorScheme: colorSchemeRef.current })
          loadingRef.current = true
          try {
            if (snapshot) {
              loadSnapshot(ed.store, snapshot as TLEditorSnapshot | TLStoreSnapshot)
            }
          } finally {
            queueMicrotask(() => {
              loadingRef.current = false
            })
          }
          const unsub = ed.store.listen(
            () => {
              if (loadingRef.current) return
              if (saveTimer.current) clearTimeout(saveTimer.current)
              saveTimer.current = setTimeout(() => {
                const snap = getSnapshot(ed.store)
                onPersist(boardIdRef.current, snap)
              }, 800)
            },
            { source: 'user', scope: 'document' },
          )
          return () => {
            unsub()
            if (saveTimer.current) {
              clearTimeout(saveTimer.current)
              const snap = getSnapshot(ed.store)
              onPersist(boardIdRef.current, snap)
            }
          }
        }}
      />
      <RegionOverlay
        editor={editor}
        selecting={selectingRegion}
        region={region}
        onSelectingChange={onSelectingRegionChange}
        onRegionChange={onRegionChange}
      />
    </div>
  )
})
