import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useBacklinks, useSources } from '../../data'
import { backlinkSnippet, findLinkLabel } from './noteLinkSuggest'
import styles from './Backlinks.module.css'

/** "Bu nota bağlanan notlar (n)": notes that link to `noteId`. Renders nothing when there are none. */
export function Backlinks({ noteId }: { noteId: string }) {
  const notes = useBacklinks(noteId)
  const sources = useSources()
  const sourceTitle = useMemo(() => new Map((sources ?? []).map((s) => [s.id, s.title])), [sources])
  if (!notes || notes.length === 0) return null
  return (
    <section className={styles.section} aria-label="Geri bağlantılar">
      <h2 className={styles.heading}>Bu nota bağlanan notlar ({notes.length})</h2>
      <ul className={styles.list}>
        {notes.map((n) => {
          const src = n.sourceId ? sourceTitle.get(n.sourceId) : undefined
          const snippet = backlinkSnippet(n.plainText, findLinkLabel(n.content, noteId))
          return (
            <li key={n.id}>
              <Link to={`/notes/${n.id}`} className={styles.item}>
                <span className={styles.title}>{n.title.trim() || 'Başlıksız not'}</span>
                {src && <span className={styles.source}>{src}</span>}
                {snippet && <span className={styles.snippet}>{snippet}</span>}
              </Link>
            </li>
          )
        })}
      </ul>
    </section>
  )
}


