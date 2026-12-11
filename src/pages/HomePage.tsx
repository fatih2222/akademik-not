import { useMemo, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { greeting } from '../components/notes/dates'
import { plainTextToDoc } from '../components/notes/content'
import { NoteCard } from '../components/notes/NoteCard'
import { usePinnedNotes } from '../components/notes/noteData'
import { PlayIcon } from '../components/notes/icons'
import { SourceCover } from '../components/notes/SourceMini'
import type { SourceRef } from '../components/notes/NoteGroupList'
import {
  AlertIcon,
  Button,
  ButtonLink,
  Card,
  EmptyState,
  Field,
  Icon,
  Input,
  LibraryIcon,
  NotesIcon,
  Page,
  PageHeader,
  PlusIcon,
  ProgressBar,
  Section,
  SegmentedControl,
  Select,
  Skeleton,
  Textarea,
  useToast,
} from '../components/ui'
import {
  NOTE_KIND_LABELS,
  READING_STATUS_LABELS,
  createNote,
  useContinueReading,
  useLibraryStats,
  useRecentNotes,
  useSources,
  type NoteKind,
  type Source,
} from '../data'
import { useBackupReminder } from '../features/backup'
import { parsePage } from '../components/notes/pageRange'
import styles from './HomePage.module.css'

const KIND_OPTIONS = (['free', 'quote', 'thought', 'summary'] as NoteKind[]).map((k) => ({
  value: k,
  label: NOTE_KIND_LABELS[k],
}))

const nf = new Intl.NumberFormat('tr-TR')

export function HomePage() {
  const [now] = useState(() => new Date())
  const subtitle = now.toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  const sources = useSources()
  const sourceMap = useMemo(() => new Map<string, SourceRef>((sources ?? []).map((s) => [s.id, s])), [sources])
  const reminder = useBackupReminder()

  return (
    <Page width="wide">
      <PageHeader
        title={greeting(now)}
        subtitle={subtitle}
        actions={
          <>
            <ButtonLink to="/sources" icon={<LibraryIcon size={18} />}>
              Kitaplık
            </ButtonLink>
            <NewNoteButton />
          </>
        }
      />

      {reminder.due && (
        <div className={styles.banner} role="status">
          <Icon icon={AlertIcon} size={20} />
          <span className={styles.bannerText}>
            {reminder.daysSince === null
              ? 'Henüz yedek almadınız. Notlarınızı korumak için bir yedek alın.'
              : `Son yedeğinizin üzerinden ${reminder.daysSince} gün geçti.`}
          </span>
          <ButtonLink to="/settings" size="sm" variant="secondary">
            Yedekle
          </ButtonLink>
        </div>
      )}

      <div className={styles.grid}>
        <div className={styles.main}>
          <ContinueReading />
          <RecentNotes sourceMap={sourceMap} />
        </div>
        <div className={styles.side}>
          <QuickNote sources={sources} />
          <Stats />
          <Pinned sourceMap={sourceMap} />
        </div>
      </div>
    </Page>
  )
}

function NewNoteButton() {
  const navigate = useNavigate()
  return (
    <Button variant="primary" icon={<PlusIcon size={18} />} onClick={async () => navigate(`/notes/${(await createNote()).id}`)}>
      Yeni not
    </Button>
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
          text="İlk notunuzu sağdaki hızlı not kartıyla ya da “Yeni not” ile oluşturun."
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

function Stats() {
  const stats = useLibraryStats()
  const tiles = stats
    ? [
        { label: 'Okunuyor', value: stats.byStatus.reading, to: '/sources' },
        { label: 'Bitti', value: stats.byStatus.finished, to: '/sources' },
        { label: 'Okunacak', value: stats.byStatus['to-read'], to: '/sources' },
        { label: 'Toplam not', value: stats.notesTotal, to: '/notes' },
        { label: 'Bu hafta not', value: stats.notesThisWeek, to: '/notes' },
        { label: 'Okunan sayfa', value: stats.pagesRead, to: '/sources' },
      ]
    : []
  return (
    <Section title="Kitaplığım">
      {stats === undefined ? (
        <Skeleton height={140} />
      ) : (
        <ul className={styles.stats}>
          {tiles.map((t) => (
            <li key={t.label}>
              <Link to={t.to} className={styles.stat}>
                <span className={styles.statValue}>{nf.format(t.value)}</span>
                <span className={styles.statLabel}>{t.label}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Section>
  )
}

/* -------------------------------- quick capture -------------------------------- */

function QuickNote({ sources }: { sources: Source[] | undefined }) {
  const toast = useToast()
  const navigate = useNavigate()
  const [sourceId, setSourceId] = useState('')
  const [page, setPage] = useState('')
  const [kind, setKind] = useState<NoteKind>('free')
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const pageParsed = parsePage(page)

  async function submit(e: FormEvent) {
    e.preventDefault()
    const body = text.trim()
    if (!body || pageParsed.error) return
    setBusy(true)
    try {
      const note = await createNote({
        sourceId: sourceId || null,
        kind,
        pageStart: pageParsed.value,
        content: plainTextToDoc(body),
        plainText: body,
      })
      setText('')
      setPage('')
      toast.success('Not kaydedildi.', { action: { label: 'Aç', onClick: () => navigate(`/notes/${note.id}`) } })
    } catch {
      toast.error('Not kaydedilemedi. Lütfen tekrar deneyin.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Section title="Hızlı not">
      <Card padding="md">
        <form onSubmit={submit} className={styles.quick}>
          <SegmentedControl aria-label="Not türü" size="sm" options={KIND_OPTIONS} value={kind} onChange={setKind} block />
          <div className={styles.quickRow}>
            <Field label="Kaynak (isteğe bağlı)" className={styles.quickSource}>
              <Select value={sourceId} onChange={(e) => setSourceId(e.target.value)}>
                <option value="">Kaynak yok</option>
                {(sources ?? []).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Sayfa" error={pageParsed.error} className={styles.quickPage}>
              <Input inputMode="numeric" pattern="[0-9]*" value={page} onChange={(e) => setPage(e.target.value)} />
            </Field>
          </div>
          <Field label="Not" hideLabel>
            <Textarea
              rows={4}
              value={text}
              placeholder="Aklınıza gelen alıntıyı ya da düşünceyi yazın…"
              onChange={(e) => setText(e.target.value)}
            />
          </Field>
          <Button type="submit" variant="primary" loading={busy} disabled={!text.trim() || !!pageParsed.error} block>
            Notu kaydet
          </Button>
        </form>
      </Card>
    </Section>
  )
}
