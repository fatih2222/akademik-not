import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useNoteComposer } from '../components/compose'
import { readLastOpened } from '../components/palette'
import { greeting, relativeDay } from '../components/notes/dates'
import { NoteCard } from '../components/notes/NoteCard'
import { usePinnedNotes } from '../components/notes/noteData'
import { displayTitle } from '../components/notes/autoTitle'
import { PlayIcon } from '../components/notes/icons'
import { SourceCover, SourceMini } from '../components/notes/SourceMini'
import type { SourceRef } from '../components/notes/NoteGroupList'
import {
  Button,
  ButtonLink,
  Card,
  EditIcon,
  cx,
  EmptyState,
  LibraryIcon,
  Page,
  PageHeader,
  PlusIcon,
  ProgressBar,
  Section,
  Skeleton,
} from '../components/ui'
import {
  NOTE_KIND_LABELS,
  READING_STATUS_LABELS,
  useContinueReading,
  useNote,
  useSource,
  useSourceByPdfFileId,
  useReadingStats,
  useRecentNotes,
  useSources,
  type Source,
} from '../data'
import { useNoteSummaries } from '../components/notes/noteData'
import { pickRemembered } from '../components/notes/remember'
import { resumeProgress } from '../components/library/resume'
import { formatPages, snippet } from '../lib/format'
import { useYearlyGoal } from '../components/reading/goal'
import { QuickBackup } from '../features/backup'
import styles from './HomePage.module.css'


/*
 * Settle gate: blocks that can appear above others (resume, remember, pinned, reading strip) load
 * asynchronously, and showing each as it arrived pushed the page down under the user's finger.
 * Each block reports when its data has loaded; the page stays invisible until all have (or 1 s passed).
 */
const GATE = ['backup', 'resume', 'remember', 'continue', 'strip', 'pinned', 'recent'] as const
type GateKey = (typeof GATE)[number]
const SETTLE_TIMEOUT_MS = 1000
const ReadyContext = createContext<(key: GateKey) => void>(() => {})

function useReportReady(key: GateKey, loaded: boolean) {
  const report = useContext(ReadyContext)
  useEffect(() => {
    if (loaded) report(key)
  }, [loaded, key, report])
}

function useSettled(): { settled: boolean; report: (key: GateKey) => void } {
  const [ready, setReady] = useState<ReadonlySet<GateKey>>(() => new Set())
  const [timedOut, setTimedOut] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => setTimedOut(true), SETTLE_TIMEOUT_MS)
    return () => clearTimeout(t)
  }, [])
  const report = useCallback((key: GateKey) => setReady((s) => (s.has(key) ? s : new Set(s).add(key))), [])
  return { settled: timedOut || GATE.every((k) => ready.has(k)), report }
}

export function HomePage() {
  const [now] = useState(() => new Date())
  const subtitle = now.toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  const sources = useSources()
  const anyNote = useRecentNotes(1)
  // Welcome card only for a truly empty library (no books AND no notes).
  const emptyLibrary = sources !== undefined && anyNote !== undefined && sources.length === 0 && anyNote.length === 0
  const sourceMap = useMemo(() => new Map<string, SourceRef>((sources ?? []).map((s) => [s.id, s])), [sources])
  const composer = useNoteComposer()
  const { settled, report } = useSettled()
  const backupReady = useCallback(() => report('backup'), [report])

  return (
    <Page width="wide">
      <PageHeader title={greeting(now)} subtitle={subtitle} />

      {emptyLibrary ? (
        <Card padding="lg" className={styles.welcome}>
          <span className={styles.welcomeIcon} aria-hidden="true">
            <LibraryIcon size={34} strokeWidth={1.5} />
          </span>
          <h2 className={styles.welcomeTitle}>Hoş geldiniz</h2>
          <p className={styles.welcomeText}>İlk kitabınızı ekleyin, okurken notlarınızı kaydedin.</p>
          <div className={styles.welcomeActions}>
            <ButtonLink to="/sources?add=1" variant="primary" size="lg" icon={<PlusIcon size={18} />}>
              Kitap ekle
            </ButtonLink>
            <Button variant="secondary" size="lg" icon={<PlusIcon size={18} />} onClick={() => composer.open()}>
              Not
            </Button>
          </div>
        </Card>
      ) : (
        <ReadyContext.Provider value={report}>
          <div className={cx(!settled && styles.settling)} aria-busy={settled ? undefined : true} data-home-settled={settled ? 'true' : 'false'}>
          <QuickBackup onReady={backupReady} />

          <div className={styles.grid}>
            <div className={styles.main}>
              <ResumeCard />
              <Remember sourceMap={sourceMap} />
              <ContinueReading />
            </div>
            <div className={styles.side}>
              <ReadingStrip sources={sources} />
              <Pinned sourceMap={sourceMap} />
              <RecentNotes sourceMap={sourceMap} />
            </div>
          </div>
          </div>
        </ReadyContext.Provider>
      )}
    </Page>
  )
}

