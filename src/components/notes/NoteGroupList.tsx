import { useMemo, useState } from 'react'
import type { Source } from '../../data'
import { Button, ChevronDownIcon } from '../ui'
import { PAGE_SIZE, groupNotes, takeNotes, type NoteGroupBy, type NoteLike } from './noteListing'
import { NoteCard } from './NoteCard'
import styles from './NoteGroupList.module.css'

export type SourceRef = Pick<Source, 'id' | 'title' | 'authors' | 'hasCover' | 'coverColor'>

interface Props {
  /** Already filtered and sorted. */
  notes: NoteLike[]
  sources: ReadonlyMap<string, SourceRef>
  groupBy?: NoteGroupBy
  dayField?: 'updatedAt' | 'createdAt'
  hideSource?: boolean
  /** Note id -> label, to show a sub-note's parent. */
  parents?: ReadonlyMap<string, string>
  selectMode?: boolean
  selectedIds?: ReadonlySet<string>
  onToggle?: (id: string) => void
  pageSize?: number
}

/**
 * Renders notes (optionally grouped) with incremental paging: the first `pageSize` cards are
 * mounted, "Daha fazla göster" adds more. Remount (via `key`) to reset paging when the list changes.
 */
export function NoteGroupList({
  notes,
  sources,
  groupBy = 'none',
  dayField,
  hideSource,
  parents,
  selectMode,
  selectedIds,
  onToggle,
  pageSize = PAGE_SIZE,
}: Props) {
  const [limit, setLimit] = useState(pageSize)
  const sourceTitles = useMemo(() => new Map([...sources].map(([id, s]) => [id, s.title])), [sources])
  const groups = useMemo(
    () => groupNotes(notes, groupBy, { sourceTitles, dayField }),
    [notes, groupBy, sourceTitles, dayField],
  )
  const visible = useMemo(() => takeNotes(groups, limit), [groups, limit])
  const remaining = notes.length - Math.min(limit, notes.length)

  return (
    <div className={styles.root}>
      {visible.map((g) => (
        <section key={g.key} className={styles.group} aria-label={g.label || undefined}>
          {g.label && (
            <h2 className={styles.heading}>
              {g.label}
              <span className={styles.count}>{groups.find((x) => x.key === g.key)?.notes.length ?? g.notes.length}</span>
            </h2>
          )}
          <ul className={styles.list}>
            {g.notes.map((n) => (
              <li key={n.id}>
                <NoteCard
                  note={n}
                  source={n.sourceId ? sources.get(n.sourceId) : undefined}
                  hideSource={hideSource || groupBy === 'source'}
                  parentLabel={n.parentId ? parents?.get(n.parentId) : undefined}
                  selectMode={selectMode}
                  selected={selectedIds?.has(n.id)}
                  onToggle={onToggle}
                />
              </li>
            ))}
          </ul>
        </section>
      ))}
      {remaining > 0 && (
        <div className={styles.more}>
          <Button
            variant="secondary"
            icon={<ChevronDownIcon size={18} />}
            onClick={() => setLimit((l) => l + pageSize)}
          >
            Daha fazla göster ({remaining} not daha)
          </Button>
        </div>
      )}
    </div>
  )
}
