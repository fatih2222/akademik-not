import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { setConceptDescription, useBacklinks, useConcept, useSources } from '../../data'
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

const CONCEPT_SAVE_DELAY = 600

/** Editable short definition of a tag ("Kavram tanımı"), autosaved. Keyed by tag by the caller. */
export function ConceptDescription({ tag }: { tag: string }) {
  const concept = useConcept(tag)
  const [draft, setDraft] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  const pending = useRef<string | null>(null)

  const flush = () => {
    window.clearTimeout(timer.current)
    const text = pending.current
    if (text === null) return
    pending.current = null
    void setConceptDescription(tag, text).then(() => setSaved(true))
  }
  const flushRef = useRef(flush)
  useEffect(() => {
    flushRef.current = flush
  })
  // Never lose the last keystrokes when leaving the page or switching tag.
  useEffect(() => () => flushRef.current(), [])

  if (concept === undefined) return null
  const value = draft ?? concept?.description ?? ''
  return (
    <div className={styles.concept}>
      <label className={styles.conceptLabel} htmlFor={`concept-${tag}`}>
        Kavram tanımı
      </label>
      <textarea
        id={`concept-${tag}`}
        className={styles.conceptInput}
        value={value}
        placeholder="Bu kavramı kısaca tanımlayın…"
        onChange={(e) => {
          setDraft(e.target.value)
          setSaved(false)
          pending.current = e.target.value
          window.clearTimeout(timer.current)
          timer.current = window.setTimeout(flush, CONCEPT_SAVE_DELAY)
        }}
        onBlur={flush}
      />
      <span className={styles.conceptStatus} aria-live="polite">
        {saved ? 'Kaydedildi' : ''}
      </span>
    </div>
  )
}
