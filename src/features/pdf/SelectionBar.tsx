import { useState } from 'react'
import { ChevronDownIcon, Icon } from '../../components/ui'
import { HIGHLIGHT_COLORS } from './colors'
import { CommentHighlightIcon } from './pdfIcons'
import styles from './Reader.module.css'

interface SelectionBarProps {
  x: number
  y: number
  color: string
  onHighlight: (color: string) => void
  onComment: () => void
  onCopy: () => void
  /** "Alıntı": shown when the reader can quote into the note panel. */
  onQuote?: () => void
}

/** Floating bar above / below a text selection: quote, highlight (with colours), comment, copy. */
export function SelectionBar({ x, y, color, onHighlight, onComment, onCopy, onQuote }: SelectionBarProps) {
  const [colorMenu, setColorMenu] = useState(false)
  return (
    <div
      className={styles.selBar}
      style={{ left: x, top: y }}
      role="toolbar"
      aria-label="Seçim"
      // Keep the selection: pressing a button must not collapse it.
      onMouseDown={(e) => e.preventDefault()}
      onPointerDown={(e) => e.preventDefault()}
    >
      {onQuote && (
        <button type="button" className={styles.selPrimary} onClick={onQuote}>
          Alıntı
        </button>
      )}
      <button type="button" className={onQuote ? styles.selBtn : styles.selPrimary} onClick={() => onHighlight(color)}>
        <span className={styles.selSwatch} style={{ background: color }} aria-hidden="true" />
        Vurgula
      </button>
      <button
        type="button"
        className={styles.selIcon}
        aria-label="Vurgu rengini seç"
        aria-expanded={colorMenu}
        onClick={() => setColorMenu((o) => !o)}
      >
        <Icon icon={ChevronDownIcon} size={16} />
      </button>
      <button type="button" className={styles.selIcon} aria-label="Yorumlu vurgu" title="Yorumlu vurgu" onClick={onComment}>
        <Icon icon={CommentHighlightIcon} size={18} />
      </button>
      <span className={styles.selDivider} aria-hidden="true" />
      <button type="button" className={styles.selBtn} onClick={onCopy}>
        Kopyala
      </button>
      {colorMenu && (
        <div className={styles.colorMenu} role="menu">
          {HIGHLIGHT_COLORS.map((c) => (
            <button
              key={c.color}
              type="button"
              role="menuitem"
              className={styles.colorItem}
              onClick={() => {
                setColorMenu(false)
                onHighlight(c.color)
              }}
            >
              <span className={styles.colorDot} style={{ background: c.color }} aria-hidden="true" />
              {c.meaning}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
