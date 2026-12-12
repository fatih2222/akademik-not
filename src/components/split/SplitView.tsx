import type { ReactNode } from 'react'
import styles from './split.module.css'

interface SplitViewProps {
  main: ReactNode
  panel: ReactNode
  open: boolean
  /** Bottom sheet (half-height panel) instead of a right-hand panel. */
  portrait: boolean
  /** Landscape only: give the main area this width (px) and the panel everything else. */
  mainWidth?: number | null
}

/**
 * Main content plus a fixed-size side panel (right in landscape, bottom sheet in portrait).
 * The size is fixed on purpose: the reader never has to fiddle with a divider.
 */
export function SplitView({ main, panel, open, portrait, mainWidth }: SplitViewProps) {
  const fit = open && !portrait && mainWidth != null && mainWidth > 0
  return (
    <div className={styles.root} data-portrait={portrait} data-open={open} data-fit-main={fit || undefined}>
      <div className={styles.main} style={fit ? { flex: '0 1 auto', width: mainWidth } : undefined}>
        {main}
      </div>
      {open && (
        <aside className={styles.panel} aria-label="Not paneli">
          {panel}
        </aside>
      )}
    </div>
  )
}
