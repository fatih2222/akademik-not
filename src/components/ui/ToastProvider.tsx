import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useInRouterContext, useLocation } from 'react-router-dom'
import { cx } from './cx'
import { CloseIcon, ErrorIcon, InfoIcon, SuccessIcon } from './icons'
import { Icon } from './Icon'
import { IconButton } from './IconButton'
import { ToastContext, type ToastApi, type ToastOptions } from './toastContext'
import styles from './Toast.module.css'

type Tone = 'success' | 'error' | 'info'
interface ToastItem extends ToastOptions {
  id: string
  tone: Tone
  message: string
  count: number
  stamp: number
}

const ICONS = { success: SuccessIcon, error: ErrorIcon, info: InfoIcon }
let counter = 0
const MERGE_MS = 4000
const MAX_VISIBLE = 2
/** No toast lives longer than this, whatever its options say. */
const MAX_DURATION = 8000
/** Defaults: short like iOS banners; longer when there is something to tap or read. */
const DEFAULT_MS = 3000
const ERROR_MS = 5000
const ACTION_MS = 6000
/** Toasts younger than this survive a route change (an action often shows one and then navigates). */
const NAV_GRACE_MS = 1200

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([])
  const inRouter = useInRouterContext()

  const dismiss = useCallback((id: string) => setItems((list) => list.filter((t) => t.id !== id)), [])
  const push = useCallback((tone: Tone, message: string, options?: ToastOptions) => {
    const now = Date.now()
    let id = `toast-${++counter}`
    setItems((list) => {
      const keyed = options?.key ? list.find((t) => t.key === options.key) : undefined
      if (keyed) {
        id = keyed.id
        return list.map((t) => (t === keyed ? { ...t, ...options, tone, message, count: 1, stamp: now } : t))
      }
      const same = list.find((t) => t.tone === tone && t.message === message && now - t.stamp < MERGE_MS)
      if (same) {
        id = same.id
        return list.map((t) => (t === same ? { ...t, ...options, count: t.count + 1, stamp: now } : t))
      }
      return [...list.slice(-(MAX_VISIBLE - 1)), { id, tone, message, ...options, count: 1, stamp: now }]
    })
    return id
  }, [])

  /** Route change: drop finished-looking toasts (no action, not sticky) that belong to the old page. */
  const dismissStale = useCallback(() => {
    const now = Date.now()
    setItems((list) => {
      const keep = list.filter((t) => t.duration === 0 || now - t.stamp < NAV_GRACE_MS)
      return keep.length === list.length ? list : keep
    })
  }, [])

  const api = useMemo<ToastApi>(
    () => ({
      success: (m, o) => push('success', m, o),
      error: (m, o) => push('error', m, o),
      info: (m, o) => push('info', m, o),
      dismiss,
    }),
    [push, dismiss],
  )

  return (
    <ToastContext.Provider value={api}>
      {children}
      {inRouter && <RouteWatcher onChange={dismissStale} />}
      <div className={styles.viewport} aria-label="Bildirimler">
        {items.map((t) => (
          <ToastView key={t.id} item={t} onDismiss={() => dismiss(t.id)} />
        ))}
      </div>
    </ToastContext.Provider>
  )
}

function RouteWatcher({ onChange }: { onChange: () => void }) {
  const { pathname } = useLocation()
  const prev = useRef(pathname)
  const cb = useRef(onChange)
  useEffect(() => {
    cb.current = onChange
  })
  useEffect(() => {
    if (prev.current === pathname) return
    prev.current = pathname
    cb.current()
  }, [pathname])
  return null
}

function ToastView({ item, onDismiss }: { item: ToastItem; onDismiss: () => void }) {
  const { tone, message, action } = item
  const requested = item.duration ?? (action ? ACTION_MS : tone === 'error' ? ERROR_MS : DEFAULT_MS)
  const duration = requested ? Math.min(requested, MAX_DURATION) : 0
  const [paused, setPaused] = useState(false)
  const dismissRef = useRef(onDismiss)
  useEffect(() => {
    dismissRef.current = onDismiss
  })

  useEffect(() => {
    if (!duration || paused) return
    const t = window.setTimeout(() => dismissRef.current(), duration)
    return () => window.clearTimeout(t)
  }, [duration, paused, item.stamp])

  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={cx(styles.toast, styles[tone])}
      // Mouse/pen: pause while hovering. Touch: pause only while pressed (a touch never "leaves").
      onPointerEnter={(e) => e.pointerType !== 'touch' && setPaused(true)}
      onPointerLeave={(e) => e.pointerType !== 'touch' && setPaused(false)}
      onPointerDown={(e) => e.pointerType === 'touch' && setPaused(true)}
      onPointerUp={() => setPaused(false)}
      onPointerCancel={() => setPaused(false)}
      // Keyboard focus pauses too, but a tapped (non-keyboard) focus must not hold the toast forever.
      onFocus={(e) => (e.target as HTMLElement).matches(':focus-visible') && setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <Icon icon={ICONS[tone]} size={20} className={styles.icon} />
      <span className={styles.message}>
        {message}
        {item.count > 1 && <span className={styles.count}> ×{item.count}</span>}
      </span>
      {action && (
        <button
          type="button"
          className={styles.action}
          onClick={() => {
            action.onClick()
            onDismiss()
          }}
        >
          {action.label}
        </button>
      )}
      <IconButton label="Kapat" icon={<CloseIcon size={16} />} size="sm" tooltip={false} onClick={onDismiss} className={styles.close} />
    </div>
  )
}
