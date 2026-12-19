import { useEffect, useRef, useState } from 'react'
import type { Editor } from 'tldraw'
import type { RegionScope } from '../types'

interface Props {
  editor: Editor | null
  selecting: boolean
  region: Extract<RegionScope, { kind: 'region' }> | null
  onSelectingChange: (selecting: boolean) => void
  onRegionChange: (region: Extract<RegionScope, { kind: 'region' }> | null) => void
}

interface ScreenBox {
  x: number
  y: number
  w: number
  h: number
}

export function RegionOverlay({
  editor,
  selecting,
  region,
  onSelectingChange,
  onRegionChange,
}: Props) {
  const overlayRef = useRef<HTMLDivElement>(null)
  const dragStart = useRef<{ x: number; y: number } | null>(null)
  const [draft, setDraft] = useState<ScreenBox | null>(null)
  const [screenRegion, setScreenRegion] = useState<ScreenBox | null>(null)

  useEffect(() => {
    if (!selecting) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDraft(null)
        dragStart.current = null
        onSelectingChange(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selecting, onSelectingChange])

  useEffect(() => {
    if (!editor || !region) {
      setScreenRegion(null)
      return
    }
    const update = () => {
      const tl = editor.pageToScreen({ x: region.x, y: region.y })
      const br = editor.pageToScreen({ x: region.x + region.w, y: region.y + region.h })
      setScreenRegion({
        x: Math.min(tl.x, br.x),
        y: Math.min(tl.y, br.y),
        w: Math.abs(br.x - tl.x),
        h: Math.abs(br.y - tl.y),
      })
    }
    update()
    const unsub = editor.store.listen(update, { source: 'all' })
    return () => unsub()
  }, [editor, region])

  const toLocal = (clientX: number, clientY: number) => {
    const el = overlayRef.current
    if (!el) return { x: 0, y: 0 }
    const rect = el.getBoundingClientRect()
    return { x: clientX - rect.left, y: clientY - rect.top }
  }

  const onPointerDown = (e: React.PointerEvent) => {
    if (!selecting || !editor) return
    e.preventDefault()
    ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
    const p = toLocal(e.clientX, e.clientY)
    dragStart.current = p
    setDraft({ x: p.x, y: p.y, w: 0, h: 0 })
  }

  const onPointerMove = (e: React.PointerEvent) => {
    if (!dragStart.current) return
    const p = toLocal(e.clientX, e.clientY)
    const x = Math.min(dragStart.current.x, p.x)
    const y = Math.min(dragStart.current.y, p.y)
    const w = Math.abs(p.x - dragStart.current.x)
    const h = Math.abs(p.y - dragStart.current.y)
    setDraft({ x, y, w, h })
  }

  const onPointerUp = (e: React.PointerEvent) => {
    if (!dragStart.current || !editor) return
    const p = toLocal(e.clientX, e.clientY)
    const x1 = Math.min(dragStart.current.x, p.x)
    const y1 = Math.min(dragStart.current.y, p.y)
    const x2 = Math.max(dragStart.current.x, p.x)
    const y2 = Math.max(dragStart.current.y, p.y)
    dragStart.current = null
    setDraft(null)

    if (x2 - x1 < 8 || y2 - y1 < 8) {
      onSelectingChange(false)
      return
    }

    const overlay = overlayRef.current
    if (!overlay) return
    const rect = overlay.getBoundingClientRect()
    const a = editor.screenToPage({ x: rect.left + x1, y: rect.top + y1 })
    const b = editor.screenToPage({ x: rect.left + x2, y: rect.top + y2 })
    onRegionChange({
      kind: 'region',
      x: Math.min(a.x, b.x),
      y: Math.min(a.y, b.y),
      w: Math.abs(b.x - a.x),
      h: Math.abs(b.y - a.y),
    })
    onSelectingChange(false)
  }

  return (
    <div
      ref={overlayRef}
      className={`region-overlay ${selecting ? 'is-selecting' : ''}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
    >
      {selecting && (
        <div className="region-hint">
          Drag to select the part of the board to ask about. Esc to cancel.
        </div>
      )}
      {draft && (
        <div
          className="region-draft"
          style={{ left: draft.x, top: draft.y, width: draft.w, height: draft.h }}
        />
      )}
      {!selecting && screenRegion && (
        <div
          className="region-fixed"
          style={{
            left: screenRegion.x,
            top: screenRegion.y,
            width: screenRegion.w,
            height: screenRegion.h,
          }}
        >
          <span className="region-label">Ask about this</span>
          <button
            type="button"
            className="region-clear"
            onClick={(e) => {
              e.stopPropagation()
              onRegionChange(null)
            }}
          >
            Clear
          </button>
        </div>
      )}
    </div>
  )
}
