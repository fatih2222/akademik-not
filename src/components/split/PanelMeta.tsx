import { useEffect, useRef, useState } from 'react'
import { journalEdit, settleJournal } from '../notes/draftJournal'
import { PageRangeInput } from '../notes/PageRangeInput'
import { formatPageRange } from '../notes/pageRange'
import { DropdownMenu, cx, useToast, type MenuItem } from '../ui'
import { db, useCollections, type Note } from '../../data'
import styles from './split.module.css'

interface Range {
  start: number | undefined
  end: number | undefined
  error: string | null
}

async function patchNote(id: string, patch: Partial<Note>) {
  journalEdit(id, patch)
  const at = Date.now()
  await db.notes.update(id, { ...patch, updatedAt: at })
  settleJournal(id, at)
}

/**
 * The quiet properties line under the panel title, same model as the main note page:
 * page range edited in place (Enter / blur saves, Esc cancels) and the shelves.
 */
export function PanelMeta({ note, onSaved }: { note: Note; onSaved: () => void }) {
  const toast = useToast()
  const shelves = useCollections()
  const [editing, setEditing] = useState(false)
  const range = useRef<Range>({ start: note.pageStart, end: note.pageEnd, error: null })
  const wrap = useRef<HTMLSpanElement>(null)
  const pages = formatPageRange(note.pageStart, note.pageEnd)
  const shelfIds = note.collectionIds ?? []
  const shelfNames = (shelves ?? []).filter((c) => shelfIds.includes(c.id)).map((c) => c.name)

  useEffect(() => {
    if (!editing) return
    const input = wrap.current?.querySelector('input')
    input?.focus()
    input?.select()
  }, [editing])

  async function commit() {
    setEditing(false)
    const r = range.current
    if (r.error || (r.start === note.pageStart && r.end === note.pageEnd)) return
    try {
      await patchNote(note.id, { pageStart: r.start, pageEnd: r.end })
      onSaved()
    } catch {
      toast.error('Sayfa kaydedilemedi.')
    }
  }

  function startEdit() {
    range.current = { start: note.pageStart, end: note.pageEnd, error: null }
    setEditing(true)
  }

  async function toggleShelf(id: string) {
    const next = shelfIds.includes(id) ? shelfIds.filter((c) => c !== id) : [...shelfIds, id]
    try {
      await patchNote(note.id, { collectionIds: next })
      onSaved()
    } catch {
      toast.error('Raf kaydedilemedi.')
    }
  }

  const shelfItems: MenuItem[] =
    shelves && shelves.length > 0
      ? shelves.map((c) => ({
          label: c.name,
          hint: shelfIds.includes(c.id) ? 'Ekli' : undefined,
          onSelect: () => void toggleShelf(c.id),
        }))
      : [{ label: 'Henüz raf yok', disabled: true }]

  return (
    <>
      {editing ? (
        <span
          ref={wrap}
          className={styles.pagesEdit}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) void commit()
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              void commit()
            } else if (e.key === 'Escape') {
              e.preventDefault()
              e.stopPropagation()
              setEditing(false)
            }
          }}
        >
          <PageRangeInput
            hideLabel
            start={note.pageStart}
            end={note.pageEnd}
            onChange={(start, end, error) => {
              range.current = { start, end, error }
            }}
          />
        </span>
      ) : (
        <button type="button" className={cx(styles.prop, !pages && styles.propEmpty)} onClick={startEdit}>
          {pages ? `s. ${pages}` : 'Sayfa ekle'}
        </button>
      )}
      <DropdownMenu
        label="Raflar"
        items={shelfItems}
        align="start"
        trigger={({ open, toggle, id, ref }) => (
          <button
            ref={ref}
            type="button"
            className={cx(styles.prop, shelfNames.length === 0 && styles.propEmpty)}
            aria-haspopup="menu"
            aria-expanded={open}
            aria-controls={open ? id : undefined}
            onClick={toggle}
          >
            {shelfNames.length ? shelfNames.join(', ') : 'Raf ekle'}
          </button>
        )}
      />
    </>
  )
}
