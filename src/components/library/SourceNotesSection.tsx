import { useMemo, useRef, useState, type FormEvent } from 'react'
import { Camera } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import {
  NOTE_KINDS,
  NOTE_KIND_LABELS,
  createNote,
  togglePinNote,
  useNotesForSourceOrdered,
  type Note,
  type NoteKind,
  type Source,
} from '../../data'
import { formatCitation } from '../../features/citation'
import { OcrCaptureDialog } from '../../features/ocr'
import { formatPages, snippet } from '../../lib/format'
import {
  Badge,
  BookmarkIcon,
  Button,
  Card,
  Chip,
  CopyIcon,
  DownloadIcon,
  EmptyState,
  Field,
  IconButton,
  Input,
  NotesIcon,
  Section,
  Select,
  Skeleton,
  Textarea,
  useToast,
  type BadgeTone,
} from '../ui'
import { copyText, downloadText } from './clipboard'
import { citationLang } from './format'
import { buildNotesMarkdown, groupNotesByPage } from './exportMarkdown'
import { parseOptionalInt } from './sourceValidation'
import { slugify } from './text'
import { readCitationStyle } from './useCitationStyle'
import styles from './SourceNotes.module.css'

const KIND_TONES: Record<NoteKind, BadgeTone> = { quote: 'accent', thought: 'info', summary: 'success', free: 'neutral' }

function QuickAdd({ source }: { source: Source }) {
  const toast = useToast()
  const navigate = useNavigate()
  const textRef = useRef<HTMLTextAreaElement>(null)
  const [page, setPage] = useState(source.currentPage?.toString() ?? '')
  const [kind, setKind] = useState<NoteKind>('quote')
  const [text, setText] = useState('')
  const [errors, setErrors] = useState<{ page?: string; text?: string }>({})
  const [busy, setBusy] = useState(false)
  const [ocrOpen, setOcrOpen] = useState(false)

  function validate(requireText: boolean) {
    const found: { page?: string; text?: string } = {}
    const n = parseOptionalInt(page)
    if (n === null || n === 0) found.page = 'Sayfa numarası pozitif bir tam sayı olmalıdır.'
    else if (n && source.totalPages && n > source.totalPages) found.page = `Bu kaynağın toplam sayfası ${source.totalPages}.`
    if (requireText && !text.trim()) found.text = 'Not metni boş olamaz.'
    setErrors(found)
    return Object.keys(found).length === 0 ? { page: n ?? undefined } : null
  }

  async function create(requireText: boolean): Promise<Note | null> {
    const ok = validate(requireText)
    if (!ok) return null
    const body = text.trim()
    setBusy(true)
    try {
      return await createNote({
        sourceId: source.id,
        kind,
        pageStart: ok.page,
        title: snippet(body.split(/\r?\n/)[0] ?? '', 80),
        plainText: body,
        content: body ? { type: 'plain', text: body } : null,
      })
    } catch {
      toast.error('Not kaydedilemedi. Lütfen yeniden deneyin.')
      return null
    } finally {
      setBusy(false)
    }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    const note = await create(true)
    if (!note) return
    setText('')
    toast.success('Not eklendi.', { action: { label: 'Notu aç', onClick: () => navigate(`/notes/${note.id}`) } })
    textRef.current?.focus()
  }

  async function detailed() {
    const note = await create(false)
    if (note) navigate(`/notes/${note.id}`)
  }

  return (
    <Card as="section" padding="md" aria-labelledby="quickadd-heading" className={styles.quick}>
      <h3 id="quickadd-heading" className={styles.quickTitle}>
        Hızlı not
      </h3>
      <form onSubmit={onSubmit} noValidate className={styles.quickForm}>
        <div className={styles.quickRow}>
          <Field label="Sayfa" error={errors.page} className={styles.pageField}>
            <Input inputMode="numeric" value={page} placeholder="Örn. 42" onChange={(e) => setPage(e.target.value)} />
          </Field>
          <Field label="Tür" className={styles.kindField}>
            <Select value={kind} onChange={(e) => setKind(e.target.value as NoteKind)}>
              {NOTE_KINDS.map((k) => (
                <option key={k} value={k}>
                  {NOTE_KIND_LABELS[k]}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field label="Not metni" error={errors.text}>
          <Textarea
            ref={textRef}
            rows={3}
            value={text}
            placeholder={kind === 'quote' ? 'Kitaptan alıntıyı yazın…' : 'Notunuzu yazın…'}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                e.preventDefault()
                e.currentTarget.form?.requestSubmit()
              }
            }}
          />
        </Field>
        <div>
          <Button size="sm" icon={<Camera size={16} />} onClick={() => setOcrOpen(true)}>
            Fotoğraftan
          </Button>
        </div>
        <OcrCaptureDialog
          open={ocrOpen}
          onClose={() => setOcrOpen(false)}
          onUse={(t) => {
            setText((prev) => (prev.trim() ? prev.trimEnd() + '\n\n' + t : t))
            setKind('quote')
            setOcrOpen(false)
            textRef.current?.focus()
          }}
        />
        <div className={styles.quickActions}>
          <Button type="submit" variant="primary" loading={busy}>
            Notu ekle
          </Button>
          <Button disabled={busy} onClick={() => void detailed()}>
            Ayrıntılı not
          </Button>
        </div>
      </form>
    </Card>
  )
}

