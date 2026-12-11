import { createPortal } from 'react-dom'
import type { DragState } from './useTreeDrag'
import styles from './DragGhost.module.css'

/** Small floating label that follows the pointer while a tree row is dragged. */
export function DragGhost({ drag }: { drag: DragState | null }) {
  if (!drag) return null
  return createPortal(
    <div className={styles.ghost} style={{ transform: `translate(${drag.x + 14}px, ${drag.y + 14}px)` }} aria-hidden="true">
      {drag.label}
    </div>,
    document.body,
  )
}
