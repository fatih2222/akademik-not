import type { CSSProperties } from 'react'
import { cx } from './cx'
import styles from './Skeleton.module.css'

interface SkeletonProps {
  width?: number | string
  height?: number | string
  variant?: 'text' | 'rect' | 'circle'
  className?: string
}

/** Loading placeholder block (decorative, aria-hidden). */
export function Skeleton({ width, height, variant = 'rect', className }: SkeletonProps) {
  const style: CSSProperties = { width, height }
  return <span aria-hidden="true" className={cx(styles.sk, styles[variant], className)} style={style} />
}

/** Several text lines, last one shorter. */
export function SkeletonText({ lines = 3 }: { lines?: number }) {
  return (
    <div className={styles.lines} role="status" aria-label="Yükleniyor">
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} variant="text" width={i === lines - 1 ? '60%' : '100%'} />
      ))}
    </div>
  )
}