function NoteItem({ note }: { note: Note }) {
  const isQuote = note.kind === 'quote'
  const body = snippet(note.plainText || note.title, 320)
  const showTitle = !isQuote && note.title.trim() !== '' && note.title.trim() !== body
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
        {showTitle && <span className={styles.noteTitle}>{note.title}</span>}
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

/** Notes of a source in book order: page gutter, kind filters, quick add, Markdown export. */
export function SourceNotesSection({ source }: { source: Source }) {
  const toast = useToast()
  const notes = useNotesForSourceOrdered(source.id, true)
  const [kind, setKind] = useState<NoteKind | 'all'>('all')

  const counts = useMemo(() => {
    const c: Record<NoteKind, number> = { quote: 0, thought: 0, summary: 0, free: 0 }
    for (const n of notes ?? []) c[n.kind]++
    return c
  }, [notes])

  const shown = useMemo(() => (notes ?? []).filter((n) => kind === 'all' || n.kind === kind), [notes, kind])
  const pinned = shown.filter((n) => n.pinned)
  const groups = useMemo(() => groupNotesByPage(shown.filter((n) => !n.pinned)), [shown])

  function markdown(): string {
    const citation = formatCitation(source, readCitationStyle(), { lang: citationLang(source) }).text
    return buildNotesMarkdown({
      title: source.title,
      subtitle: source.subtitle,
      authors: source.authors,
      citation,
      notes: notes ?? [],
      exportedAt: new Date(),
    })
  }

  const total = notes?.length ?? 0
  const exportActions = (
    <>
      <Button
        size="sm"
        icon={<CopyIcon size={16} />}
        disabled={total === 0}
        onClick={async () =>
          (await copyText(markdown()))
            ? toast.success('Notlar Markdown olarak panoya kopyalandı.')
            : toast.error('Panoya kopyalanamadı.')
        }
      >
        Kopyala
      </Button>
      <Button
        size="sm"
        icon={<DownloadIcon size={16} />}
        disabled={total === 0}
        onClick={() => {
          downloadText(`${slugify(source.title)}-notlar.md`, markdown(), 'text/markdown')
          toast.success('Notlar Markdown dosyası olarak indirildi.')
        }}
      >
        Notları dışa aktar
      </Button>
    </>
  )

  return (
    <Section title={`Notlar${notes ? ` (${total})` : ''}`} actions={exportActions}>
      <QuickAdd source={source} />

      {notes === undefined ? (
        <div role="status" aria-label="Yükleniyor" className={styles.skeletons}>
          <Skeleton height={80} />
          <Skeleton height={80} />
        </div>
      ) : total === 0 ? (
        <EmptyState
          icon={NotesIcon}
          title="Bu kaynak için henüz not yok"
          text="Kitabı okurken sayfa numarasını ve notunuzu yukarıdaki alana yazın; not anında bu kaynağa eklenir."
          compact
        />
      ) : (
        <>
          <div className={styles.filters} role="group" aria-label="Not türü filtresi">
            <Chip selected={kind === 'all'} onClick={() => setKind('all')}>
              Tümü ({total})
            </Chip>
            {NOTE_KINDS.filter((k) => counts[k] > 0).map((k) => (
              <Chip key={k} selected={kind === k} onClick={() => setKind(k)}>
                {NOTE_KIND_LABELS[k]} ({counts[k]})
              </Chip>
            ))}
          </div>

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
          {groups.map((g) => (
            <div key={g.page ?? 'none'} className={styles.group}>
              <div className={styles.gutter}>{g.page == null ? 'Sayfasız' : `s. ${g.page}`}</div>
              <div className={styles.groupNotes}>
                {g.notes.map((n) => (
                  <NoteItem key={n.id} note={n} />
                ))}
              </div>
            </div>
          ))}
        </>
      )}
    </Section>
  )
}
