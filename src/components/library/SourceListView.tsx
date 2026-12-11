import { Link } from 'react-router-dom'
import { sourceStatus, type Source } from '../../data'
import { Badge, StarIcon } from '../ui'
import { SourceCover } from './SourceCover'
import { STATUS_TONES, authorsLine, formatDate, statusLabel } from './format'
import styles from './Shelf.module.css'

/** Dense table-like list: cover thumb, title, authors, year, status, notes count, last updated. */
export function SourceListView({ sources, noteCounts }: { sources: Source[]; noteCounts: Record<string, number> | undefined }) {
  return (
    <div>
      <div className={styles.listHead} aria-hidden="true">
        <span />
        <span>Başlık ve yazar</span>
        <span className={styles.hideNarrow}>Yıl</span>
        <span>Durum</span>
        <span className={`${styles.hideNarrow} ${styles.num}`}>Not</span>
        <span className={styles.hideNarrow}>Güncelleme</span>
      </div>
      <ul className={styles.list}>
        {sources.map((s) => (
          <li key={s.id}>
            <Link to={`/sources/${s.id}`} className={styles.row}>
              <SourceCover source={s} size={36} decorative />
              <span className={styles.rowTitle}>
                <span className={styles.rowTitleText}>
                  <span>{s.title}</span>
                  {s.favorite && <StarIcon size={14} fill="currentColor" className={styles.star} aria-label="Favori" />}
                </span>
                <span className={styles.cellMuted}>{authorsLine(s) || '—'}</span>
              </span>
              <span className={`${styles.cellMuted} ${styles.hideNarrow}`}>{s.year ?? ''}</span>
              <span>
                <Badge size="sm" tone={STATUS_TONES[sourceStatus(s)]}>
                  {statusLabel(s)}
                </Badge>
              </span>
              <span className={`${styles.cellMuted} ${styles.hideNarrow} ${styles.num}`}>{noteCounts?.[s.id] ?? 0}</span>
              <span className={`${styles.cellMuted} ${styles.hideNarrow}`}>{formatDate(s.updatedAt)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
