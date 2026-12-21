import { Link } from 'react-router-dom'
import { sourceStatus, toggleFavorite, type Source } from '../../data'
import { Badge, Grid, IconButton, ProgressBar, StarIcon } from '../ui'
import { SourceCover } from './SourceCover'
import { STATUS_TONES, authorsLine, pageProgressText, statusLabel } from './format'
import { progressPercent } from './libraryFilters'
import styles from './Shelf.module.css'

function ShelfItem({ source }: { source: Source }) {
  const status = sourceStatus(source)
  const pct = progressPercent(source)
  const href = `/sources/${source.id}`
  return (
    <li className={styles.cell}>
      <div className={styles.slot}>
        <Link to={href} className={styles.coverLink} tabIndex={-1} aria-hidden="true">
          <SourceCover source={source} size={128} decorative />
        </Link>
      </div>
      <div className={styles.info}>
        <Link to={href} className={styles.title}>
          {source.title}
        </Link>
        {source.authors.length > 0 && <span className={styles.author}>{authorsLine(source)}</span>}
        <div className={styles.metaRow}>
          <Badge size="sm" tone={STATUS_TONES[status]}>
            {statusLabel(source)}
          </Badge>
          <IconButton
            label={source.favorite ? 'Favorilerden çıkar' : 'Favorilere ekle'}
            size="sm"
            pressed={!!source.favorite}
            icon={<StarIcon size={18} fill={source.favorite ? 'currentColor' : 'none'} />}
            onClick={() => void toggleFavorite(source.id)}
          />
        </div>
        <div className={styles.progress}>
          {status === 'reading' && pct != null ? (
            <ProgressBar value={pct} label={`${source.title} okuma ilerlemesi`} size="sm" />
          ) : (
            <span className={styles.progressBarSpacer} aria-hidden="true" />
          )}
          <span className={styles.pageText}>
            {status === 'reading'
              ? pageProgressText(source)
              : source.totalPages != null && source.totalPages > 0
                ? `${source.totalPages} sayfa`
                : '\u00a0'}
          </span>
        </div>
      </div>
    </li>
  )
}

/** Bookshelf: covers standing on a wooden/linen plank, details underneath. */
export function BookshelfView({ sources }: { sources: Source[] }) {
  return (
    <Grid as="ul" minItemWidth={168} gap="sm" className={styles.shelf}>
      {sources.map((s) => (
        <ShelfItem key={s.id} source={s} />
      ))}
    </Grid>
  )
}
