import { memo, useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from 'react'
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist'
import { getPageOcrWords, type Note, type PdfRect } from '../../data'
import { clientPointToPage, clientRectsToPageRects, hitTestRects, type HitTarget } from './geometry'
import { foldTurkish } from './fold'
import { findMatches, matchLength } from './pdfSearch'
import { locateOffset, type TextSegment } from './searchDom'
import { renderLimiter } from './renderLimiter'
import { renderPixelScale } from './renderScale'
import { observeVisibility } from './visibility'
import { InkLayer, type InkContext } from './InkLayer'
import { buildOcrTextLayer } from './ocrLayer'
import { replaceKeepingSelection } from './keepSelection'
import styles from './PdfViewer.module.css'


export interface PdfPageViewProps {
  doc: PDFDocumentProxy
  pageNumber: number
  /** Page size at scale 1 */
  baseWidth: number
  baseHeight: number
  scale: number
  scrollRoot: HTMLElement | null
  highlights: Note[]
  onHighlightClick?: (noteId: string) => void
  /** In-document search: the (raw) query to mark on the text layer, '' for none. */
  searchQuery: string
  /** Index of the active match within this page, or -1. */
  activeMatch: number
  /** Bumped every time the user navigates to a match (re-centers even for the same match). */
  activeSerial: number
  /** Paged mode: render regardless of scroll position (current page and its prefetched neighbours). */
  eager?: boolean
  /** Pen ink (shared across pages); the overlay is skipped when absent. */
  ink?: InkContext
  /** The stored PDF; lets a recognised (OCR) page get its selectable text layer. */
  fileId?: string
  /** Bumped when this page's text was just recognised: the text layer is rebuilt without re-rendering the canvas. */
  ocrStamp?: number
}

/** Keep fewer pages alive when zoomed in (pixel budget instead of a fixed distance). */
function marginFor(scale: number): string {
  if (scale <= 1) return '120% 0px'
  if (scale <= 2) return '80% 0px'
  return '40% 0px'
}

function distanceToViewportCenter(el: HTMLElement | null, root: HTMLElement | null): number {
  if (!el) return Number.MAX_SAFE_INTEGER
  const r = el.getBoundingClientRect()
  const vr = root ? root.getBoundingClientRect() : { top: 0, height: window.innerHeight }
  return Math.abs(r.top + r.height / 2 - (vr.top + vr.height / 2))
}

function zeroCanvas(c: HTMLCanvasElement) {
  c.width = 0
  c.height = 0
}

/** Rects (normalized to the page) of every match of `query` in the rendered text layer. */
function computeHitRects(textHost: HTMLElement, pageEl: HTMLElement, query: string): PdfRect[][] {
  const layer = textHost.firstElementChild
  if (!layer) return []
  const segments: TextSegment[] = []
  let text = ''
  const walker = document.createTreeWalker(layer, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT)
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (n.nodeType === Node.TEXT_NODE) {
      const t = n as Text
      segments.push({ node: t, start: text.length, end: text.length + t.data.length })
      text += t.data
    } else if ((n as Element).tagName === 'BR') {
      text += ' '
    }
  }
  const starts = findMatches(text, query, foldTurkish(text))
  const len = matchLength(query)
  const pageBox = pageEl.getBoundingClientRect()
  const out: PdfRect[][] = []
  for (const start of starts) {
    const a = locateOffset(segments, start)
    const b = locateOffset(segments, start + len, true)
    if (!a || !b) continue
    const range = document.createRange()
    try {
      range.setStart(a.node as Text, a.offset)
      range.setEnd(b.node as Text, b.offset)
    } catch {
      continue
    }
    const rects = clientRectsToPageRects(
      Array.from(range.getClientRects()).map((c) => ({ left: c.left, top: c.top, width: c.width, height: c.height })),
      pageBox,
    )
    if (rects.length) out.push(rects)
  }
  return out
}

