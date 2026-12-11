import { Link } from 'react-router-dom'
import { useContinueReading } from '../../data'
import { ProgressBar, Section } from '../ui'
import { SourceCover } from './SourceCover'
import { pageProgressText } from './format'
import { progressPercent } from './libraryFilters'
import styles from './Shelf.module.css'

/** Horizontal strip of books currently being read; renders nothing when there are none. */
export function ContinueReading() {
  const reading = useContinueReading(12)
  if (!reading || reading.length === 0) return null
  return (
    <Section title="Okumaya devam et">
      <div className={styles.continue}>
        {reading.map((s) => {
          const pct = progressPercent(s)
          return (
            <Link key={s.id} to={`/sources/${s.id}`} className={styles.continueItem}>
              <SourceCover source={s} size={112} decorative />
              <span className={styles.continueTitle}>{s.title}</span>
              {pct != null && <ProgressBar value={pct} label={`${s.title} okuma ilerlemesi`} size="sm" />}
              <span className={styles.pageText}>{pageProgressText(s)}</span>
            </Link>
          )
        })}
      </div>
    </Section>
  )
}
