import type { CSSProperties, MouseEventHandler, ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { cx } from './cx'
import { CloseIcon } from './icons'
import styles from './Chip.module.css'

interface ChipProps {
  children: ReactNode
  /** Filter-style toggle state. */
  selected?: boolean
  onClick?: MouseEventHandler<HTMLElement>
  /** Renders as a router link. */
  to?: string
  /** Prefix with "#" (tag style). */
  tag?: boolean
  /** Accent color (e.g. collection color) shown as a dot. */
  color?: string
  icon?: ReactNode
  /** Adds a remove button after the label. */
  onRemove?: () => void
  removeLabel?: string
  size?: 'sm' | 'md'
  className?: string
}

/**
 * Interactive pill: filter toggle (`selected` + `onClick`), link (`to`) or removable tag
 * (`onRemove`). Static display: use `Badge`.
 */
export function Chip({
  children,
  selected,
  onClick,
  to,
  tag,
  color,
  icon,
  onRemove,
  removeLabel = 'Kaldır',
  size = 'md',
  className,
}: ChipProps) {
  const cls = cx(
    styles.chip,
    styles[size],
    selected && styles.selected,
    (onClick || to) && styles.interactive,
    className,
  )
  const inner = (
    <>
      {color && <span className={styles.dot} style={{ background: color } as CSSProperties} />}
      {icon}
      {tag && <span className={styles.hash}>#</span>}
      <span className={styles.text}>{children}</span>
    </>
  )
  const body = to ? (
    <Link to={to} className={styles.main} onClick={onClick}>
      {inner}
    </Link>
  ) : onClick ? (
    <button type="button" className={styles.main} aria-pressed={selected} onClick={onClick}>
      {inner}
    </button>
  ) : (
    <span className={styles.main}>{inner}</span>
  )
  return (
    <span className={cls}>
      {body}
      {onRemove && (
        <button type="button" className={styles.remove} aria-label={removeLabel} onClick={onRemove}>
          <CloseIcon size={13} strokeWidth={2.25} aria-hidden="true" />
        </button>
      )}
    </span>
  )
}
