import type { HTMLAttributes, ReactNode } from 'react'
import { cx } from './cx'
import styles from './Toolbar.module.css'

interface ToolbarProps extends HTMLAttributes<HTMLDivElement> {
  'aria-label': string
  /** Draw as a bordered bar (default) or inline without chrome. */
  bare?: boolean
  children: ReactNode
}

/** Horizontal group of controls: <Toolbar aria-label="..."><ToolbarGroup/>...<ToolbarSpacer/>...</Toolbar>. */
export function Toolbar({ bare, className, children, ...rest }: ToolbarProps) {
  return (
    <div role="toolbar" className={cx(styles.toolbar, !bare && styles.bar, className)} {...rest}>
      {children}
    </div>
  )
}

export function ToolbarGroup({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div role="group" className={cx(styles.group, className)}>
      {children}
    </div>
  )
}

export function ToolbarSeparator() {
  return <span role="separator" aria-orientation="vertical" className={styles.sep} />
}

/** Pushes following items to the right. */
export function ToolbarSpacer() {
  return <span className={styles.spacer} />
}
