import { useEffect, useRef, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { Button } from '../ui'
import { PANEL_MIN, clampPanelWidth, stepPanelWidth } from './panelWidth'
import styles from './split.module.css'

interface SplitViewProps {
  main: ReactNode
  panel: ReactNode
  open: boolean
  /** Bottom sheet (half-height panel) instead of a right-hand panel. */
  portrait: boolean
  /** Landscape only: give the main area this width (px) and the panel everything else. */
  mainWidth?: number | null
  /** Landscape only: the width the reader chose for the panel; null = the default layout. */
  panelWidth?: number | null
  /** Resize mode: a handle on the panel edge plus a strip with "Sıfırla" and "Bitti". */
  resizing?: boolean
  onPanelWidth?: (width: number) => void
  onResetPanelWidth?: () => void
  onResizeDone?: () => void
}

/**
 * Main content plus a side panel (right in landscape, bottom sheet in portrait). By default the
 * main area keeps the spread at full size and the panel takes the rest; the reader can fix the
 * panel width in resize mode (only then is a handle shown).
 */
export function SplitView({ main, panel, open, portrait, mainWidth, panelWidth, resizing, onPanelWidth, onResetPanelWidth, onResizeDone }: SplitViewProps) {
  const userWidth = open && !portrait && panelWidth != null ? panelWidth : null
  const fit = open && !portrait && userWidth == null && mainWidth != null && mainWidth > 0
  const rootRef = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLElement>(null)
  const dragging = useRef(false)
  const showResize = !!resizing && open && !portrait

  const handleRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (showResize) handleRef.current?.focus({ preventScroll: true })
  }, [showResize])

  // The "/" menu of the editor is a portal on <body>; it learns the panel's box through these.
  useEffect(() => {
    const el = panelRef.current
    if (!open || !el) return
    const root = document.documentElement
    const publish = () => {
      const r = el.getBoundingClientRect()
      root.style.setProperty('--note-panel-left', `${Math.round(r.left)}px`)
      root.style.setProperty('--note-panel-width', `${Math.round(r.width)}px`)
    }
    publish()
    const ro = new ResizeObserver(publish)
    ro.observe(el)
    window.addEventListener('resize', publish)
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', publish)
      root.style.removeProperty('--note-panel-left')
      root.style.removeProperty('--note-panel-width')
    }
  }, [open])

  const containerWidth = () => rootRef.current?.getBoundingClientRect().width ?? window.innerWidth

  function widthFromPointer(clientX: number) {
    const rect = rootRef.current?.getBoundingClientRect()
    if (!rect) return PANEL_MIN
    return clampPanelWidth(rect.right - clientX, rect.width)
  }

  function onPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    dragging.current = true
  }
  function onPointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    if (!dragging.current) return
    onPanelWidth?.(widthFromPointer(e.clientX))
  }
  function onPointerUp(e: ReactPointerEvent<HTMLDivElement>) {
    dragging.current = false
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
  }
  function onHandleKey(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault()
      const current = panelRef.current?.getBoundingClientRect().width ?? PANEL_MIN
      onPanelWidth?.(stepPanelWidth(current, e.key === 'ArrowLeft' ? 'wider' : 'narrower', e.shiftKey, containerWidth()))
    } else if (e.key === 'Escape' || e.key === 'Enter') {
      e.preventDefault()
      onResizeDone?.()
    }
  }

  return (
    <div ref={rootRef} className={styles.root} data-portrait={portrait} data-open={open} data-fit-main={fit || undefined}>
      <div className={styles.main} style={fit ? { flex: '0 1 auto', width: mainWidth } : undefined}>
        {main}
      </div>
      {open && (
        <aside
          ref={panelRef}
          className={styles.panel}
          aria-label="Not paneli"
          data-note-panel=""
          data-user-width={userWidth != null || undefined}
          data-resizing={showResize || undefined}
          style={userWidth != null ? { width: userWidth } : undefined}
        >
          {showResize && (
            <div className={styles.resizeBar} role="group" aria-label="Panel boyutlandırma">
              <span className={styles.resizeHint}>Sürükleyerek genişliği ayarlayın</span>
              <Button size="sm" variant="ghost" disabled={panelWidth == null} onClick={onResetPanelWidth}>
                Sıfırla
              </Button>
              <Button size="sm" variant="primary" onClick={onResizeDone}>
                Bitti
              </Button>
            </div>
          )}
          {showResize && (
            <div
              className={styles.handle}
              role="separator"
              aria-orientation="vertical"
              aria-label="Panel genişliği"
              aria-valuemin={PANEL_MIN}
              aria-valuenow={panelWidth ?? undefined}
              tabIndex={0}
              ref={handleRef}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
              onKeyDown={onHandleKey}
            >
              <span className={styles.grip} />
            </div>
          )}
          {panel}
        </aside>
      )}
    </div>
  )
}
