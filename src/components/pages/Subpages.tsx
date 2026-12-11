import { Link } from 'react-router-dom'
import { pageLabel, useSubpages } from '../../data'
import { ChevronRightIcon, FileTextIcon, PlusIcon } from '../ui'
import { useCreatePage } from './PageTree'
import styles from './Subpages.module.css'

/** "Alt sayfalar" under a note: its child pages and a button to add one. */
export function Subpages({ noteId }: { noteId: string }) {
  const subs = useSubpages(noteId)
  const createPage = useCreatePage()
  if (subs === undefined) return null
  return (
    <section className={styles.root} aria-label="Alt sayfalar">
      {subs.length > 0 && (
        <>
          <h2 className={styles.heading}>Alt sayfalar · {subs.length}</h2>
          <ul className={styles.list}>
            {subs.map((n) => (
              <li key={n.id}>
                <Link to={`/notes/${n.id}`} className={styles.item}>
                  <FileTextIcon size={16} className={styles.icon} aria-hidden="true" />
                  <span className={styles.label}>{pageLabel(n)}</span>
                  <ChevronRightIcon size={16} className={styles.chev} aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
      <button type="button" className={styles.add} onClick={() => void createPage(noteId)}>
        <PlusIcon size={16} aria-hidden="true" /> Alt sayfa ekle
      </button>
    </section>
  )
}
