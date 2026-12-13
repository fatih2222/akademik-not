import { useLiveQuery } from 'dexie-react-hooks'
import { Link } from 'react-router-dom'
import { db, pageLabel, useSubpages } from '../../data'
import { childrenWithoutRow, extractSubpageRowIds } from '../../features/editor/subpage'
import { ChevronRightIcon, FileTextIcon, PlusIcon } from '../ui'
import { useCreatePage } from './PageTree'
import styles from './Subpages.module.css'

/**
 * Under a note: the child pages that have no row in its body ("Alt sayfalar") and a button to add one.
 * Children that already appear as a row in the body are not repeated here.
 */
export function Subpages({ noteId }: { noteId: string }) {
  const subs = useSubpages(noteId)
  // The saved body of this note (the editor autosaves, so this follows the rows within a moment).
  const rowIds = useLiveQuery(async () => extractSubpageRowIds((await db.notes.get(noteId))?.content), [noteId])
  const createPage = useCreatePage()
  if (subs === undefined || rowIds === undefined) return null
  const loose = childrenWithoutRow(subs, rowIds)
  return (
    <section className={styles.root} aria-label="Alt sayfalar">
      {loose.length > 0 && (
        <>
          <h2 className={styles.heading}>Alt sayfalar · {loose.length}</h2>
          <ul className={styles.list}>
            {loose.map((n) => (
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
