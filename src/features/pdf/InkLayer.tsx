import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react'
import type { InkStroke } from '../../data'
import { appendPoint, ERASER_RADIUS, finishPoints, normalisePoint, strokeWidthFor, type InkColor, type InkMode } from './ink'
import { drawAll, drawStroke, overlayPixelScale, resolveInkColors, sizeCanvas } from './inkRender'
import type { InkStore } from './inkStore'
import { penPressed, penReleased, penActive } from './penGuard'
import styles from './PdfViewer.module.css'

/** Everything a page needs to show and edit ink; one stable object per setting change. */
export interface InkContext {
  store: InkStore
  /** Kalem mode: the overlay captures pen / mouse input. */
  active: boolean
  mode: InkMode
  color: InkColor
  night: boolean
}

interface InkLayerProps {
  ink: InkContext
  page: number
  /** Page size in CSS px (already scaled). */
  width: number
  height: number
}

/**
 * Ink overlay of one page: a canvas with the saved strokes and a live canvas for the stroke being
 * drawn. Pen always draws (mouse too) while Kalem is on; touch never does (it keeps scrolling).
 */
export function InkLayer({ ink, page, width, height }: InkLayerProps) {
  const { store, active } = ink
  const wrapRef = useRef<HTMLDivElement>(null)
  const mainRef = useRef<HTMLCanvasElement>(null)
  const liveRef = useRef<HTMLCanvasElement>(null)
  const staleLive = useRef(false)
  const strokes = useSyncExternalStore(
    (cb) => store.subscribe(page, cb),
    () => store.get(page),
  )
  const settings = useRef({ mode: ink.mode, color: ink.color, night: ink.night, width, height })
  useLayoutEffect(() => {
    settings.current = { mode: ink.mode, color: ink.color, night: ink.night, width, height }
  })

  useEffect(() => {
    void store.ensure(page)
  }, [store, page])

  // Saved strokes: redraw on any change of data, size or theme (synchronously, so a resize never flashes).
  useLayoutEffect(() => {
    const main = mainRef.current
    const live = liveRef.current
    const wrap = wrapRef.current
    if (!main || !live || !wrap || width <= 0 || height <= 0) return
    const scale = overlayPixelScale(window.devicePixelRatio || 1, width, height)
    // Memory: a page-sized canvas is only kept while it is needed (saved strokes / the pen is down
    // in Kalem mode). Otherwise every page near the screen held two empty full-size bitmaps, and
    // zoomed in (Sayfa mode) that was tens of megapixels for nothing.
    if (strokes.length > 0) {
      sizeCanvas(main, width, height, scale)
      drawAll(main, strokes, width, height, scale, resolveInkColors(wrap))
    } else sizeCanvas(main, 1, 1, 1)
    if (active) sizeCanvas(live, width, height, scale)
    else sizeCanvas(live, 1, 1, 1)
    if (staleLive.current) {
      staleLive.current = false
      live.getContext('2d')?.clearRect(0, 0, live.width, live.height)
    }
  }, [strokes, width, height, ink.night, active])

  // Pointer input.
  useEffect(() => {
    const live = liveRef.current
    const wrap = wrapRef.current
    if (!live || !wrap || !active) return

    let drawing: { id: number; points: number[]; mode: InkMode; color: InkColor; pen: boolean; erased: boolean } | null = null
    let raf = 0

    const aspect = () => settings.current.height / Math.max(1, settings.current.width)

    const paintLive = () => {
      raf = 0
      const d = drawing
      if (!d || d.mode === 'eraser') return
      const { width: w, height: h } = settings.current
      const scale = overlayPixelScale(window.devicePixelRatio || 1, w, h)
      const ctx = live.getContext('2d')
      if (!ctx) return
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.clearRect(0, 0, live.width, live.height)
      ctx.setTransform(scale, 0, 0, scale, 0, 0)
      const tool = d.mode === 'highlighter' ? 'highlighter' : 'pen'
      drawStroke(ctx, { tool, color: d.color, width: strokeWidthFor(tool), points: d.points }, w, h, resolveInkColors(wrap))
    }

    const addPoint = (e: PointerEvent) => {
      const d = drawing
      if (!d) return
      const p = normalisePoint(e.clientX, e.clientY, live.getBoundingClientRect())
      if (d.mode === 'eraser') {
        if (store.erase(page, p.x, p.y, ERASER_RADIUS, aspect(), d.erased)) d.erased = true
        return
      }
      appendPoint(d.points, p.x, p.y, aspect())
    }

    const onDown = (e: PointerEvent) => {
      if (e.pointerType === 'touch') {
        // Palm rejection: a touch while the pen is down must not scroll, pinch or turn pages.
        if (penActive()) {
          e.preventDefault()
          e.stopPropagation()
        }
        return
      }
      if (e.pointerType === 'mouse' && e.button !== 0) return
      e.preventDefault()
      e.stopPropagation()
      if (e.pointerType === 'pen') penPressed()
      if (drawing) return
      try {
        live.setPointerCapture(e.pointerId)
      } catch {
        /* pointer already gone */
      }
      const s = settings.current
      drawing = { id: e.pointerId, points: [], mode: s.mode, color: s.color, pen: e.pointerType === 'pen', erased: false }
      addPoint(e)
      if (!raf) raf = requestAnimationFrame(paintLive)
    }

    const onMove = (e: PointerEvent) => {
      const d = drawing
      if (!d || e.pointerId !== d.id) return
      e.preventDefault()
      e.stopPropagation()
      const events = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : []
      for (const ce of events.length ? events : [e]) addPoint(ce)
      if (!raf) raf = requestAnimationFrame(paintLive)
    }

    const finish = (e: PointerEvent) => {
      if (e.pointerType === 'pen') penReleased()
      const d = drawing
      if (!d || e.pointerId !== d.id) return
      drawing = null
      e.preventDefault()
      e.stopPropagation()
      if (raf) cancelAnimationFrame(raf)
      raf = 0
      if (d.mode === 'eraser') return
      const p = normalisePoint(e.clientX, e.clientY, live.getBoundingClientRect())
      const points = finishPoints(d.points, p.x, p.y)
      if (points.length < 2) return
      const tool = d.mode === 'highlighter' ? 'highlighter' : 'pen'
      const stroke: InkStroke = { tool, color: d.color, width: strokeWidthFor(tool), points }
      // The live canvas is cleared after the saved canvas has redrawn, so the stroke never flickers.
      staleLive.current = true
      store.add(page, stroke)
      window.setTimeout(() => {
        if (!staleLive.current) return
        staleLive.current = false
        live.getContext('2d')?.clearRect(0, 0, live.width, live.height)
      }, 250)
    }

    // A click after a stroke must not open the highlight under it.
    const swallowClick = (e: MouseEvent) => {
      e.stopPropagation()
    }
    const noContextMenu = (e: Event) => e.preventDefault()

    live.addEventListener('pointerdown', onDown)
    live.addEventListener('pointermove', onMove)
    live.addEventListener('pointerup', finish)
    live.addEventListener('pointercancel', finish)
    live.addEventListener('click', swallowClick)
    live.addEventListener('contextmenu', noContextMenu)
    return () => {
      if (raf) cancelAnimationFrame(raf)
      live.removeEventListener('pointerdown', onDown)
      live.removeEventListener('pointermove', onMove)
      live.removeEventListener('pointerup', finish)
      live.removeEventListener('pointercancel', finish)
      live.removeEventListener('click', swallowClick)
      live.removeEventListener('contextmenu', noContextMenu)
      if (drawing) {
        // Leaving Kalem mode mid-stroke: keep what was drawn.
        const d = drawing
        drawing = null
        if (d.pen) penReleased()
        if (d.mode !== 'eraser' && d.points.length >= 2) {
          const tool = d.mode === 'highlighter' ? 'highlighter' : 'pen'
          store.add(page, { tool, color: d.color, width: strokeWidthFor(tool), points: d.points })
        }
        live.getContext('2d')?.clearRect(0, 0, live.width, live.height)
      }
    }
  }, [active, store, page])

  return (
    <div
      ref={wrapRef}
      className={`${styles.ink} ${ink.night ? styles.inkNight : ''}`}
      data-ink-layer=""
      data-ink-strokes={strokes.length}
      data-ink-active={active ? '' : undefined}
    >
      <canvas ref={mainRef} className={styles.inkCanvas} aria-hidden="true" />
      <canvas ref={liveRef} className={`${styles.inkCanvas} ${styles.inkLive}`} aria-hidden="true" />
    </div>
  )
}
