import { memo, type KeyboardEvent } from 'react'
import { Link } from 'react-router-dom'
import { NOTE_KIND_LABELS, type NoteKind, type Source } from '../../data'
import { formatPages, snippet } from '../../lib/format'
import { BranchIcon, CheckIcon, Chip, Icon, cx } from '../ui'
import { displayTitle } from './autoTitle'
import { relativeDay } from './dates'
import { noteDisplayParts } from './noteDisplay'
import { PinIcon } from './icons'
import type { NoteLike } from './noteListing'
import { SourceMini } from './SourceMini'
import styles from './NoteCard.module.css'

const MAX_TAGS = 3

interface Props {
  note: NoteLike
  source?: Pick<Source, 'id' | 'title' | 'authors' | 'hasCover' | 'coverColor'>
  hideSource?: boolean
  /** Title of the parent note when this is a sub-note. */
  parentLabel?: string
  /** Selection mode: the card toggles instead of navigating. */
  selectMode?: boolean
  selected?: boolean
  onToggle?: (id: string) => void
}

/** One note in a list: kind accent bar, title, 2-line excerpt, source with cover, page, tags, pin. */
export const NoteCard = memo(function NoteCard({ note, source, hideSource, parentLabel, selectMode, selected, onToggle }: Props) {
  const pages = formatPages(note.pageStart, note.pageEnd)
  const parts = noteDisplayParts(note, displayTitle(note))
  const excerpt = parts.body ? snippet(parts.body, 240) : ''
  const title = parts.title ?? (excerpt ? snippet(excerpt, 60) : 'Başlıksız not')

  const body = (
    <>
      <span className={cx(styles.bar, styles[note.kind as NoteKind])} aria-hidden="true" />
      <div className={styles.main}>
        <div className={styles.top}>
          <span className={styles.kind}>{note.kind === 'free' ? '' : NOTE_KIND_LABELS[note.kind]}</span>
          {note.pinned && <Icon icon={PinIcon} size={14} className={styles.pin} label="Sabitlenmiş" />}
          <span className={styles.date}>{relativeDay(note.updatedAt)}</span>
        </div>
        {parentLabel && (
          <span className={styles.parent}>
            <BranchIcon size={13} aria-hidden="true" />
            <span className={styles.parentLabel}>{parentLabel}</span>
            <span className={styles.parentSuffix}>altında</span>
          </span>
        )}
        {parts.title ? (
          <h3 className={styles.title}>{parts.title}</h3>
        ) : !excerpt ? (
          <h3 className={cx(styles.title, styles.untitled)}>Başlıksız not</h3>
        ) : null}
        {excerpt && <p className={cx(styles.excerpt, !parts.title && styles.bodyOnly)}>{excerpt}</p>}
        <div className={styles.meta}>
          {!hideSource && source && <SourceMini source={source} />}
          {pages && <span className={styles.pages}>{pages}</span>}
          {note.tags.slice(0, MAX_TAGS).map((t) => (
            <Chip key={t} tag size="sm">
              {t}
            </Chip>
          ))}
          {note.tags.length > MAX_TAGS && <span className={styles.more}>+{note.tags.length - MAX_TAGS}</span>}
        </div>
      </div>
    </>
  )

  if (selectMode) {
    const toggle = () => onToggle?.(note.id)
    const onKey = (e: KeyboardEvent) => {
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault()
        toggle()
      }
    }
    return (
      <div
        role="checkbox"
        aria-checked={!!selected}
        aria-label={title}
        tabIndex={0}
        className={cx(styles.card, styles.selectable, selected && styles.selected)}
        onClick={toggle}
        onKeyDown={onKey}
      >
        <span className={cx(styles.check, selected && styles.checkOn)} aria-hidden="true">
          {selected && <CheckIcon size={14} strokeWidth={3} />}
        </span>
        {body}
      </div>
    )
  }

  return (
    <Link to={`/notes/${note.id}`} className={cx(styles.card, styles.link)}>
      {body}
    </Link>
  )
})
