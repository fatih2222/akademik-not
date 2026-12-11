import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useNoteComposer } from '../components/compose'
import { greeting } from '../components/notes/dates'
import { NoteCard } from '../components/notes/NoteCard'
import { usePinnedNotes } from '../components/notes/noteData'
import { PlayIcon } from '../components/notes/icons'
import { SourceCover } from '../components/notes/SourceMini'
import type { SourceRef } from '../components/notes/NoteGroupList'
import {
  Button,
  CloseIcon,
  IconButton,
  ButtonLink,
  Card,
  EmptyState,
  LibraryIcon,
  NotesIcon,
  Page,
  PageHeader,
  PlusIcon,
  ProgressBar,
  Section,
  Skeleton,
} from '../components/ui'
import {
  READING_STATUS_LABELS,
  useContinueReading,
  useLibraryStats,
  useRecentNotes,
  useSources,
  type Source,
} from '../data'
import { useBackupReminder } from '../features/backup'
import styles from './HomePage.module.css'

const DISMISS_KEY = 'akademik-not:backupReminderDismissed'
const nf = new Intl.NumberFormat('tr-TR')

export function HomePage() {
  const [now] = useState(() => new Date())
  const subtitle = now.toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  const sources = useSources()
  const sourceMap = useMemo(() => new Map<string, SourceRef>((sources ?? []).map((s) => [s.id, s])), [sources])
  const reminder = useBackupReminder()
  const composer = useNoteComposer()
  const [dismissed, setDismissed] = useState(() => sessionStorage.getItem(DISMISS_KEY) === '1')

  return (
    <Page width="wide">
      <PageHeader
        title={greeting(now)}
        subtitle={subtitle}
        actions={
          <Button variant="primary" icon={<PlusIcon size={18} />} onClick={() => composer.open()}>
            Not
          </Button>
        }
      />

      <StatsLine />

      {reminder.due && !dismissed && (
        <div className={styles.reminder} role="status">
          <span className={styles.reminderText}>
            {reminder.daysSince === null ? 'Henüz yedek almadınız.' : `Son yedeğinizin üzerinden ${reminder.daysSince} gün geçti.`}{' '}
            <Link to="/settings">Yedekle</Link>
          </span>
          <IconButton
            size="sm"
            label="Hatırlatmayı kapat"
            icon={<CloseIcon size={14} />}
            onClick={() => {
              sessionStorage.setItem(DISMISS_KEY, '1')
              setDismissed(true)
            }}
          />
        </div>
      )}

      <div className={styles.grid}>
        <div className={styles.main}>
          <ContinueReading />
          <RecentNotes sourceMap={sourceMap} />
        </div>
        <div className={styles.side}>
          <Pinned sourceMap={sourceMap} />
        </div>
      </div>
    </Page>
  )
}

/* ------------------------------ continue reading ------------------------------ */

function ContinueReading() {
  const list = useContinueReading(8)
  return (
    <Section title="Okumaya devam et">
      {list === undefined ? (
        <div className={styles.row}>
          <Skeleton height={190} width={280} />
          <Skeleton height={190} width={280} />
        </div>
      ) : list.length === 0 ? (
        <EmptyState
          icon={LibraryIcon}
          title="Şu an okuduğunuz bir kitap yok"
          text="Kitaplıktan bir kaynağın durumunu “Okunuyor” yaptığınızda burada görünür."
          action={
            <ButtonLink to="/sources" variant="primary">
              Kitaplığa git
            </ButtonLink>
          }
          compact
        />
      ) : (
        <ul className={styles.row}>
          {list.map((s) => (
            <li key={s.id} className={styles.readItem}>
              <ReadingCard source={s} />
            </li>
          ))}
        </ul>
      )}
    </Section>
  )
}

function ReadingCard({ source: s }: { source: Source }) {
  const page = s.currentPage ?? 0
  const to = s.pdfFileId ? `/pdf/${s.pdfFileId}?page=${Math.max(1, page)}` : `/sources/${s.id}`
  return (
    <Card padding="sm" className={styles.readCard}>
      <Link to={`/sources/${s.id}`} className={styles.readCover} aria-label={`${s.title} kaynağını aç`}>
        <SourceCover source={s} size="md" />
      </Link>
      <div className={styles.readBody}>
        <Link to={`/sources/${s.id}`} className={styles.readTitle}>
          {s.title}
        </Link>
        {s.authors.length > 0 && <span className={styles.readAuthor}>{s.authors.join(', ')}</span>}
        <div className={styles.readProgress}>
          {s.totalPages ? (
            <ProgressBar
              value={Math.min(page, s.totalPages)}
              max={s.totalPages}
              label={`${s.title} okuma ilerlemesi`}
              size="sm"
            />
          ) : null}
          <span className={styles.readPage}>
            {s.totalPages ? `s. ${page} / ${s.totalPages}` : page > 0 ? `s. ${page}` : READING_STATUS_LABELS[s.status ?? 'reading']}
          </span>
        </div>
        <ButtonLink to={to} size="sm" variant="primary" icon={<PlayIcon size={14} />}>
          Devam et
        </ButtonLink>
      </div>
    </Card>
  )
}

/* ---------------------------------- notes ---------------------------------- */

function RecentNotes({ sourceMap }: { sourceMap: ReadonlyMap<string, SourceRef> }) {
  const notes = useRecentNotes(6)
  return (
    <Section
      title="Son notlar"
      actions={
        <ButtonLink to="/notes" size="sm" variant="ghost">
          Tümünü gör
        </ButtonLink>
      }
    >
      {notes === undefined ? (
        <Skeleton height={104} />
      ) : notes.length === 0 ? (
        <EmptyState
          icon={NotesIcon}
          title="Henüz not yok"
          text="İlk notunuzu “Not” düğmesiyle oluşturun."
          compact
        />
      ) : (
        <ul className={styles.notes}>
          {notes.map((n) => (
            <li key={n.id}>
              <NoteCard note={n} source={n.sourceId ? sourceMap.get(n.sourceId) : undefined} />
            </li>
          ))}
        </ul>
      )}
    </Section>
  )
}

function Pinned({ sourceMap }: { sourceMap: ReadonlyMap<string, SourceRef> }) {
  const notes = usePinnedNotes(5)
  if (!notes || notes.length === 0) return null
  return (
    <Section title="Sabitlenmiş notlar">
      <ul className={styles.notes}>
        {notes.map((n) => (
          <li key={n.id}>
            <NoteCard note={n} source={n.sourceId ? sourceMap.get(n.sourceId) : undefined} hideSource />
          </li>
        ))}
      </ul>
    </Section>
  )
}

/* ------------------------------------ stats ----------------------------------- */

function StatsLine() {
  const stats = useLibraryStats()
  if (!stats) return null
  const parts = [
    `${nf.format(stats.byStatus.reading)} kitap okunuyor`,
    `${nf.format(stats.notesTotal)} not`,
    `bu hafta ${nf.format(stats.notesThisWeek)} not`,
  ]
  return <p className={styles.statsLine}>{parts.join(' · ')}</p>
}
