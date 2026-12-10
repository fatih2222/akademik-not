import { memo, useEffect, useRef, useState, type MouseEvent } from 'react'
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist'
import type { Note } from '../../data'
import { clientPointToPage, hitTestRects, type HitTarget } from './geometry'
import styles from './PdfViewer.module.css'

/** Max canvas pixels (iOS Safari limit is ~16.7M). */
const MAX_CANVAS_PIXELS = 16_000_000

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
}: PdfPageViewProps) {
  const pageRef = useRef<HTMLDivElement>(null)
  const canvasHostRef = useRef<HTMLDivElement>(null)
  const textHostRef = useRef<HTMLDivElement>(null)
  const [near, setNear] = useState(false)
  const hoveredId = useRef<string | null>(null)

  // Highlight rects are pointer-events: none so the text layer underneath stays
  // selectable; clicks are hit-tested here instead. Only used when no selection exists.
  const hitHighlight = (e: MouseEvent<HTMLDivElement>): string | null => {
    const el = pageRef.current
    if (!el) return null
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

  // Native title tooltip only while hovering a highlight (set on the page container).
  const onPageMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    const id = hitHighlight(e)
    if (id === hoveredId.current) return
    hoveredId.current = id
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

  // Track whether the page is within ~1.5 viewports of the scroll area.
  useEffect(() => {
    const el = pageRef.current
    if (!el) return
    const io = new IntersectionObserver((entries) => setNear(entries[entries.length - 1].isIntersecting), {
      root: scrollRoot,
      rootMargin: '150% 0px',
    })
    io.observe(el)
    return () => io.disconnect()
  }, [scrollRoot])

  // Render canvas + text layer while near; release them when far away.
  useEffect(() => {
    const canvasHost = canvasHostRef.current
    const textHost = textHostRef.current
    if (!near || !canvasHost || !textHost) return
    let cancelled = false
    let renderTask: RenderTask | null = null
    let textLayer: { cancel: () => void } | null = null

    void (async () => {
      try {
        const [{ pdfjs }, page] = await Promise.all([import('./pdfjs'), doc.getPage(pageNumber)])
        if (cancelled) return
        const viewport = page.getViewport({ scale })
        const dpr = window.devicePixelRatio || 1
        const pixelScale = Math.min(dpr, Math.sqrt(MAX_CANVAS_PIXELS / (viewport.width * viewport.height)))
        const canvas = document.createElement('canvas')
        canvas.width = Math.floor(viewport.width * pixelScale)
        canvas.height = Math.floor(viewport.height * pixelScale)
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
        canvasHost.replaceChildren(canvas)

        const container = document.createElement('div')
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
        textHost.replaceChildren(container)
      } catch (err) {
        const name = (err as { name?: string } | null)?.name
        if (name !== 'RenderingCancelledException' && !cancelled) console.error('PDF page render failed', err)
      }
    })()

    return () => {
      cancelled = true
      renderTask?.cancel()
      textLayer?.cancel()
    }
  }, [near, doc, pageNumber, scale])

  // Free canvas memory when the page leaves the neighbourhood.
  useEffect(() => {
    if (near) return
    const canvasHost = canvasHostRef.current
    const textHost = textHostRef.current
    canvasHost?.querySelectorAll('canvas').forEach((c) => {
      c.width = 0
      c.height = 0
    })
    canvasHost?.replaceChildren()
    textHost?.replaceChildren()
  }, [near])

  return (
    <div
      ref={pageRef}
      className={styles.page}
      data-page-number={pageNumber}
      style={{ width: baseWidth * scale, height: baseHeight * scale }}
      onClick={onPageClick}
      onMouseMove={onPageMouseMove}
    >
      <div ref={canvasHostRef} className={styles.canvasHost} />
      <div ref={textHostRef} className={styles.canvasHost} data-text-layer="" />
      <div className={styles.highlights}>
        {highlights.flatMap((note) =>
          (note.pdfAnchor?.rects ?? []).map((r, i) => (
            <div
              key={`${note.id}:${i}`}
              className={styles.hl}
              role="button"
              aria-label={note.title || 'Vurgu'}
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
      </div>
    </div>
  )
}

export const PdfPageView = memo(PdfPageViewImpl)
