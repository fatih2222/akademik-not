import { useCallback, useEffect, useRef, useState, type DragEvent, type PointerEvent as ReactPointerEvent } from 'react'

/** Where a dragged row would land. */
export type DropTarget = { kind: 'inside' | 'before' | 'after'; id: string } | { kind: 'root' }

export interface DragState {
  id: string
  label: string
  x: number
  y: number
  target: DropTarget | null
}

interface Options {
  /** Rows and the root zone of one tree share a scope, so two trees on screen do not mix. */
  scope: string
  enabled?: boolean
  /** Allow dropping before/after a row (top/bottom quarter). Otherwise only "inside". */
  reorder: boolean
  onDrop: (id: string, target: DropTarget) => void
  /** Touch/pen: the long-press was released without moving, so it is a menu, not a drag. */
  onLongPress?: (id: string, x: number, y: number) => void
}

const HOLD_MS = 350 // touch / pen: long-press before the drag starts
const TOUCH_SLOP = 10 // movement that cancels the long-press (the user is scrolling)
const MOUSE_SLOP = 5
const EDGE = 48 // auto-scroll zone height
const IGNORE = 'button, input, textarea, select'

function findScroller(el: HTMLElement | null): HTMLElement | null {
  for (let n = el?.parentElement; n; n = n.parentElement) {
    const oy = getComputedStyle(n).overflowY
    if ((oy === 'auto' || oy === 'scroll') && n.scrollHeight > n.clientHeight) return n
  }
  return null
}

/**
 * Pointer-events drag and drop for tree rows (mouse, touch, pen). Rows get `rowProps(id, label)`;
 * a zone that means "top level" gets `rootProps`. Touch/pen drags start after a long-press so
 * scrolling and taps keep working; a mouse starts after a few pixels of movement.
 */
