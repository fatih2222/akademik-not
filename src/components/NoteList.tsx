import { useMemo, useState } from 'react'
import { NOTE_KINDS, NOTE_KIND_LABELS, useSources, type NoteKind } from '../data'
import { NoteGroupList, type SourceRef } from './notes/NoteGroupList'
import { filterNotes, kindCounts, type NoteLike } from './notes/noteListing'
import { Chip, EmptyState, NotesIcon, Skeleton } from './ui'
import styles from './NoteList.module.css'

interface Props {
  /** Shown in the given order. */
  notes: NoteLike[] | undefined
  emptyText?: string
  /** Hide the source title line (e.g. when already on that source's page). */
  hideSource?: boolean
}

/**
 * Simple note list with kind chips (with counts) and incremental paging, for pages that show a
 * ready-made set of notes (shelf, tag, source). The "Tüm Notlar" page has its own richer toolbar.
 */
export function NoteList({ notes, emptyText = 'Henüz not yok.', hideSource }: Props) {
  const sources = useSources()
  const [kind, setKind] = useState<NoteKind | 'all'>('all')
  const sourceMap = useMemo(
    () => new Map<string, SourceRef>((sources ?? []).map((s) => [s.id, s])),
    [sources],
  )
  const counts = useMemo(() => kindCounts(notes ?? []), [notes])
  const shown = useMemo(
    () => filterNotes(notes ?? [], { kind: kind === 'all' ? null : kind }),
    [notes, kind],
  )

  if (notes === undefined) {
    return (
      <div className={styles.list} role="status" aria-label="Yükleniyor">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} height={96} />
        ))}
      </div>
    )
  }
  if (notes.length === 0) return <EmptyState icon={NotesIcon} title={emptyText} compact />

  return (
    <div>
      <div className={styles.filters} role="group" aria-label="Not türü filtresi">
        <Chip selected={kind === 'all'} onClick={() => setKind('all')}>
          Tümü · {counts.all}
        </Chip>
        {NOTE_KINDS.filter((k) => counts[k] > 0 || kind === k).map((k) => (
          <Chip key={k} selected={kind === k} onClick={() => setKind(k)}>
            {NOTE_KIND_LABELS[k]} · {counts[k]}
          </Chip>
        ))}
      </div>
      {shown.length === 0 ? (
        <EmptyState icon={NotesIcon} title="Bu türde not yok." compact />
      ) : (
        <NoteGroupList key={kind} notes={shown} sources={sourceMap} hideSource={hideSource} />
      )}
    </div>
  )
}
