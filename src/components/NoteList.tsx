import { useState } from 'react'
import { NOTE_KINDS, NOTE_KIND_LABELS, useSources, type Note, type NoteKind } from '../data'
import { formatPages, snippet } from '../lib/format'
import { Badge, Card, Chip, EmptyState, NotesIcon, Skeleton, type BadgeTone } from './ui'
import styles from './NoteList.module.css'

interface Props {
  notes: Note[] | undefined
  emptyText?: string
  /** Hide the source title line (e.g. when already on that source's page). */
  hideSource?: boolean
}

const KIND_TONES: Record<NoteKind, BadgeTone> = {
  quote: 'accent',
  thought: 'info',
  summary: 'success',
  free: 'neutral',
}

export function NoteList({ notes, emptyText = 'Henüz not yok.', hideSource }: Props) {
  const sources = useSources()
  const [kind, setKind] = useState<NoteKind | 'all'>('all')
  const sourceTitle = new Map((sources ?? []).map((s) => [s.id, s.title]))

  if (notes === undefined) {
    return (
      <div className={styles.list} role="status" aria-label="Yükleniyor">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} height={92} />
        ))}
      </div>
    )
  }
  const shown = kind === 'all' ? notes : notes.filter((n) => n.kind === kind)

  return (
    <div>
      <div className={styles.filters} role="group" aria-label="Not türü filtresi">
        <Chip selected={kind === 'all'} onClick={() => setKind('all')}>
          Tümü
        </Chip>
        {NOTE_KINDS.map((k) => (
          <Chip key={k} selected={kind === k} onClick={() => setKind(k)}>
            {NOTE_KIND_LABELS[k]}
          </Chip>
        ))}
      </div>
      {shown.length === 0 ? (
        <EmptyState
          icon={NotesIcon}
          title={notes.length === 0 ? emptyText : 'Bu türde not yok.'}
          compact
        />
      ) : (
        <ul className={styles.list}>
          {shown.map((n) => {
            const pages = formatPages(n.pageStart, n.pageEnd)
            const src = n.sourceId ? sourceTitle.get(n.sourceId) : undefined
            return (
              <li key={n.id}>
                <Card to={`/notes/${n.id}`} className={styles.item}>
                  <div className={styles.top}>
                    <Badge tone={KIND_TONES[n.kind]} className={styles.kind}>
                      {NOTE_KIND_LABELS[n.kind]}
                    </Badge>
                    <span className={styles.title}>{n.title || 'Başlıksız not'}</span>
                  </div>
                  {n.plainText && <p className={styles.snippet}>{snippet(n.plainText)}</p>}
                  <div className={styles.meta}>
                    {!hideSource && src && <span className={styles.src}>{src}</span>}
                    {pages && <span>{pages}</span>}
                    {n.tags.map((t) => (
                      <Chip key={t} tag size="sm">
                        {t}
                      </Chip>
                    ))}
                  </div>
                </Card>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
