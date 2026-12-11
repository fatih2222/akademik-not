import { useCallback, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import styles from './split.module.css'

const KEY_LANDSCAPE = 'akademik-not:split-width'
const KEY_PORTRAIT = 'akademik-not:split-height'
const MIN = 0.22
const MAX = 0.75

function load(key: string, fallback: number): number {
  try {
    const v = Number(localStorage.getItem(key))
    return v >= MIN && v <= MAX ? v : fallback
  } catch {
    return fallback
  }
}

interface SplitViewProps {
  main: ReactNode
  panel: ReactNode
  open: boolean
  /** Bottom sheet (half-height panel) instead of a right-hand panel. */
  portrait: boolean
}

/** Main content plus a resizable side panel (right in landscape, bottom sheet in portrait). */
export function SplitView({ main, panel, open, portrait }: SplitViewProps) {
  const rootRef = useRef<HTMLDivElement>(null)
  const [wide, setWide] = useState(() => load(KEY_LANDSCAPE, 0.4))
  const [tall, setTall] = useState(() => load(KEY_PORTRAIT, 0.5))
  const size = portrait ? tall : wide

  const set = useCallback(
    (value: number, persist: boolean) => {
      const v = Math.min(MAX, Math.max(MIN, value))
      if (portrait) setTall(v)
      else setWide(v)
      if (persist) {
        try {
          localStorage.setItem(portrait ? KEY_PORTRAIT : KEY_LANDSCAPE, String(v))
        } catch {
          /* ignore */
        }
      }
      return v
    },
    [portrait],
  )

  function fromPointer(e: PointerEvent): number {
    const r = rootRef.current!.getBoundingClientRect()
    return portrait ? (r.bottom - e.clientY) / r.height : (r.right - e.clientX) / r.width
  }
  const drag = useRef(false)
  const last = useRef(size)

  function onKeyDown(e: KeyboardEvent) {
    const step = e.shiftKey ? 0.1 : 0.03
    const grow = portrait ? 'ArrowUp' : 'ArrowLeft'
    const shrink = portrait ? 'ArrowDown' : 'ArrowRight'
    if (e.key === grow) set(size + step, true)
    else if (e.key === shrink) set(size - step, true)
    else return
    e.preventDefault()
  }

  return (
    <div ref={rootRef} className={styles.root} data-portrait={portrait} data-open={open}>
      <div className={styles.main}>{main}</div>
      {open && (
        <>
          <div
            className={styles.handle}
            role="separator"
            aria-orientation={portrait ? 'horizontal' : 'vertical'}
            aria-label="Not panelini yeniden boyutlandır"
            aria-valuemin={Math.round(MIN * 100)}
            aria-valuemax={Math.round(MAX * 100)}
            aria-valuenow={Math.round(size * 100)}
            tabIndex={0}
            onKeyDown={onKeyDown}
            onPointerDown={(e) => {
              drag.current = true
              e.currentTarget.setPointerCapture(e.pointerId)
            }}
            onPointerMove={(e) => {
              if (drag.current) last.current = set(fromPointer(e), false)
            }}
            onPointerUp={() => {
              if (!drag.current) return
              drag.current = false
              set(last.current, true)
            }}
            onPointerCancel={() => {
              drag.current = false
            }}
          >
            <span className={styles.grip} />
          </div>
          <aside
            className={styles.panel}
            style={portrait ? { height: `${size * 100}%` } : { width: `${size * 100}%` }}
            aria-label="Not paneli"
          >
            {panel}
          </aside>
        </>
      )}
    </div>
  )
}
