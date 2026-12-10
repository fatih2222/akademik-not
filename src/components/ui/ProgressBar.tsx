import { cx } from './cx'
import styles from './ProgressBar.module.css'

interface ProgressBarProps {
  value: number
  max?: number
  label: string
  showValue?: boolean
  tone?: 'primary' | 'accent' | 'success'
  size?: 'sm' | 'md'
}

export function ProgressBar({ value, max = 100, label, showValue, tone = 'primary', size = 'md' }: ProgressBarProps) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100))
  return (
    <div className={styles.wrap}>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={value}
        className={cx(styles.track, styles[size])}
      >
        <div className={cx(styles.bar, styles[tone])} style={{ width: `${pct}%` }} />
      </div>
      {showValue && <span className={styles.value}>{Math.round(pct)}%</span>}
    </div>
  )
}
