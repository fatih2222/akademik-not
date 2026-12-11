import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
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

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([])

  const dismiss = useCallback((id: string) => setItems((list) => list.filter((t) => t.id !== id)), [])
  const push = useCallback((tone: Tone, message: string, options?: ToastOptions) => {
    const now = Date.now()
    let id = `toast-${++counter}`
    setItems((list) => {
      const same = list.find((t) => t.tone === tone && t.message === message && now - t.stamp < MERGE_MS)
      if (same) {
        id = same.id
        return list.map((t) => (t === same ? { ...t, ...options, count: t.count + 1, stamp: now } : t))
      }
      return [...list.slice(-(MAX_VISIBLE - 1)), { id, tone, message, ...options, count: 1, stamp: now }]
    })
    return id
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
      <div className={styles.viewport} aria-label="Bildirimler">
        {items.map((t) => (
          <ToastView key={t.id} item={t} onDismiss={() => dismiss(t.id)} />
        ))}
      </div>
    </ToastContext.Provider>
  )
}

function ToastView({ item, onDismiss }: { item: ToastItem; onDismiss: () => void }) {
  const { tone, message, action } = item
  const duration = item.duration ?? (action ? 7000 : tone === 'error' ? 6000 : 4000)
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
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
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
