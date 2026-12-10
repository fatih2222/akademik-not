import type { CSSProperties, ReactNode } from 'react'
import { cx } from './cx'
import { CloseIcon } from './icons'
import styles from './Badge.module.css'

export type BadgeTone = 'neutral' | 'primary' | 'accent' | 'success' | 'danger' | 'info'

interface BadgeProps {
  children: ReactNode
  tone?: BadgeTone
  /** Custom color (any CSS color, e.g. a collection color): tinted background + colored text/dot. */
  color?: string
  icon?: ReactNode
  /** Small count-style badge (sidebar counts). */
  count?: boolean
  size?: 'sm' | 'md'
  /** Shows a remove (x) button. */
  onRemove?: () => void
  removeLabel?: string
  className?: string
}

/** Static label / status / count pill. For interactive filters use `Chip`. */
export function Badge({
  children,
  tone = 'neutral',
  color,
  icon,
  count,
  size = 'md',
  onRemove,
  removeLabel = 'Kaldır',
  className,
}: BadgeProps) {
  const style = color ? ({ '--badge-color': color } as CSSProperties) : undefined
  return (
    <span
      className={cx(styles.badge, styles[tone], styles[size], color && styles.custom, count && styles.count, className)}
      style={style}
    >
      {icon}
      {children}
      {onRemove && (
        <button type="button" className={styles.remove} aria-label={removeLabel} onClick={onRemove}>
          <CloseIcon size={12} strokeWidth={2.25} aria-hidden="true" />
        </button>
      )}
    </span>
  )
}
