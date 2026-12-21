import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { cx } from './cx'
import { CloseIcon } from './icons'
import { IconButton } from './IconButton'
import styles from './Dialog.module.css'

export interface DialogProps {
  open: boolean
  onClose: () => void
  title: ReactNode
  description?: ReactNode
  children?: ReactNode
  /** Action row (usually Buttons), right-aligned. */
  footer?: ReactNode
  size?: 'sm' | 'md' | 'lg'
  /** Allow closing via Esc / backdrop click / close button (default true). */
  dismissable?: boolean
  /** Role 'alertdialog' for confirmations. */
  alert?: boolean
  /**
   * 'sheet' = iPad form sheet (title leading, close button, actions trailing);
   * 'alert' = compact iOS alert (centered text, equal-width actions, no close button).
   * Default: 'alert' when `alert` is set, otherwise 'sheet'.
   */
  variant?: 'sheet' | 'alert'
}

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])'

/**
 * Modal dialog rendered in a portal: focus trap, Esc to close, backdrop click, scroll lock,
 * focus restored on close. Put `data-autofocus` on the element that should receive initial focus.
 */
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
  dismissable = true,
  alert,
  variant,
}: DialogProps) {
  const layout = variant ?? (alert ? 'alert' : 'sheet')
  const panel = useRef<HTMLDivElement>(null)
  const titleId = useId()
  const descId = useId()
  // Controlled fields keep value === defaultValue, so remember that the user typed something.
  const typed = useRef(false)
  const onCloseRef = useRef(onClose)
  useEffect(() => {
    onCloseRef.current = onClose
  })

  // Stay mounted for a short exit animation; "shown" follows "open" in the same render (focus needs the panel).
  const [shown, setShown] = useState(open)
  if (open && !shown) setShown(true)
  const rendered = open || shown
  const closing = !open && shown
  useEffect(() => {
    if (open || !shown) return
    const done = () => {
      setShown(false)
    }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      done()
      return
    }
    const t = window.setTimeout(done, 180)
    return () => window.clearTimeout(t)
  }, [open, shown])

  useEffect(() => {
    if (!open) return
    typed.current = false
    const previous = document.activeElement as HTMLElement | null
    const el = panel.current
    const target = el?.querySelector<HTMLElement>('[data-autofocus]') ?? el?.querySelector<HTMLElement>(FOCUSABLE) ?? el
    target?.focus()
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prevOverflow
      previous?.focus?.()
    }
  }, [open])

  if (!rendered) return null

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === 'Escape' && dismissable) {
      e.stopPropagation()
      onClose()
      return
    }
    if (e.key !== 'Tab') return
    const items = Array.from(panel.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])
    if (items.length === 0) {
      e.preventDefault()
      return
    }
    const first = items[0]
    const last = items[items.length - 1]
    if (e.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) {
      e.preventDefault()
      last.focus()
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault()
      first.focus()
    }
  }

  return createPortal(
    <div
      className={styles.backdrop}
      data-closing={closing || undefined}
      onMouseDown={(e) => {
        // A stray tap outside must not throw away typed text: only close untouched dialogs this way.
        if (e.target === e.currentTarget && dismissable && !typed.current && !hasTypedText(panel.current)) onClose()
      }}
    >
      <div
        ref={panel}
        role={alert ? 'alertdialog' : 'dialog'}
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
        tabIndex={-1}
        data-closing={closing || undefined}
        className={cx(styles.panel, styles[size], layout === 'alert' && styles.alert)}
        onAnimationEnd={(e) => {
          if (closing && e.target === e.currentTarget) {
            setShown(false)
          }
        }}
        onKeyDown={onKeyDown}
        onInput={(e) => {
          const t = e.target as HTMLElement
          if (t.matches('textarea, input[type=text], input[type=search], input[type=url], input[type=number], input:not([type]), [contenteditable="true"]')) typed.current = true
        }}
      >
        <div className={styles.head}>
          <h2 id={titleId} className={styles.title}>
            {title}
          </h2>
          {dismissable && layout === 'sheet' && (
            <IconButton
              label="Kapat"
              icon={<CloseIcon size={16} strokeWidth={2.5} />}
              size="sm"
              variant="secondary"
              className={styles.close}
              onClick={() => onClose()}
              tooltip={false}
            />
          )}
        </div>
        {description && (
          <p id={descId} className={styles.desc}>
            {description}
          </p>
        )}
        {children && <div className={styles.body}>{children}</div>}
        {footer && <div className={styles.footer}>{footer}</div>}
      </div>
    </div>,
    document.body,
  )
}

/** True when a text field inside the dialog holds something the user typed. */
function hasTypedText(root: HTMLElement | null): boolean {
  if (!root) return false
  for (const el of root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('textarea, input')) {
    if (el instanceof HTMLInputElement && !['text', 'search', 'url', 'number', ''].includes(el.type)) continue
    if (el.readOnly || el.disabled) continue
    if (el.value.trim() && el.value !== el.defaultValue) return true
  }
  return [...root.querySelectorAll<HTMLElement>('[contenteditable="true"]')].some((el) => !!el.textContent?.trim())
}
