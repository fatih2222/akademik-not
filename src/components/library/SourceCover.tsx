import { sourceCoverColor, useCoverUrl, type Source } from '../../data'
import { BookCover, type BookCoverSize } from '../ui'

interface Props {
  source: Pick<Source, 'id' | 'title' | 'authors' | 'coverColor' | 'hasCover' | 'type'>
  size?: BookCoverSize | number
  className?: string
}

/** BookCover wired to the stored cover image (when the source has one) or its generated color. */
export function SourceCover({ source, size = 'md', className }: Props) {
  const url = useCoverUrl(source.hasCover ? source.id : undefined)
  return (
    <BookCover
      title={source.title}
      authors={source.authors}
      color={sourceCoverColor(source)}
      imageUrl={url ?? undefined}
      kind={source.type === 'pdf' ? 'PDF' : source.type === 'article' ? 'Makale' : undefined}
      size={size}
      className={className}
    />
  )
}
