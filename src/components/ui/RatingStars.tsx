import { useState } from 'react'
import { cx } from './cx'
import { StarIcon } from './icons'
import styles from './RatingStars.module.css'

interface RatingStarsProps {
  /** 0..max (0 = unrated). */
  value: number
  /** Omit (or readOnly) for display only. Clicking the current value clears the rating. */
  onChange?: (value: number) => void
  max?: number
  size?: number
  readOnly?: boolean
  label?: string
}

export function RatingStars({ value, onChange, max = 5, size = 20, readOnly, label = 'Puan' }: RatingStarsProps) {
  const [hover, setHover] = useState(0)
  const interactive = Boolean(onChange) && !readOnly
  const shown = hover || value

  if (!interactive) {
    return (
      <span role="img" aria-label={`${label}: ${value} / ${max}`} className={styles.wrap}>
        {Array.from({ length: max }, (_, i) => (
          <StarIcon key={i} size={size} className={cx(styles.star, i < value && styles.filled)} aria-hidden="true" />
        ))}
      </span>
    )
  }
  return (
    <span role="radiogroup" aria-label={label} className={styles.wrap} onPointerLeave={() => setHover(0)}>
      {Array.from({ length: max }, (_, i) => {
        const n = i + 1
        return (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={value === n}
            aria-label={`${n} / ${max}`}
            className={styles.btn}
            onPointerEnter={(e) => e.pointerType === 'mouse' && setHover(n)}
            onClick={() => onChange?.(value === n ? 0 : n)}
          >
            <StarIcon size={size} className={cx(styles.star, n <= shown && styles.filled)} aria-hidden="true" />
          </button>
        )
      })}
    </span>
  )
}
