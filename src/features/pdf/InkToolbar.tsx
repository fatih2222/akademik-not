import { useSyncExternalStore } from 'react'
import { CloseIcon, Icon, IconButton } from '../../components/ui'
import { INK_COLORS, INK_LABELS, INK_VARS, type InkColor, type InkMode } from './ink'
import type { InkStore } from './inkStore'
import { EraserIcon, HighlighterIcon, PenIcon, UndoIcon } from './pdfIcons'
import styles from './Reader.module.css'

interface InkToolbarProps {
  store: InkStore
  mode: InkMode
  color: InkColor
  onMode: (m: InkMode) => void
  onColor: (c: InkColor) => void
  onClose: () => void
}

const MODES: { mode: InkMode; label: string; icon: typeof PenIcon }[] = [
  { mode: 'pen', label: 'Kalem', icon: PenIcon },
  { mode: 'highlighter', label: 'Fosforlu', icon: HighlighterIcon },
  { mode: 'eraser', label: 'Silgi', icon: EraserIcon },
]

/** Floating pen toolbar of the reader (shown while Kalem mode is on). */
export function InkToolbar({ store, mode, color, onMode, onColor, onClose }: InkToolbarProps) {
  const depth = useSyncExternalStore(store.subscribeAny, store.undoDepth)
  return (
    <div className={styles.inkBar} role="toolbar" aria-label="Kalem araçları" data-ink-toolbar="">
      {MODES.map((m) => (
        <button
          key={m.mode}
          type="button"
          className={styles.inkTool}
          aria-pressed={mode === m.mode}
          aria-label={m.label}
          title={m.label}
          onClick={() => onMode(m.mode)}
        >
          <Icon icon={m.icon} />
        </button>
      ))}
      <span className={styles.inkSep} aria-hidden="true" />
      {INK_COLORS.map((c) => (
        <button
          key={c}
          type="button"
          className={styles.inkColor}
          aria-pressed={mode !== 'eraser' && color === c}
          aria-label={INK_LABELS[c]}
          title={INK_LABELS[c]}
          disabled={mode === 'eraser'}
          onClick={() => onColor(c)}
        >
          <span className={styles.inkSwatch} style={{ background: `var(${INK_VARS[c]})` }} />
        </button>
      ))}
      <span className={styles.inkSep} aria-hidden="true" />
      <IconButton label="Geri al" icon={<Icon icon={UndoIcon} />} disabled={depth === 0} onClick={() => store.undo()} />
      <IconButton label="Kalemi kapat" icon={<Icon icon={CloseIcon} />} onClick={onClose} />
    </div>
  )
}
