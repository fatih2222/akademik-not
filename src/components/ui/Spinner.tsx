import { cx } from './cx'
import styles from './Spinner.module.css'

interface SpinnerProps {
  size?: number
  /** Accessible label; also announced politely. */
  label?: string
  className?: string
}

export function Spinner({ size = 18, label = 'Yükleniyor', className }: SpinnerProps) {
  return (
    <span className={cx(styles.wrap, className)} role="status">
      <svg
        className={styles.svg}
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="9" opacity="0.2" />
        <path d="M21 12a9 9 0 0 0-9-9" />
      </svg>
      <span className="sr-only">{label}</span>
    </span>
  )
}
