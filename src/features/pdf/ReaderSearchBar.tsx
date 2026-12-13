import type { ReactNode, Ref } from 'react'
import { ChevronDownIcon, ChevronUpIcon, CloseIcon, Icon, IconButton, SearchIcon } from '../../components/ui'
import type { PdfSearchState } from './usePdfSearch'
import styles from './Reader.module.css'

interface ReaderSearchBarProps {
  search: PdfSearchState
  inputRef: Ref<HTMLInputElement>
  onClose: () => void
  /** OCR / indexing notice, if any. */
  note: string | null
  /** Buttons next to the notice (e.g. text recognition). */
  noteActions?: ReactNode
}

/** In-document search strip under the top bar. */
export function ReaderSearchBar({ search, inputRef, onClose, note, noteActions }: ReaderSearchBarProps) {
  const q = search.query.trim()
  const count = q
    ? search.searching && search.total === 0
      ? 'Aranıyor…'
      : search.total > 0
        ? `${search.index + 1} / ${search.total}`
        : 'Sonuç yok'
    : ''
  return (
    <div className={styles.searchBar} role="search">
      <div className={styles.searchRow}>
        <label className={styles.searchField}>
          <Icon icon={SearchIcon} size={16} />
          <input
            ref={inputRef}
            className={styles.searchInput}
            type="search"
            enterKeyHint="search"
            aria-label="PDF içinde ara"
            placeholder="Bu PDF’te ara"
            value={search.query}
            onChange={(e) => search.setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                if (e.shiftKey) search.prev()
                else search.next()
              } else if (e.key === 'Escape') {
                e.preventDefault()
                e.stopPropagation()
                onClose()
              }
            }}
          />
        </label>
        <span className={styles.searchCount} aria-live="polite">
          {count}
        </span>
        <IconButton label="Önceki sonuç (Shift Enter)" icon={<Icon icon={ChevronUpIcon} />} disabled={search.total === 0} onClick={search.prev} />
        <IconButton label="Sonraki sonuç (Enter)" icon={<Icon icon={ChevronDownIcon} />} disabled={search.total === 0} onClick={search.next} />
        <IconButton label="Aramayı kapat (Esc)" icon={<Icon icon={CloseIcon} />} onClick={onClose} />
      </div>
      {note && (
        <div className={styles.searchNoteRow}>
          <p className={styles.searchNote} role="status">
            {note}
          </p>
          {noteActions}
        </div>
      )}
    </div>
  )
}
