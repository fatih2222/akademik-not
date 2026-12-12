/**
 * Pen text selection. Android Chrome treats a pen like a finger (drag = scroll). While a pen is in use
 * the viewer sets `data-pen` and CSS turns off panning for pages, so pen drags reach us; we then extend
 * the selection ourselves from the caret under the pen (works alongside native stylus selection).
 */

interface Caret {
  node: Node
  offset: number
}

function caretAt(x: number, y: number): Caret | null {
  const doc = document as Document & {
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null
    caretRangeFromPoint?: (x: number, y: number) => Range | null
  }
  if (doc.caretPositionFromPoint) {
    const p = doc.caretPositionFromPoint(x, y)
    return p ? { node: p.offsetNode, offset: p.offset } : null
  }
  const r = doc.caretRangeFromPoint?.(x, y)
  return r ? { node: r.startContainer, offset: r.startOffset } : null
}

function inTextLayer(node: Node | null): boolean {
  const el = node instanceof Element ? node : (node?.parentElement ?? null)
  return !!el?.closest('[data-text-layer] span')
}

/** Tracks the pen on `root`: sets/clears `data-pen` and drives pen drag selection. Returns a cleanup. */
export function attachPenSelection(root: HTMLElement): () => void {
  let anchor: Caret | null = null
  let pointerId = -1
  let raf = 0
  let last: { x: number; y: number } | null = null

  const mark = (e: PointerEvent) => {
    if (e.pointerType === 'pen') root.setAttribute('data-pen', '')
    else root.removeAttribute('data-pen')
  }

  const onDown = (e: PointerEvent) => {
    mark(e)
    if (e.pointerType !== 'pen' || e.button !== 0) return
    // Kalem mode: the pen draws, it does not select text.
    if (root.hasAttribute('data-ink')) return
    const target = e.target as Element | null
    if (!target?.closest('[data-text-layer]')) return
    const c = caretAt(e.clientX, e.clientY)
    if (!c || !inTextLayer(c.node)) return
    anchor = c
    pointerId = e.pointerId
  }

  const extend = () => {
    raf = 0
    if (!anchor || !last) return
    const c = caretAt(last.x, last.y)
    if (!c || !inTextLayer(c.node)) return
    if (c.node === anchor.node && c.offset === anchor.offset) return
    try {
      window.getSelection()?.setBaseAndExtent(anchor.node, anchor.offset, c.node, c.offset)
    } catch {
      /* node detached mid-gesture */
    }
  }

  const onMove = (e: PointerEvent) => {
    if (e.pointerType === 'pen' && e.pointerId !== pointerId) mark(e)
    if (!anchor || e.pointerId !== pointerId || !(e.buttons & 1)) return
    last = { x: e.clientX, y: e.clientY }
    if (!raf) raf = requestAnimationFrame(extend)
  }

  const onUp = (e: PointerEvent) => {
    if (e.pointerId !== pointerId) return
    anchor = null
    pointerId = -1
    last = null
    if (raf) cancelAnimationFrame(raf)
    raf = 0
  }

  root.addEventListener('pointerover', mark, { passive: true })
  root.addEventListener('pointerdown', onDown, { capture: true, passive: true })
  root.addEventListener('pointermove', onMove, { passive: true })
  root.addEventListener('pointerup', onUp, { capture: true, passive: true })
  root.addEventListener('pointercancel', onUp, { capture: true, passive: true })
  return () => {
    if (raf) cancelAnimationFrame(raf)
    root.removeEventListener('pointerover', mark)
    root.removeEventListener('pointerdown', onDown, true)
    root.removeEventListener('pointermove', onMove)
    root.removeEventListener('pointerup', onUp, true)
    root.removeEventListener('pointercancel', onUp, true)
    root.removeAttribute('data-pen')
  }
}
