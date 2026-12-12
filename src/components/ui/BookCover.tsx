import { useState, type CSSProperties } from 'react'
import { cx } from './cx'
import { coverColorFor, isLightColor } from './bookColors'
import styles from './BookCover.module.css'

/**
 * Turkish casing (i → İ) when the book is Turkish, or when its language is unknown and the name itself
 * or the book title has Turkish letters ("Niyazi Berkes" + "Türkiye'de Çağdaşlaşma").
 * Otherwise plain casing, so "Heidegger" never becomes "HEİDEGGER".
 */
function upperName(text: string, lang?: string, context = ''): string {
  const l = lang?.toLowerCase()
  const turkish = l ? l.startsWith('tr') : /[çğıöşüÇĞİÖŞÜ]/.test(text + context)
  return text.toLocaleUpperCase(turkish ? 'tr' : 'en')
}

/** Font size (container-width units) that keeps the longest word on one line: no mid-word breaks. */
function fitSize(text: string, base: number, perChar: number): number {
  const longest = Math.max(1, ...text.split(/\s+/).map((w) => w.length))
  return Math.max(base * 0.45, Math.min(base, perChar / longest))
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
  /** Language of the book ('tr', 'en'…), for upper-casing the author. Unknown counts as Turkish. */
  lang?: string
  className?: string
}

/** Book cover: real image if given, otherwise a generated cloth-bound cover with serif title. */
export function BookCover({ title, authors = [], color, imageUrl, size = 'md', kind, lang, className }: BookCoverProps) {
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
          <span className={styles.title} style={{ fontSize: `${fitSize(title || 'Başlıksız', 11.5, 120)}cqw` }}>
            {title || 'Başlıksız'}
          </span>
          <span className={styles.rule} />
          {author && width >= 80 && (
            <span className={styles.author} lang={lang ?? 'tr'} style={{ fontSize: `${fitSize(author, 6.4, 90)}cqw` }}>
              {upperName(author, lang, title)}
            </span>
          )}
        </div>
      )}
      <span className={styles.spine} aria-hidden="true" />
    </div>
  )
}