/* ------------------------------ resume (last opened) ------------------------------ */

/** "Kaldığın yerden devam": last opened pdf/book plus the most recently edited note. */
function ResumeCard() {
  const [last] = useState(readLastOpened)
  const pdfSource = useSourceByPdfFileId(last.pdf?.fileId)
  const bookSource = useSource(last.source?.id)
  const recent = useRecentNotes(1)
  const lastNote = useNote(recent?.[0]?.id)
  // Whichever of the pdf / book was opened most recently (and still exists, not trashed).
  const pdfOk = last.pdf && pdfSource && !pdfSource.deletedAt
  const bookOk = last.source && bookSource && !bookSource.deletedAt
  const usePdf = pdfOk && (!bookOk || last.pdf!.at >= last.source!.at)
  const source = usePdf ? pdfSource : bookOk ? bookSource : null
  const note = lastNote && !lastNote.deletedAt ? lastNote : null
  const noteBook = useSource(note?.sourceId ?? undefined)
  useReportReady(
    'resume',
    recent !== undefined && lastNote !== undefined && pdfSource !== undefined && bookSource !== undefined && noteBook !== undefined,
  )
  if (!source && !note) return null
  const { page, percent } = resumeProgress(source?.currentPage, usePdf ? last.pdf!.page : undefined, source?.totalPages)
  const to = source ? (usePdf ? `/pdf/${last.pdf!.fileId}${page ? `?page=${page}` : ''}` : `/sources/${source.id}`) : ''
  const openedAt = usePdf ? last.pdf!.at : last.source?.at
  const total = source?.totalPages
  const shown = page
  const noteSource = note?.sourceId ? noteBook : undefined
  return (
    <Section title="Kaldığın yerden devam">
      <div className={cx(styles.resume, source && note && styles.resumeTwo)}>
        {source && (
          <Card padding="none" className={styles.resumeBook}>
            <Link to={to} className={styles.resumeCover} aria-label={`${source.title} — devam et`}>
              <SourceCover source={source} size={96} decorative />
            </Link>
            <div className={styles.resumeBody}>
              <span className={styles.resumeEyebrow}>
                {usePdf ? 'PDF' : 'Kitap'}
                {openedAt ? ` · ${relativeDay(openedAt)} açıldı` : ''}
              </span>
              <Link to={to} className={styles.resumeTitle}>
                {source.title}
              </Link>
              {source.authors.length > 0 && <span className={styles.readAuthor}>{source.authors.join(', ')}</span>}
              <div className={styles.resumeProgress}>
                {total && shown ? <ProgressBar value={shown} max={total} label={`${source.title} okuma ilerlemesi`} size="sm" /> : null}
                <span className={styles.readPage}>
                  {shown ? (total ? `s. ${shown} / ${total}` : `s. ${shown}`) : 'Henüz sayfa kaydı yok'}
                  {percent !== null && <strong className={styles.resumePercent}>%{percent}</strong>}
                </span>
              </div>
              <ButtonLink to={to} size="sm" variant="primary" icon={<PlayIcon size={14} />} className={styles.resumeAction}>
                {shown ? 'Devam et' : 'Okumaya başla'}
              </ButtonLink>
            </div>
          </Card>
        )}
        {note && (
          <Link to={`/notes/${note.id}`} className={styles.resumeNote}>
            <span className={styles.resumeEyebrow}>
              <EditIcon size={13} aria-hidden="true" /> Son düzenlenen not · {relativeDay(note.updatedAt)}
            </span>
            <span className={styles.resumeNoteTitle}>{displayTitle(note)}</span>
            {note.plainText.trim() && <span className={styles.resumeSnippet}>{snippet(note.plainText, 140)}</span>}
            <span className={styles.resumeNoteFoot}>
              {noteSource ? <SourceMini source={noteSource} size={18} /> : <span>{NOTE_KIND_LABELS[note.kind]}</span>}
              <span className={styles.resumeOpen}>Aç →</span>
            </span>
          </Link>
        )}
      </div>
    </Section>
  )
}