export function useTreeDrag({ scope, enabled = true, reorder, onDrop, onLongPress }: Options) {
  const [drag, setDrag] = useState<DragState | null>(null)
  const onDropRef = useRef(onDrop)
  const onLongPressRef = useRef(onLongPress)
  const stopRef = useRef<(() => void) | null>(null)
  const activeRef = useRef(false) // a press is pending or a drag is running

  useEffect(() => {
    onDropRef.current = onDrop
    onLongPressRef.current = onLongPress
  })
  useEffect(() => () => stopRef.current?.(), [])

  const begin = useCallback(
    (e: ReactPointerEvent<HTMLElement>, id: string, label: string) => {
      if (!enabled || e.button !== 0 || !e.isPrimary) return
      if ((e.target as Element).closest(IGNORE)) return
      stopRef.current?.()

      const rowEl = e.currentTarget
      const pointerId = e.pointerId
      const touch = e.pointerType !== 'mouse'
      const startX = e.clientX
      const startY = e.clientY
      let x = startX
      let y = startY
      let started = false
      let target: DropTarget | null = null
      let raf = 0
      let timer = 0
      let scroller: HTMLElement | null = null
      activeRef.current = true

      const hit = (): DropTarget | null => {
        const el = document.elementFromPoint(x, y)
        const row = el?.closest<HTMLElement>('[data-tree-row]')
        if (row && row.dataset.treeScope === scope) {
          const rowId = row.dataset.treeRow!
          if (rowId === id) return null
          const r = row.getBoundingClientRect()
          const f = (y - r.top) / Math.max(1, r.height)
          if (reorder && f < 0.25) return { kind: 'before', id: rowId }
          if (reorder && f > 0.75) return { kind: 'after', id: rowId }
          return { kind: 'inside', id: rowId }
        }
        if (!row && el?.closest(`[data-tree-root="${scope}"]`)) return { kind: 'root' }
        return null
      }
      const update = () => {
        target = hit()
        setDrag({ id, label, x, y, target })
      }

      const tick = () => {
        if (scroller) {
          const r = scroller.getBoundingClientRect()
          let dy = 0
          if (y < r.top + EDGE) dy = -Math.ceil(((r.top + EDGE - y) / EDGE) * 14)
          else if (y > r.bottom - EDGE) dy = Math.ceil(((y - (r.bottom - EDGE)) / EDGE) * 14)
          if (dy) {
            const before = scroller.scrollTop
            scroller.scrollTop = before + dy
            if (scroller.scrollTop !== before) update()
          }
        }
        raf = requestAnimationFrame(tick)
      }

      const start = () => {
        started = true
        scroller = findScroller(rowEl)
        if (touch) navigator.vibrate?.(8)
        update()
        raf = requestAnimationFrame(tick)
      }

      const swallowClick = (ev: Event) => {
        ev.preventDefault()
        ev.stopPropagation()
      }
      const onMove = (ev: PointerEvent) => {
        if (ev.pointerId !== pointerId) return
        x = ev.clientX
        y = ev.clientY
        if (started) return update()
        const dist = Math.hypot(x - startX, y - startY)
        if (touch) {
          if (dist > TOUCH_SLOP) stop(false) // the user is scrolling
        } else if (dist > MOUSE_SLOP) start()
      }
      const onUp = (ev: PointerEvent) => {
        if (ev.pointerId !== pointerId) return
        const pressed = started && touch && Math.hypot(ev.clientX - startX, ev.clientY - startY) <= TOUCH_SLOP
        const dropped = started && !pressed ? target : null
        const wasDrag = started
        stop(wasDrag)
        if (pressed && onLongPressRef.current) onLongPressRef.current(id, ev.clientX, ev.clientY)
        else if (dropped) onDropRef.current(id, dropped)
      }
      const onCancel = (ev: PointerEvent) => {
        if (ev.pointerId === pointerId) stop(started)
      }
      const onKey = (ev: KeyboardEvent) => {
        if (ev.key === 'Escape') stop(started)
      }
      const onTouchMove = (ev: TouchEvent) => {
        if (started && ev.cancelable) ev.preventDefault() // no scrolling while dragging
      }
      const onContext = (ev: Event) => {
        if (touch) ev.preventDefault() // no long-press menu
      }

      function stop(suppressClick: boolean) {
        window.removeEventListener('pointermove', onMove)
        window.removeEventListener('pointerup', onUp)
        window.removeEventListener('pointercancel', onCancel)
        window.removeEventListener('keydown', onKey)
        window.removeEventListener('touchmove', onTouchMove)
        window.clearTimeout(timer)
        cancelAnimationFrame(raf)
        stopRef.current = null
        setDrag(null)
        if (suppressClick) {
          // A drag must not also be a click on the row (navigation).
          window.addEventListener('click', swallowClick, true)
          window.setTimeout(() => window.removeEventListener('click', swallowClick, true), 80)
        }
        window.setTimeout(() => {
          window.removeEventListener('contextmenu', onContext, true)
          activeRef.current = false
        }, 120)
      }

      stopRef.current = () => stop(false)
      window.addEventListener('pointermove', onMove)
      window.addEventListener('pointerup', onUp)
      window.addEventListener('pointercancel', onCancel)
      window.addEventListener('keydown', onKey)
      if (touch) {
        window.addEventListener('touchmove', onTouchMove, { passive: false })
        window.addEventListener('contextmenu', onContext, true)
        timer = window.setTimeout(start, HOLD_MS)
      }
    },
    [enabled, reorder, scope],
  )

  const rowProps = (id: string, label: string) => ({
    'data-tree-row': id,
    'data-tree-scope': scope,
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => begin(e, id, label),
    // The browser's own link drag would steal the pointer.
    onDragStart: (e: DragEvent) => e.preventDefault(),
  })
  const rootProps = { 'data-tree-root': scope }

  /** Drop indicator of a row: where the dragged item would land relative to it. */
  const dropAt = (id: string): 'inside' | 'before' | 'after' | null => {
    const t = drag?.target
    return t && t.kind !== 'root' && t.id === id ? t.kind : null
  }

  return {
    drag,
    rowProps,
    rootProps,
    dropAt,
    isDragging: (id: string) => drag?.id === id,
    rootActive: drag?.target?.kind === 'root',
  }
}
