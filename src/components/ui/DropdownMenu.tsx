import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { cx } from './cx'
import { MoreIcon } from './icons'
import { IconButton } from './IconButton'
import styles from './DropdownMenu.module.css'

export type MenuItem =
  | {
      type?: 'item'
      label: string
      icon?: ReactNode
      onSelect?: () => void
      /** Navigate instead of calling onSelect. */
      to?: string
      danger?: boolean
      disabled?: boolean
      /** Shortcut hint, e.g. "Ctrl K". */
      hint?: string
    }
  | { type: 'separator' }

interface DropdownMenuProps {
  items: MenuItem[]
  /** Accessible name of the trigger button. */
  label: string
  /** Custom trigger content/button. Receives open state; default is a "more" icon button. */
  trigger?: (props: { open: boolean; toggle: () => void; id: string; ref: React.Ref<HTMLButtonElement> }) => ReactNode
  align?: 'start' | 'end'
}

/** Menu button with arrow-key navigation, type-ahead, Esc / outside click to close. */
export function DropdownMenu({ items, label, trigger, align = 'end' }: DropdownMenuProps) {
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState({ x: 0, y: 0, flip: false })
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const id = useId()
  const navigate = useNavigate()

  function toggle() {
    if (!open && triggerRef.current) {
      const r = triggerRef.current.getBoundingClientRect()
      const flip = r.bottom + 280 > window.innerHeight && r.top > 280
      setPos({ x: align === 'end' ? r.right : r.left, y: flip ? r.top - 4 : r.bottom + 4, flip })
    }
    setOpen(!open)
  }
  function close(restoreFocus = true) {
    setOpen(false)
    if (restoreFocus) triggerRef.current?.focus()
  }

  const enabled = () => Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])') ?? [])

  useEffect(() => {
    if (!open) return
    enabled()[0]?.focus()
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node
      if (!menuRef.current?.contains(t) && !triggerRef.current?.contains(t)) setOpen(false)
    }
    const onScroll = () => setOpen(false)
    document.addEventListener('pointerdown', onDown)
    window.addEventListener('resize', onScroll)
    window.addEventListener('scroll', onScroll, true)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      window.removeEventListener('resize', onScroll)
      window.removeEventListener('scroll', onScroll, true)
    }
  }, [open])

  function onKeyDown(e: KeyboardEvent) {
    const els = enabled()
    const idx = els.indexOf(document.activeElement as HTMLElement)
    let next = -1
    if (e.key === 'ArrowDown') next = (idx + 1) % els.length
    else if (e.key === 'ArrowUp') next = (idx - 1 + els.length) % els.length
    else if (e.key === 'Home') next = 0
    else if (e.key === 'End') next = els.length - 1
    else if (e.key === 'Escape') {
      e.preventDefault()
      return close()
    } else if (e.key === 'Tab') {
      return close(false)
    } else if (e.key.length === 1 && /\S/.test(e.key)) {
      const k = e.key.toLowerCase()
      const from = [...els.slice(idx + 1), ...els.slice(0, idx + 1)]
      const hit = from.find((el) => el.textContent?.trim().toLowerCase().startsWith(k))
      if (hit) next = els.indexOf(hit)
    }
    if (next >= 0) {
      e.preventDefault()
      els[next]?.focus()
    }
  }

  function select(item: Extract<MenuItem, { label: string }>) {
    if (item.disabled) return
    close()
    if (item.to) navigate(item.to)
    else item.onSelect?.()
  }

  const props = { open, toggle, id, ref: triggerRef }
  return (
    <>
      {trigger ? (
        trigger(props)
      ) : (
        <IconButton
          ref={triggerRef}
          label={label}
          icon={<MoreIcon size={20} />}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls={open ? id : undefined}
          pressed={undefined}
          onClick={toggle}
        />
      )}
      {open &&
        createPortal(
          <div
            ref={menuRef}
            id={id}
            role="menu"
            aria-label={label}
            className={cx(styles.menu, align === 'end' ? styles.alignEnd : styles.alignStart, pos.flip && styles.up)}
            style={{
              top: pos.flip ? undefined : pos.y,
              bottom: pos.flip ? window.innerHeight - pos.y : undefined,
              left: align === 'start' ? pos.x : undefined,
              right: align === 'end' ? window.innerWidth - pos.x : undefined,
            }}
            onKeyDown={onKeyDown}
          >
            {items.map((item, i) =>
              item.type === 'separator' ? (
                <div key={i} role="separator" className={styles.sep} />
              ) : (
                <button
                  key={`${item.label}-${i}`}
                  type="button"
                  role="menuitem"
                  tabIndex={-1}
                  aria-disabled={item.disabled || undefined}
                  className={cx(styles.item, item.danger && styles.danger)}
                  onClick={() => select(item)}
                >
                  {item.icon && <span className={styles.icon}>{item.icon}</span>}
                  <span className={styles.text}>{item.label}</span>
                  {item.hint && <span className={styles.hint}>{item.hint}</span>}
                </button>
              ),
            )}
          </div>,
          document.body,
        )}
    </>
  )
}
