import type { ReactNode } from 'react'
import { Icon } from './Icon'
import type { LucideIcon } from './icons'
import styles from './EmptyState.module.css'

interface EmptyStateProps {
  icon?: LucideIcon
  title: string
  text?: ReactNode
  /** Usually a <Button>. */
  action?: ReactNode
  /** Smaller padding, for inline use inside cards/panels. */
  compact?: boolean
  /** No fade-in: for a view that replaces another in place (the fade would start with a blank frame). */
  still?: boolean
}

export function EmptyState({ icon, title, text, action, compact, still }: EmptyStateProps) {
  return (
    <div className={`${styles.box} ${compact ? styles.compact : ''} ${still ? styles.still : ''}`}>
      {icon && (
        <span className={styles.icon}>
          <Icon icon={icon} size={compact ? 24 : 34} strokeWidth={1.6} />
        </span>
      )}
      <h3 className={styles.title}>{title}</h3>
      {text && <div className={styles.text}>{text}</div>}
      {action && <div className={styles.action}>{action}</div>}
    </div>
  )
}
