import type { Editor } from 'tldraw'
import type { RegionScope } from '../types'

/** Thin seam so the canvas library can be swapped later. */
export interface BoardCanvasApi {
  getEditor: () => Editor | null
  getSnapshot: () => unknown | null
  loadSnapshot: (snapshot: unknown | null) => void
  clearBoard: () => void
  exportScope: (region: RegionScope) => Promise<
    | { ok: true; dataUrl: string; warning?: string }
    | { ok: false; error: string }
  >
  zoomToRegion: (region: Extract<RegionScope, { kind: 'region' }>) => void
}
