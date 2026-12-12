import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { pageLabel } from '../../data'
import type { NoteLike } from '../notes/noteListing'
import { ChevronDownIcon, SearchIcon } from '../ui'
import { buildPickerList, matchesQuery } from './pickerTree'
import styles from './NotePicker.module.css'

interface Props {
  notes: readonly NoteLike[]
  currentId: string | null
  onSelect: (id: string) => void
}

const SEARCH_FROM = 8

/** Tree-shaped note chooser of the reader panel: sub-notes indented, highlights in their own group. */
export function NotePicker({ notes, currentId, onSelect }: Props) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const rootRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const listId = useId()

  const list = useMemo(() => buildPickerList(notes, (n) => pageLabel(n)), [notes])
  const current = notes.find((n) => n.id === currentId)
  const searchable = notes.length > SEARCH_FROM
  const q = query.trim()
  const tree = q ? list.tree.filter((r) => matchesQuery(pageLabel(r.note), q)) : list.tree
  const highlights = q ? list.highlights.filter((h) => matchesQuery(pageLabel(h), q)) : list.highlights

  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
  }, [open])

  const options = () => Array.from(listRef.current?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])
  useEffect(() => {
    if (!open) return
    const el = listRef.current?.querySelector<HTMLElement>('[aria-selected="true"]')
    el?.scrollIntoView({ block: 'nearest' })
  }, [open])

  const close = () => {
    setOpen(false)
    setQuery('')
  }
  const pick = (id: string) => {
    close()
    onSelect(id)
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      e.stopPropagation()
      close()
      rootRef.current?.querySelector<HTMLElement>('button')?.focus()
      return
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const els = options()
      if (!els.length) return
      e.preventDefault()
      const i = els.indexOf(document.activeElement as HTMLElement)
      const next = e.key === 'ArrowDown' ? (i + 1) % els.length : (i - 1 + els.length) % els.length
      els[next]?.focus()
    } else if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') {
      const first = tree[0]?.note ?? highlights[0]
      if (first) pick(first.id)
    }
  }

  const row = (n: NoteLike, depth: number, hint?: string) => (
    <button
      key={n.id}
      type="button"
      role="option"
      aria-selected={n.id === currentId}
      className={styles.option}
      style={{ paddingLeft: `calc(var(--space-2) + ${Math.min(depth, 5) * 12}px)` }}
      onClick={() => pick(n.id)}
    >
      <span className={styles.optionTitle}>{pageLabel(n)}</span>
      {hint && <span className={styles.optionHint}>{hint}</span>}
    </button>
  )

  return (
    <div className={styles.root} ref={rootRef} onKeyDown={onKeyDown}>
      <button
        type="button"
        className={styles.trigger}
        aria-label="Not seç"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        onClick={() => setOpen((o) => !o)}
      >
        <span className={styles.triggerText}>{current ? pageLabel(current) : 'Not seçin…'}</span>
        <ChevronDownIcon size={16} />
      </button>
      {open && (
        <div className={styles.popover}>
          {searchable && (
            <label className={styles.search}>
              <SearchIcon size={14} />
              <input
                autoFocus
                type="search"
                aria-label="Notlarda ara"
                placeholder="Not ara…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
          )}
          <div className={styles.list} id={listId} role="listbox" aria-label="Notlar" ref={listRef}>
            {tree.map((r) => row(r.note, r.depth, r.note.pageStart ? `s. ${r.note.pageStart}` : undefined))}
            {highlights.length > 0 && (
              <div role="group" aria-label="Vurgular">
                <div className={styles.group}>Vurgular</div>
                {highlights.map((h) => row(h, 0, h.pageStart ? `s. ${h.pageStart}` : undefined))}
              </div>
            )}
            {tree.length === 0 && highlights.length === 0 && <div className={styles.none}>{q ? 'Eşleşen not yok.' : 'Bu kaynakta henüz not yok.'}</div>}
          </div>
        </div>
      )}
    </div>
  )
}