/* ------------------------------ continue reading ------------------------------ */

function ContinueReading() {
  const list = useContinueReading(4)
  useReportReady('continue', list !== undefined)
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
            <ButtonLink to="/sources?add=1" variant="primary">
              Kitap ekle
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
  useReportReady('recent', notes !== undefined)
  if (notes && notes.length === 0) return null
  return (
    <Section
      title="Son notlar"
      className={styles.recentNotesSection}
      actions={
        <ButtonLink to="/notes" size="sm" variant="ghost" className={styles.seeAll}>
          Tümünü gör
        </ButtonLink>
      }
    >
      {notes === undefined ? (
        <Skeleton height={104} />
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
  useReportReady('pinned', notes !== undefined)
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

function ReadingStrip({ sources }: { sources: readonly Source[] | undefined }) {
  const stats = useReadingStats()
  useReportReady('strip', stats !== undefined)
  const [goal] = useYearlyGoal()
  if (!stats) return null
  const active =
    stats.streakDays > 0 ||
    stats.weekMs > 0 ||
    stats.booksFinishedThisYear > 0 ||
    stats.last7Days.some((d) => d.ms > 0) ||
    (sources ?? []).some((x) => (x.currentPage ?? 0) > 0)
  if (!active) return null
  const max = Math.max(1, ...stats.last7Days.map((d) => d.ms))
  const weekMin = Math.round(stats.weekMs / 60000)
  return (
    <Section title="Okuma">
    <div className={styles.readingStrip} aria-label="Okuma özeti" role="group">
      <span className={styles.stripItem}>
        <strong>{stats.streakDays}</strong> gün seri
      </span>
      <span className={styles.stripItem}>
        Bu hafta <strong>{weekMin}</strong> dk
      </span>
      {stats.last7Days.some((d) => d.ms > 0) && (
      <svg className={styles.bars} viewBox="0 0 70 24" role="img" aria-label="Son 7 günün okuma süresi">
        {stats.last7Days.map((d, i) => {
          const h = d.ms > 0 ? Math.max(2, (d.ms / max) * 22) : 1
          return (
            <rect key={d.date} x={i * 10 + 1} y={24 - h} width={8} height={h} rx={1.5} className={d.ms > 0 ? styles.barOn : styles.barOff}>
              <title>{`${d.date}: ${Math.round(d.ms / 60000)} dk`}</title>
            </rect>
          )
        })}
      </svg>
      )}
      {goal > 0 && (
        <span className={styles.stripItem}>
          {stats.last7Days[6].date.slice(0, 4)} hedefi: <strong>{stats.booksFinishedThisYear}</strong> / {goal} kitap
        </span>
      )}
    </div>
    </Section>
  )
}

/* ------------------------------ "Bugün hatırla" ------------------------------ */

function Remember({ sourceMap }: { sourceMap: Map<string, SourceRef> }) {
  const notes = useNoteSummaries()
  useReportReady('remember', notes !== undefined)
  const [skip, setSkip] = useState(0)
  const [now] = useState(() => new Date())
  const picked = useMemo(() => (notes ? pickRemembered(notes, now, skip) : null), [notes, now, skip])
  if (!picked) return null
  const source = picked.sourceId ? sourceMap.get(picked.sourceId) : undefined
  const pages = formatPages(picked.pageStart, picked.pageEnd)
  return (
    <Section title="Bugün hatırla">
      <Card className={styles.remember}>
        <p className={styles.rememberText}>{snippet(picked.plainText || displayTitle(picked), 320)}</p>
        <p className={styles.rememberMeta}>{[source?.title, pages].filter(Boolean).join(' · ')}</p>
        <div className={styles.rememberActions}>
          <ButtonLink to={`/notes/${picked.id}`} size="sm" variant="primary">
            Aç
          </ButtonLink>
          <Button size="sm" variant="ghost" onClick={() => setSkip((n) => n + 1)}>
            Başka bir tane
          </Button>
        </div>
      </Card>
    </Section>
  )
}
