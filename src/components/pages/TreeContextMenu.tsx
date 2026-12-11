import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { cx, type MenuItem } from '../ui'
import styles from '../ui/DropdownMenu.module.css'

interface Props {
  x: number
  y: number
  label: string
  items: MenuItem[]
  onClose: () => void
}

/** Menu at a pointer position (long-press on a tree row). Closes on outside tap, Esc and scroll. */
export function TreeContextMenu({ x, y, label, items, onClose }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const navigate = useNavigate()
  const [pos, setPos] = useState({ left: x, top: y })

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const r = el.getBoundingClientRect()
    const left = Math.max(8, Math.min(x, window.innerWidth - r.width - 8))
    const top = Math.max(8, Math.min(y, window.innerHeight - r.height - 8))
    setPos({ left, top }) // eslint-disable-line react-hooks/set-state-in-effect -- measured after paint
  }, [x, y])

  useEffect(() => {
    const t = window.setTimeout(() => ref.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus(), 0)
    // The finger that opened the menu is still lifting: ignore its pointerup/click for a moment.
    const armed = Date.now() + 250
    const onDown = (e: PointerEvent) => {
      if (Date.now() < armed) return
      if (!ref.current?.contains(e.target as Node)) onClose()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('pointerdown', onDown, true)
    window.addEventListener('keydown', onKey)
    window.addEventListener('resize', onClose)
    window.addEventListener('scroll', onClose, true)
    return () => {
      window.clearTimeout(t)
      document.removeEventListener('pointerdown', onDown, true)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', onClose)
      window.removeEventListener('scroll', onClose, true)
    }
  }, [onClose])

  return createPortal(
    <div ref={ref} role="menu" aria-label={label} className={styles.menu} style={{ left: pos.left, top: pos.top }}>
      {items.map((item, i) =>
        item.type === 'separator' ? (
          <div key={i} role="separator" className={styles.sep} />
        ) : (
          <button
            key={`${item.label}-${i}`}
            type="button"
            role="menuitem"
            className={cx(styles.item, item.danger && styles.danger)}
            style={{ minHeight: 44 }}
            onClick={() => {
              onClose()
              if (item.to) navigate(item.to)
              else item.onSelect?.()
            }}
          >
            {item.icon && <span className={styles.icon}>{item.icon}</span>}
            <span className={styles.text}>{item.label}</span>
          </button>
        ),
      )}
    </div>,
    document.body,
  )
}
