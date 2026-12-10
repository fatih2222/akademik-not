import { useState } from 'react'
import { Link } from 'react-router-dom'
import { NOTE_KINDS, NOTE_KIND_LABELS, useSources, type Note, type NoteKind } from '../data'
import { formatPages, snippet } from '../lib/format'
import styles from './NoteList.module.css'

interface Props {
  notes: Note[] | undefined
  emptyText?: string
  /** Hide the source title line (e.g. when already on that source's page). */
  hideSource?: boolean
}

export function NoteList({ notes, emptyText = 'Henüz not yok.', hideSource }: Props) {
  const sources = useSources()
  const [kind, setKind] = useState<NoteKind | 'all'>('all')
  const sourceTitle = new Map((sources ?? []).map((s) => [s.id, s.title]))

  if (notes === undefined) return <p className="muted">Yükleniyor…</p>
  const shown = kind === 'all' ? notes : notes.filter((n) => n.kind === kind)

  return (
    <div>
      <div className={`row ${styles.filters}`} role="group" aria-label="Not türü filtresi">
        <button
          type="button"
          className={`chip ${kind === 'all' ? 'chip-active' : ''}`}
          onClick={() => setKind('all')}
        >
          Tümü
        </button>
        {NOTE_KINDS.map((k) => (
          <button
            key={k}
            type="button"
            className={`chip ${kind === k ? 'chip-active' : ''}`}
            onClick={() => setKind(k)}
          >
            {NOTE_KIND_LABELS[k]}
          </button>
        ))}
      </div>
      {shown.length === 0 ? (
        <div className="empty">{notes.length === 0 ? emptyText : 'Bu türde not yok.'}</div>
      ) : (
        <ul className={styles.list}>
          {shown.map((n) => {
            const pages = formatPages(n.pageStart, n.pageEnd)
            const src = n.sourceId ? sourceTitle.get(n.sourceId) : undefined
            return (
              <li key={n.id}>
                <Link to={`/notes/${n.id}`} className={`card ${styles.item}`}>
                  <div className={styles.top}>
                    <span className={`chip ${styles.kind}`}>{NOTE_KIND_LABELS[n.kind]}</span>
                    <span className={styles.title}>{n.title || 'Başlıksız not'}</span>
                  </div>
                  {n.plainText && <p className={styles.snippet}>{snippet(n.plainText)}</p>}
                  <div className={`${styles.meta} muted`}>
                    {!hideSource && src && <span>{src}</span>}
                    {pages && <span>{pages}</span>}
                    {n.tags.map((t) => (
                      <span key={t} className="chip chip-tag">
                        {t}
                      </span>
                    ))}
                  </div>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