function PdfPageViewImpl({
  doc,
  pageNumber,
  baseWidth,
  baseHeight,
  scale,
  scrollRoot,
  highlights,
  onHighlightClick,
  searchQuery,
  activeMatch,
  activeSerial,
  eager,
  ink,
  fileId,
  ocrStamp = 0,
}: PdfPageViewProps) {
  const pageRef = useRef<HTMLDivElement>(null)
  const canvasHostRef = useRef<HTMLDivElement>(null)
  const textHostRef = useRef<HTMLDivElement>(null)
  const renderedScale = useRef<number | null>(null)
  const [observedNear, setNear] = useState(false)
  const near = observedNear || !!eager
  const [hoverId, setHoverId] = useState<string | null>(null)
  const [textVersion, setTextVersion] = useState(0)
  const [hits, setHits] = useState<PdfRect[][]>([])
  const servedSerial = useRef(-1)
  const geometry = useRef({ w: baseWidth * scale, h: baseHeight * scale, scale })
  useLayoutEffect(() => {
    geometry.current = { w: baseWidth * scale, h: baseHeight * scale, scale }
  }, [baseWidth, baseHeight, scale])

  // Highlight rects are pointer-events: none so the text layer underneath stays
  // selectable; hover and clicks are hit-tested here instead.
  const hitHighlight = (e: MouseEvent<HTMLDivElement>): string | null => {
    const el = pageRef.current
    if (!el || highlights.length === 0) return null
    const point = clientPointToPage(e.clientX, e.clientY, el.getBoundingClientRect())
    if (!point) return null
    const targets: HitTarget[] = highlights.flatMap((n) =>
      n.pdfAnchor ? [{ id: n.id, rects: n.pdfAnchor.rects }] : [],
    )
    return hitTestRects(point, targets)
  }

  const onPageClick = (e: MouseEvent<HTMLDivElement>) => {
    const sel = window.getSelection()
    if (sel && !sel.isCollapsed) return
    const id = hitHighlight(e)
    if (id) onHighlightClick?.(id)
  }

  const onPageMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    const sel = window.getSelection()
    const id = sel && !sel.isCollapsed ? null : hitHighlight(e)
    setHoverId((prev) => (prev === id ? prev : id))
    const el = pageRef.current
    if (!el) return
    const note = id ? highlights.find((n) => n.id === id) : undefined
    if (note) {
      el.title = note.title || note.pdfAnchor?.selectedText || 'Vurgu'
      el.style.cursor = 'pointer'
    } else {
      el.removeAttribute('title')
      el.style.cursor = ''
    }
  }

  const onPageMouseLeave = () => {
    setHoverId(null)
    pageRef.current?.removeAttribute('title')
  }

  // Track whether the page is within the render neighbourhood of the scroll area.
  const margin = marginFor(scale)
  useEffect(() => {
    const el = pageRef.current
    if (!el) return
    return observeVisibility(el, scrollRoot, margin, setNear)
  }, [scrollRoot, margin])

  // While a newer render is pending, show the old raster CSS-scaled (like pdf.js does).
  useLayoutEffect(() => {
    const rs = renderedScale.current
    const t = rs && rs !== scale ? `scale(${scale / rs})` : ''
    if (canvasHostRef.current) canvasHostRef.current.style.transform = t
    if (textHostRef.current) textHostRef.current.style.transform = t
  }, [scale])

  // Render canvas + text layer while near; cancel in-flight work whenever inputs change.
  useEffect(() => {
    const canvasHost = canvasHostRef.current
    const textHost = textHostRef.current
    if (!near || !canvasHost || !textHost) return
    let cancelled = false
    let renderTask: RenderTask | null = null
    let textLayer: { cancel: () => void } | null = null
    let pending: HTMLCanvasElement | null = null
    let release: (() => void) | null = null

    void (async () => {
      try {
        release = await renderLimiter.acquire({
          priority: () => distanceToViewportCenter(pageRef.current, scrollRoot),
          isCancelled: () => cancelled,
        })
        if (!release || cancelled) return
        const [{ pdfjs }, page] = await Promise.all([import('./pdfjs'), doc.getPage(pageNumber)])
        if (cancelled) return
        const viewport = page.getViewport({ scale })
        const dpr = window.devicePixelRatio || 1
        const pixelScale = renderPixelScale(dpr, viewport.width, viewport.height)
        const canvas = document.createElement('canvas')
        pending = canvas
        canvas.width = Math.max(1, Math.floor(viewport.width * pixelScale))
        canvas.height = Math.max(1, Math.floor(viewport.height * pixelScale))
        canvas.style.width = `${Math.floor(viewport.width)}px`
        canvas.style.height = `${Math.floor(viewport.height)}px`
        const ctx = canvas.getContext('2d')
        if (!ctx) return
        renderTask = page.render({
          canvas,
          canvasContext: ctx,
          viewport,
          transform: pixelScale !== 1 ? [pixelScale, 0, 0, pixelScale, 0, 0] : undefined,
        })
        await renderTask.promise
        if (cancelled) return

        // Swap: free the previous backing store first (iOS keeps canvas memory until GC).
        canvasHost.querySelectorAll('canvas').forEach(zeroCanvas)
        canvasHost.replaceChildren(canvas)
        pending = null
        renderedScale.current = scale
        canvasHost.style.transform = ''
        // Free the render slot before the (cheap, but streaming) text layer.
        release()
        release = null

        // A recognised (scanned) page gets a text layer built from its OCR word boxes.
        const ocrWords = fileId ? await getPageOcrWords(fileId, pageNumber) : undefined
        if (cancelled) return
        let container: HTMLElement
        if (ocrWords) {
          container = buildOcrTextLayer(ocrWords, viewport.width, viewport.height, { layer: styles.textLayer, end: styles.endOfContent }, scale)
        } else {
          container = document.createElement('div')
          container.className = styles.textLayer
          container.style.setProperty('--total-scale-factor', String(scale))
          const layer = new pdfjs.TextLayer({
            textContentSource: page.streamTextContent(),
            container,
            viewport,
          })
          textLayer = layer
          await layer.render()
          if (cancelled) return
          // pdf.js "endOfContent": a sentinel the selection can end in, so dragging through empty
          // areas does not make the selection jump to the end of the page.
          const end = document.createElement('div')
          end.className = styles.endOfContent
          container.append(end)
        }
        replaceKeepingSelection(textHost, container)
        textHost.style.transform = ''
        page.cleanup()
        setTextVersion((v) => v + 1)
      } catch (err) {
        const name = (err as { name?: string } | null)?.name
        if (name !== 'RenderingCancelledException' && !cancelled) console.error('PDF page render failed', err)
      } finally {
        release?.()
        if (pending) zeroCanvas(pending)
      }
    })()

    return () => {
      cancelled = true
      renderTask?.cancel()
      textLayer?.cancel()
    }
  }, [near, doc, pageNumber, scale, scrollRoot, fileId])

  // Text of this page was just recognised: swap in the OCR text layer over the canvas that is already there.
  useEffect(() => {
    const textHost = textHostRef.current
    if (!ocrStamp || !fileId || !textHost) return
    let cancelled = false
    void getPageOcrWords(fileId, pageNumber).then((words) => {
      if (cancelled || !words || renderedScale.current === null) return
      const g = geometry.current
      replaceKeepingSelection(textHost, buildOcrTextLayer(words, g.w, g.h, { layer: styles.textLayer, end: styles.endOfContent }, g.scale))
      textHost.style.transform = ''
      setTextVersion((v) => v + 1)
    })
    return () => {
      cancelled = true
    }
  }, [ocrStamp, fileId, pageNumber])

  // Free canvas memory when the page leaves the neighbourhood.
  useEffect(() => {
    if (near) return
    const canvasHost = canvasHostRef.current
    const textHost = textHostRef.current
    canvasHost?.querySelectorAll('canvas').forEach(zeroCanvas)
    canvasHost?.replaceChildren()
    textHost?.replaceChildren()
    renderedScale.current = null
    if (canvasHost) canvasHost.style.transform = ''
    if (textHost) textHost.style.transform = ''
  }, [near])

  // Search hits on the text layer (recomputed after every text layer render).
  useEffect(() => {
    const textHost = textHostRef.current
    const pageEl = pageRef.current
    if (!searchQuery.trim() || !textHost || !pageEl || textVersion === 0) {
      setHits((prev) => (prev.length ? [] : prev))
      return
    }
    setHits(computeHitRects(textHost, pageEl, searchQuery))
  }, [searchQuery, textVersion])

  const activeIndex = activeMatch >= 0 && hits.length > 0 ? Math.min(activeMatch, hits.length - 1) : -1

  // Center the active hit once (after the parent has scrolled to the page).
  useEffect(() => {
    if (activeIndex < 0 || servedSerial.current === activeSerial) return
    const raf = requestAnimationFrame(() => {
      const el = pageRef.current?.querySelector<HTMLElement>('[data-hit-active]')
      if (!el) return
      servedSerial.current = activeSerial
      el.scrollIntoView({ block: 'center', inline: 'nearest' })
    })
    return () => cancelAnimationFrame(raf)
  }, [activeIndex, activeSerial, hits])

  return (
    <div
      ref={pageRef}
      className={styles.page}
      data-page-number={pageNumber}
      style={{ width: baseWidth * scale, height: baseHeight * scale }}
      onClick={onPageClick}
      onMouseMove={onPageMouseMove}
      onMouseLeave={onPageMouseLeave}
    >
      <div ref={canvasHostRef} className={styles.canvasHost} />
      <div ref={textHostRef} className={styles.canvasHost} data-text-layer="" />
      <div className={styles.highlights} aria-hidden="true">
        {highlights.flatMap((note) =>
          (note.pdfAnchor?.rects ?? []).map((r, i) => (
            <div
              key={`${note.id}:${i}`}
              className={`${styles.hl} ${hoverId === note.id ? styles.hlHover : ''}`}
              style={{
                left: `${r.x * 100}%`,
                top: `${r.y * 100}%`,
                width: `${r.w * 100}%`,
                height: `${r.h * 100}%`,
                background: note.pdfAnchor?.color,
              }}
            />
          )),
        )}
        {hits.flatMap((rects, m) =>
          rects.map((r, i) => (
            <div
              key={`s${m}:${i}`}
              className={`${styles.searchHit} ${m === activeIndex ? styles.searchHitActive : ''}`}
              data-hit-active={m === activeIndex ? '' : undefined}
              style={{
                left: `${r.x * 100}%`,
                top: `${r.y * 100}%`,
                width: `${r.w * 100}%`,
                height: `${r.h * 100}%`,
              }}
            />
          )),
        )}
      </div>
      {/* Only pages near the screen get ink canvases: in Kaydırma a long book would otherwise hold two
          full-page canvases for every page (gigabytes of GPU memory, enough to freeze a tablet). */}
      {ink && near && <InkLayer ink={ink} page={pageNumber} width={baseWidth * scale} height={baseHeight * scale} />}
    </div>
  )
}

export const PdfPageView = memo(PdfPageViewImpl)
