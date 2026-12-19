import { Box, type Editor } from 'tldraw'
import type { RegionScope } from '../types'

function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n))
}

function shapesIntersecting(editor: Editor, bounds: Box) {
  return editor.getCurrentPageShapes().filter((shape) => {
    const b = editor.getShapePageBounds(shape)
    return b ? Box.Collides(b, bounds) : false
  })
}

export async function exportBoardScope(
  editor: Editor,
  region: RegionScope,
): Promise<{ ok: true; dataUrl: string; warning?: string } | { ok: false; error: string }> {
  if (region.kind === 'none') {
    return { ok: false, error: 'No board image for a general question' }
  }

  if (region.kind === 'region') {
    const bounds = new Box(region.x, region.y, region.w, region.h)
    const shapes = shapesIntersecting(editor, bounds)
    if (!shapes.length) {
      return { ok: false, error: 'Nothing on the board in that area' }
    }
    const longer = Math.max(bounds.w, bounds.h)
    const pixelRatio = clamp(1600 / longer, 1, 3)
    const { blob } = await editor.toImage(shapes, {
      bounds,
      padding: 0,
      background: true,
      darkMode: false,
      format: 'png',
      pixelRatio,
    })
    const dataUrl = await blobToDataUrl(blob)
    return { ok: true, dataUrl }
  }

  // Whole board
  const pageBounds = editor.getCurrentPageBounds()
  if (!pageBounds) {
    return { ok: false, error: 'Nothing on the board in that area' }
  }
  const shapes = editor.getCurrentPageShapes()
  if (!shapes.length) {
    return { ok: false, error: 'Nothing on the board in that area' }
  }
  const bounds = pageBounds.clone().expandBy(24)
  const longer = Math.max(bounds.w, bounds.h)
  const pixelRatio = clamp(2400 / longer, 0.35, 3)
  const { blob } = await editor.toImage(shapes, {
    bounds,
    padding: 0,
    background: true,
    darkMode: false,
    format: 'png',
    pixelRatio,
  })
  const dataUrl = await blobToDataUrl(blob)
  const warning =
    pixelRatio < 0.6
      ? 'The whole board was heavily downscaled. Selecting a region usually reads better.'
      : undefined
  return { ok: true, dataUrl, warning }
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error || new Error('Failed to read image'))
    reader.readAsDataURL(blob)
  })
}
