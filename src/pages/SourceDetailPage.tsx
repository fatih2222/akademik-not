import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ExportDialog } from '../features/export'
import { BookHighlights } from '../features/highlights'
import { formatCitation } from '../features/citation'
import { useNoteComposer } from '../components/compose'
import { copyText } from '../components/library/clipboard'
import { citationLang } from '../components/library/format'
import { buildNotesMarkdown } from '../components/library/exportMarkdown'
import { readCitationStyle } from '../components/library/useCitationStyle'
import { BookInfoSection } from '../components/library/BookInfoSection'
import { CoverDialog } from '../components/library/CoverDialog'
import { PdfIndexNotice } from '../components/library/PdfIndexNotice'
import { ReadingStatusButton } from '../components/library/ReadingStatusButton'
import { ReadingSessionControl } from '../components/reading'
import { SourceCover } from '../components/library/SourceCover'
import { SourceFormDialog } from '../components/library/SourceFormDialog'
import { SourceNotesSection } from '../components/library/SourceNotesSection'
import { TrashSourceDialog } from '../components/library/TrashSourceDialog'
import {
  Badge,
  Breadcrumbs,
  ButtonLink,
  ProgressBar,
  Button,
  CopyIcon,
  Dialog,
  DownloadIcon,
  DropdownMenu,
  EditIcon,
  EmptyState,
  FileTextIcon,
  LibraryIcon,
  PlusIcon,
  Page,
  RatingStars,
  Skeleton,
  StarIcon,
  TrashIcon,
  UndoIcon,
  useToast,
} from '../components/ui'
import {
  SOURCE_TYPE_LABELS,
  restoreSource,
  toggleFavorite,
  trashSource,
  updateSource,
  useNotesForSourceOrdered,
  useSource,
} from '../data'
import styles from '../components/library/SourceDetail.module.css'

