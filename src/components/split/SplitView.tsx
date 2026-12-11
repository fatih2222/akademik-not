import type { ReactNode } from 'react'
import styles from './split.module.css'

interface SplitViewProps {
  main: ReactNode
  panel: ReactNode
  open: boolean
  /** Bottom sheet (half-height panel) instead of a right-hand panel. */
  portrait: boolean
}

/**
 * Main content plus a fixed-size side panel (right in landscape, bottom sheet in portrait).
 * The size is fixed on purpose: the reader never has to fiddle with a divider.
 */
export function SplitView({ main, panel, open, portrait }: SplitViewProps) {
  return (
    <div className={styles.root} data-portrait={portrait} data-open={open}>
      <div className={styles.main}>{main}</div>
      {open && (
        <aside className={styles.panel} aria-label="Not paneli">
          {panel}
        </aside>
      )}
    </div>
  )
}
