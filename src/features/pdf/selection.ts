import type { PdfRect } from '../../data'
import { clientRectsToPageRects } from './geometry'

export interface SelectionPart {
  page: number
  rects: PdfRect[]
  text: string
}

export interface ReadSelection {
  parts: SelectionPart[]
  /** Viewport box of the whole selection (for placing the floating bar). */
  top: number
  bottom: number
  centerX: number
}

/** Selections spanning more pages than this are cut off. */
export const MAX_SELECTION_PAGES = 5

/**
 * Read the current DOM selection as one highlight part per page it touches (a multi-page
 * selection becomes several parts instead of silently keeping only the first page).
 */
export function readSelection(root: HTMLElement): ReadSelection | null {
  const sel = window.getSelection()
  if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return null
  const range = sel.getRangeAt(0)
  const parts: SelectionPart[] = []
  let top = Infinity
  let bottom = -Infinity
  let left = Infinity
  let right = -Infinity

  const hosts = root.querySelectorAll<HTMLElement>('[data-text-layer]')
  for (const host of hosts) {
    if (parts.length >= MAX_SELECTION_PAGES) break
    if (!host.firstChild || !range.intersectsNode(host)) continue
    const pageDiv = host.closest<HTMLElement>('[data-page-number]')
    if (!pageDiv) continue

    // Clip the range to this page's text layer.
    const hostRange = document.createRange()
    hostRange.selectNodeContents(host)
    const clipped = range.cloneRange()
    if (range.compareBoundaryPoints(Range.START_TO_START, hostRange) < 0) {
      clipped.setStart(hostRange.startContainer, hostRange.startOffset)
    }
    if (range.compareBoundaryPoints(Range.END_TO_END, hostRange) > 0) {
      clipped.setEnd(hostRange.endContainer, hostRange.endOffset)
    }
    const text = clipped.toString().replace(/\s+/g, ' ').trim()
    if (!text) continue

    const pageBox = pageDiv.getBoundingClientRect()
    const clientRects = Array.from(clipped.getClientRects()).map((c) => ({
      left: c.left,
      top: c.top,
      width: c.width,
      height: c.height,
    }))
    const rects = clientRectsToPageRects(clientRects, pageBox)
    if (rects.length === 0) continue
    for (const c of clientRects) {
      top = Math.min(top, c.top)
      bottom = Math.max(bottom, c.top + c.height)
      left = Math.min(left, c.left)
      right = Math.max(right, c.left + c.width)
    }
    parts.push({ page: Number(pageDiv.dataset.pageNumber), rects, text })
  }
  if (parts.length === 0) return null
  return { parts, top, bottom, centerX: (left + right) / 2 }
}

/**
 * pdf.js `endOfContent` handling: while a selection touches a text layer it gets the `selecting`
 * class (the sentinel then covers the layer). Returns the set of layers currently marked.
 */
export function markSelectingLayers(root: HTMLElement, className: string, previous: Set<Element>): Set<Element> {
  const next = new Set<Element>()
  const sel = window.getSelection()
  if (sel && sel.rangeCount > 0 && !sel.isCollapsed) {
    for (const node of [sel.anchorNode, sel.focusNode]) {
      const el = node instanceof Element ? node : node?.parentElement
      const layer = el?.closest('[data-text-layer]')?.firstElementChild
      if (layer && root.contains(layer)) next.add(layer)
    }
  }
  for (const el of previous) if (!next.has(el)) el.classList.remove(className)
  for (const el of next) el.classList.add(className)
  return next
}
