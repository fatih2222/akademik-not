import { useState, type CSSProperties } from 'react'
import { cx } from './cx'
import { coverColorFor, isLightColor } from './bookColors'
import styles from './BookCover.module.css'

const TURKISH_LETTERS = /[çğıöşüÇĞİÖŞÜ]/

/** Upper-case with Turkish rules only when the text has Turkish letters (avoids "HEİDEGGER"). */
function upperName(text: string): string {
  return text.toLocaleUpperCase(TURKISH_LETTERS.test(text) ? 'tr' : 'en')
}

export type BookCoverSize = 'sm' | 'md' | 'lg' | 'xl'
const WIDTHS: Record<BookCoverSize, number> = { sm: 56, md: 112, lg: 156, xl: 220 }

interface BookCoverProps {
  title: string
  authors?: string[]
  /** Cover color (CSS hex). Defaults to a deterministic color derived from the title. */
  color?: string
  /** Real cover image; the generated cover is the fallback if it fails to load. */
  imageUrl?: string
  /** Preset or exact width in px. Height follows a 2:3 ratio. */
  size?: BookCoverSize | number
  /** Small kind label at the top (e.g. "PDF", "Makale"). */
  kind?: string
  className?: string
}

/** Book cover: real image if given, otherwise a generated cloth-bound cover with serif title. */
export function BookCover({ title, authors = [], color, imageUrl, size = 'md', kind, className }: BookCoverProps) {
  const [broken, setBroken] = useState(false)
  const width = typeof size === 'number' ? size : WIDTHS[size]
  const bg = color ?? coverColorFor(title || 'untitled')
  const light = isLightColor(bg)
  const style = { '--cover-w': `${width}px`, '--cover-bg': bg } as CSSProperties
  const showImage = imageUrl && !broken
  const author = authors.join(', ')

  return (
    <div
      role="img"
      aria-label={author ? `${title} — ${author}` : title}
      className={cx(styles.cover, light && styles.light, width < 80 && styles.tiny, className)}
      style={style}
    >
      {showImage ? (
        <img src={imageUrl} alt="" className={styles.img} loading="lazy" decoding="async" onError={() => setBroken(true)} />
      ) : (
        <div className={styles.face} aria-hidden="true">
          {kind && width >= 80 && <span className={styles.kind}>{kind}</span>}
          <span className={styles.title}>{title || 'Başlıksız'}</span>
          <span className={styles.rule} />
          {author && width >= 80 && (
            <span className={styles.author} lang={TURKISH_LETTERS.test(author) ? 'tr' : 'en'}>
              {upperName(author)}
            </span>
          )}
        </div>
      )}
      <span className={styles.spine} aria-hidden="true" />
    </div>
  )
}
