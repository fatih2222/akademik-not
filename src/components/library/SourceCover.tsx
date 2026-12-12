import { sourceCoverColor, useCoverUrl, type Source } from '../../data'
import { BookCover, type BookCoverSize } from '../ui'

interface Props {
  source: Pick<Source, 'id' | 'title' | 'authors' | 'coverColor' | 'hasCover' | 'type'> & { language?: string }
  size?: BookCoverSize | number
  className?: string
  /** Hide from assistive tech when the title is shown next to the cover. */
  decorative?: boolean
}

/** BookCover wired to the stored cover image (when the source has one) or its generated color. */
export function SourceCover({ source, size = 'md', className, decorative }: Props) {
  const url = useCoverUrl(source.hasCover ? source.id : undefined)
  const cover = (
    <BookCover
      title={source.title}
      authors={source.authors}
      color={sourceCoverColor(source)}
      imageUrl={url ?? undefined}
      kind={source.type === 'pdf' ? 'PDF' : source.type === 'article' ? 'Makale' : undefined}
      lang={source.language}
      size={size}
      className={className}
    />
  )
  return decorative ? (
    <span aria-hidden="true" style={{ display: 'contents' }}>
      {cover}
    </span>
  ) : (
    cover
  )
}
