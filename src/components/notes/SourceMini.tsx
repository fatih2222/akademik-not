import { useCoverUrl, sourceCoverColor, type Source } from '../../data'
import { BookCover, cx } from '../ui'
import styles from './SourceMini.module.css'

type SourceRef = Pick<Source, 'id' | 'title' | 'authors' | 'hasCover' | 'coverColor'>

/** Tiny cover + title, used in note cards and pickers. */
export function SourceMini({ source, size = 22, className }: { source: SourceRef; size?: number; className?: string }) {
  const url = useCoverUrl(source.hasCover ? source.id : undefined)
  return (
    <span className={cx(styles.mini, className)}>
      <BookCover
        title={source.title}
        authors={source.authors}
        color={sourceCoverColor(source)}
        imageUrl={url ?? undefined}
        size={size}
        className={styles.cover}
      />
      <span className={styles.title}>{source.title}</span>
    </span>
  )
}

/** Book cover of a source, loading its image lazily. */
export function SourceCover({
  source,
  size = 'md',
  kind,
}: {
  source: SourceRef & { type?: Source['type'] }
  size?: 'sm' | 'md' | 'lg' | number
  kind?: string
}) {
  const url = useCoverUrl(source.hasCover ? source.id : undefined)
  return (
    <BookCover
      title={source.title}
      authors={source.authors}
      color={sourceCoverColor(source)}
      imageUrl={url ?? undefined}
      size={size}
      kind={kind}
    />
  )
}
