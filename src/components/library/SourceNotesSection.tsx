import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  NOTE_KIND_LABELS,
  togglePinNote,
  useNotesForSourceOrdered,
  type Note,
  type NoteKind,
  type Source,
} from '../../data'
import { formatPages, snippet } from '../../lib/format'
import { useNoteComposer } from '../compose'
import {
  Badge,
  BookmarkIcon,
  Button,
  EmptyState,
  IconButton,
  NotesIcon,
  PlusIcon,
  Section,
  SegmentedControl,
  Skeleton,
  type BadgeTone,
} from '../ui'
import { noteDisplayParts } from '../notes/noteDisplay'
import { NoteTree } from '../notes/NoteTree'
import { usePersistentState } from './usePersistentState'
import { groupNotesByPage } from './exportMarkdown'
import { groupNotesByChapter } from './chapters'
import styles from './SourceNotes.module.css'

type NotesView = 'tree' | 'pages'
const isView = (v: unknown): v is NotesView => v === 'tree' || v === 'pages'
const NO_SOURCES = new Map<string, never>()

const KIND_TONES: Record<NoteKind, BadgeTone> = { quote: 'accent', thought: 'info', summary: 'success', free: 'neutral' }

function NoteItem({ note }: { note: Note }) {
  const isQuote = note.kind === 'quote'
  const parts = noteDisplayParts(note, note.title)
  const body = snippet(parts.body || parts.title || '', 320)
  const showTitle = !isQuote && !!parts.title && parts.body !== ''
  return (
    <article className={styles.note}>
      <div className={styles.noteHead}>
        <Badge size="sm" tone={KIND_TONES[note.kind]}>
          {NOTE_KIND_LABELS[note.kind]}
        </Badge>
        {note.pdfAnchor && (
          <Badge size="sm" tone="neutral">
            PDF
          </Badge>
        )}
        {note.pageEnd != null && note.pageEnd !== note.pageStart && (
          <span className={styles.range}>{formatPages(note.pageStart, note.pageEnd)}</span>
        )}
        <IconButton
          className={styles.pin}
          label={note.pinned ? 'Sabitlemeyi kaldır' : 'Notu sabitle'}
          size="sm"
          pressed={!!note.pinned}
          icon={<BookmarkIcon size={16} />}
          onClick={() => void togglePinNote(note.id)}
        />
      </div>
      <Link to={`/notes/${note.id}`} className={styles.noteLink}>
        {showTitle && <span className={styles.noteTitle}>{parts.title}</span>}
        {body ? (
          isQuote ? (
            <blockquote className={styles.quote}>{body}</blockquote>
          ) : (
            <span className={styles.noteText}>{body}</span>
          )
        ) : (
          <span className={styles.noteEmpty}>Boş not — açmak için dokunun</span>
        )}
      </Link>
      {note.tags.length > 0 && (
        <div className={styles.tags}>
          {note.tags.map((t) => (
            <Badge key={t} size="sm">
              #{t}
            </Badge>
          ))}
        </div>
      )}
    </article>
  )
}

/** Notes of a source in book order (pinned first, then grouped by page). */
export function SourceNotesSection({ source, readOnly }: { source: Source; readOnly?: boolean }) {
  const notes = useNotesForSourceOrdered(source.id, true)
  const composer = useNoteComposer()
  const pinned = useMemo(() => (notes ?? []).filter((n) => n.pinned), [notes])
  const rest = useMemo(() => (notes ?? []).filter((n) => !n.pinned), [notes])
  const chapterGroups = useMemo(
    () => (source.chapters?.length ? groupNotesByChapter(rest, source.chapters) : null),
    [rest, source.chapters],
  )
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const toggle = (key: string, open: boolean) =>
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (open) next.delete(key)
      else next.add(key)
      return next
    })
  const total = notes?.length ?? 0
  const [view, setView] = usePersistentState<NotesView>(`akademik-not:source-notes-view:${source.id}`, 'tree', 'local', isView)
  // Highlights and quotes (PDF anchors) stay out of the topic tree, in their own group.
  // Tree view: every note except loose highlights (no parent), which the book page lists in its own
  // "Vurgular" section; highlights filed under a note stay in the tree under it.
  const topics = useMemo(() => (notes ?? []).filter((n) => !n.pdfAnchor || !!n.parentId), [notes])

  const renderGroups = (list: Note[]) =>
    groupNotesByPage(list).map((g) => (
      <div key={g.page ?? 'none'} className={styles.group}>
        <div className={styles.gutter}>{g.page == null ? 'Sayfasız' : `s. ${g.page}`}</div>
        <div className={styles.groupNotes}>
          {g.notes.map((n) => (
            <NoteItem key={n.id} note={n} />
          ))}
        </div>
      </div>
    ))

  return (
    <Section
      title={`Notlar${notes ? ` (${total})` : ''}`}
      actions={
        total > 0 ? (
          <SegmentedControl<NotesView>
            aria-label="Not görünümü"
            size="sm"
            value={view}
            onChange={setView}
            options={[
              { value: 'tree', label: 'Ağaç' },
              { value: 'pages', label: 'Sayfa sırası' },
            ]}
          />
        ) : undefined
      }
    >
      {notes === undefined ? (
        <div role="status" aria-label="Yükleniyor" className={styles.skeletons}>
          <Skeleton height={80} />
          <Skeleton height={80} />
        </div>
      ) : total === 0 ? (
        <EmptyState
          icon={NotesIcon}
          title="Bu kitaba henüz not yok"
          compact
          action={
            readOnly ? undefined : (
              <Button
                variant="primary"
                icon={<PlusIcon size={18} />}
                onClick={() => composer.open({ sourceId: source.id, pageStart: source.currentPage, kind: 'quote' })}
              >
                Not
              </Button>
            )
          }
        />
      ) : (
        view === 'tree' ? (
          <>
            {topics.length > 0 && <NoteTree notes={topics} sources={NO_SOURCES} hideSource />}
          </>
        ) : (
        <>
          {pinned.length > 0 && (
            <div className={styles.group}>
              <div className={styles.gutter}>
                <BookmarkIcon size={16} aria-label="Sabitlenenler" />
              </div>
              <div className={styles.groupNotes}>
                {pinned.map((n) => (
                  <NoteItem key={n.id} note={n} />
                ))}
              </div>
            </div>
          )}
          {chapterGroups
            ? chapterGroups.map((c) => {
                const key = c.title + c.startPage
                return (
                  <details key={key} open={!collapsed.has(key)} onToggle={(e) => toggle(key, e.currentTarget.open)}>
                    <summary>
                      {c.title} ({c.notes.length})
                    </summary>
                    {renderGroups(c.notes)}
                  </details>
                )
              })
            : renderGroups(rest)}
        </>
        )
      )}
    </Section>
  )
}
