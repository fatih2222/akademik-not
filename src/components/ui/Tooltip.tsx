import {
  cloneElement,
  useEffect,
  useId,
  useRef,
  useState,
  type FocusEvent,
  type PointerEvent,
  type ReactElement,
} from 'react'
import { createPortal } from 'react-dom'
import styles from './Tooltip.module.css'

interface TooltipProps {
  content: string
  /** A single focusable element. It receives aria-describedby and hover/focus handlers. */
  children: ReactElement<Record<string, unknown>>
  side?: 'top' | 'bottom'
  delay?: number
}

/** Hover/focus tooltip (mouse + keyboard; never opens on touch). */
export function Tooltip({ content, children, side = 'bottom', delay = 450 }: TooltipProps) {
  const id = useId()
  const timer = useRef<number | undefined>(undefined)
  const [pos, setPos] = useState<{ x: number; y: number; side: 'top' | 'bottom' } | null>(null)

  useEffect(() => () => window.clearTimeout(timer.current), [])

  function open(el: Element, wait: number) {
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      const r = el.getBoundingClientRect()
      const flip = side === 'bottom' && r.bottom + 48 > window.innerHeight
      const s = flip ? 'top' : side
      setPos({ x: r.left + r.width / 2, y: s === 'bottom' ? r.bottom + 6 : r.top - 6, side: s })
    }, wait)
  }
  function close() {
    window.clearTimeout(timer.current)
    setPos(null)
  }

  const props = children.props as {
    onPointerEnter?: (e: PointerEvent) => void
    onPointerLeave?: (e: PointerEvent) => void
    onFocus?: (e: FocusEvent) => void
    onBlur?: (e: FocusEvent) => void
    onKeyDown?: (e: React.KeyboardEvent) => void
  }

  return (
    <>
      {cloneElement(children, {
        'aria-describedby': pos ? id : undefined,
        onPointerEnter: (e: PointerEvent) => {
          props.onPointerEnter?.(e)
          if (e.pointerType === 'mouse') open(e.currentTarget, delay)
        },
        onPointerLeave: (e: PointerEvent) => {
          props.onPointerLeave?.(e)
          close()
        },
        onFocus: (e: FocusEvent) => {
          props.onFocus?.(e)
          if (e.currentTarget.matches(':focus-visible')) open(e.currentTarget, 0)
        },
        onBlur: (e: FocusEvent) => {
          props.onBlur?.(e)
          close()
        },
        onKeyDown: (e: React.KeyboardEvent) => {
          props.onKeyDown?.(e)
          if (e.key === 'Escape') close()
        },
      })}
      {pos &&
        createPortal(
          <div
            id={id}
            role="tooltip"
            className={styles.tip}
            data-side={pos.side}
            style={{ left: pos.x, top: pos.y }}
          >
            {content}
          </div>,
          document.body,
        )}
    </>
  )
}