export function SourceDetailPage() {
  const { id } = useParams()
  const source = useSource(id)
  const notes = useNotesForSourceOrdered(id, true)
  const composer = useNoteComposer()
  const [ratingOpen, setRatingOpen] = useState(false)
  const navigate = useNavigate()
  const toast = useToast()
  const [editing, setEditing] = useState(false)
  const [coverOpen, setCoverOpen] = useState(false)
  const [trashOpen, setTrashOpen] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  const bookTitle = source?.title

  // Layout sets the generic title on mount/route change and runs after this effect, so the
  // book title is applied on the next tick; the previous title is restored on unmount.
  useEffect(() => {
    if (!bookTitle) return
    let previous: string | null = null
    const timer = window.setTimeout(() => {
      previous = document.title
      document.title = `${bookTitle} · Akademik Not`
    }, 0)
    return () => {
      window.clearTimeout(timer)
      if (previous !== null) document.title = previous
    }
  }, [bookTitle])

  if (source === undefined) {
    return (
      <Page width="wide">
        <Skeleton height={220} />
      </Page>
    )
  }
  if (source === null) {
    return (
      <Page width="narrow">
        <EmptyState
          icon={LibraryIcon}
          title="Kaynak bulunamadı"
          text="Bu kaynak silinmiş ya da bağlantı hatalı olabilir."
          action={<ButtonLink to="/sources" variant="primary">Kitaplığa dön</ButtonLink>}
        />
      </Page>
    )
  }

  const s = source
  const trashed = !!s.deletedAt

  async function moveToTrash(withNotes: boolean) {
    setTrashOpen(false)
    try {
      await trashSource(s.id, { withNotes })
    } catch {
      toast.error('Kaynak çöp kutusuna taşınamadı.')
      return
    }
    toast.info(`“${s.title}” çöp kutusuna taşındı.`, {
      action: {
        label: 'Geri al',
        onClick: () => {
          void restoreSource(s.id).then(() => toast.success('Kaynak geri yüklendi.'))
        },
      },
    })
    navigate('/sources')
  }

  async function copyNotes() {
    const citation = formatCitation(s, readCitationStyle(), { lang: citationLang(s) }).text
    const md = buildNotesMarkdown({ title: s.title, subtitle: s.subtitle, authors: s.authors, citation, notes: notes ?? [], exportedAt: new Date() })
    if (await copyText(md)) toast.success('Notlar Markdown olarak panoya kopyalandı.')
    else toast.error('Panoya kopyalanamadı.')
  }

  const byline = s.authors.join(', ')
  const imprint = [s.publisher, s.year].filter(Boolean).join(' · ')

  return (
    <Page width="wide">
      <Breadcrumbs items={[{ label: 'Kitaplık', to: '/sources' }]} />
      <header className={styles.hero}>
        <div className={styles.heroCover}>
          <SourceCover source={s} size="xl" decorative />
        </div>
        <div className={styles.heroBody}>
          <Badge tone="accent">{SOURCE_TYPE_LABELS[s.type]}</Badge>
          <h1 className={styles.heroTitle} title={s.title}>{s.title}</h1>
          {s.subtitle && <p className={styles.heroSubtitle}>{s.subtitle}</p>}
          {byline && <p className={styles.heroAuthor}>{byline}</p>}
          {imprint && <p className={styles.heroImprint}>{imprint}</p>}
          {s.totalPages ? (
            <div className={styles.heroProgress}>
              <ProgressBar
                value={Math.min(s.currentPage ?? 0, s.totalPages)}
                max={s.totalPages}
                label={`${s.title} okuma ilerlemesi`}
                size="sm"
              />
              <span className={styles.heroProgressText}>
                {s.currentPage ? `Sayfa ${Math.min(s.currentPage, s.totalPages)} / ${s.totalPages}` : `${s.totalPages} sayfa`}
              </span>
            </div>
          ) : null}
          <div className={styles.heroStatus}>
            <ReadingStatusButton source={s} disabled={trashed} />
            {!trashed && <ReadingSessionControl source={s} />}
          </div>
          {!trashed && (
            <div className={styles.heroActions}>
              {s.pdfFileId && (
                <ButtonLink to={`/pdf/${s.pdfFileId}`} variant="primary" size="lg" icon={<FileTextIcon size={18} />}>
                  PDF’i aç
                </ButtonLink>
              )}
              <Button
                variant={s.pdfFileId ? 'secondary' : 'primary'}
                size="lg"
                icon={<PlusIcon size={18} />}
                onClick={() => composer.open({ sourceId: s.id, pageStart: s.currentPage, kind: 'quote' })}
              >
                Not
              </Button>
              <DropdownMenu
                label="Diğer işlemler"
                items={[
                  { label: 'Düzenle', icon: <EditIcon size={16} />, onSelect: () => setEditing(true) },
                  {
                    label: s.favorite ? 'Favorilerden çıkar' : 'Favorilere ekle',
                    icon: <StarIcon size={16} />,
                    onSelect: () => void toggleFavorite(s.id),
                  },
                  { label: 'Puan ver', icon: <StarIcon size={16} />, onSelect: () => setRatingOpen(true) },
                  { label: 'Dışa aktar', icon: <DownloadIcon size={16} />, onSelect: () => setExportOpen(true) },
                  { label: 'Notları kopyala', icon: <CopyIcon size={16} />, disabled: !notes?.length, onSelect: () => void copyNotes() },
                  { label: 'Kapak değiştir', onSelect: () => setCoverOpen(true) },
                  { type: 'separator' },
                  { label: 'Çöp kutusuna taşı', icon: <TrashIcon size={16} />, danger: true, onSelect: () => setTrashOpen(true) },
                ]}
              />
            </div>
          )}
        </div>
      </header>

      {trashed && (
        <div className={styles.banner} role="status">
          <p className={styles.bannerText}>Bu kaynak çöp kutusunda.</p>
          <Button
            variant="primary"
            icon={<UndoIcon size={16} />}
            onClick={async () => {
              await restoreSource(s.id)
              toast.success('Kaynak geri yüklendi.')
            }}
          >
            Geri yükle
          </Button>
        </div>
      )}

      {s.pdfFileId && !trashed && <PdfIndexNotice fileId={s.pdfFileId} />}

      <div className={styles.detailGrid}>
        <div className={styles.detailNotes}>
          <SourceNotesSection source={s} readOnly={trashed} />
          {s.pdfFileId && !trashed && <BookHighlights sourceId={s.id} pdfFileId={s.pdfFileId} title={s.title} />}
        </div>
        <div className={styles.detailInfo}>
          <BookInfoSection source={s} />
        </div>
      </div>

      <SourceFormDialog key={`edit-${editing}`} open={editing} source={s} onClose={() => setEditing(false)} />
      <ExportDialog open={exportOpen} onClose={() => setExportOpen(false)} scope={{ kind: 'source', sourceId: s.id }} />
      <Dialog open={ratingOpen} onClose={() => setRatingOpen(false)} title="Puan ver" size="sm">
        <div className={styles.ratingDialog}>
          <RatingStars
            value={s.rating ?? 0}
            size={36}
            onChange={(v) => {
              void updateSource(s.id, { rating: v || undefined })
              setRatingOpen(false)
            }}
          />
        </div>
      </Dialog>
      <CoverDialog source={s} open={coverOpen} onClose={() => setCoverOpen(false)} />
      <TrashSourceDialog
        open={trashOpen}
        title={s.title}
        noteCount={notes?.length ?? 0}
        onClose={() => setTrashOpen(false)}
        onChoose={(withNotes) => void moveToTrash(withNotes)}
      />
    </Page>
  )
}
