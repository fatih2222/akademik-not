import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ExportDialog } from '../features/export'
import { CitationCard } from '../components/library/CitationCard'
import { CoverDialog } from '../components/library/CoverDialog'
import { PdfIndexNotice } from '../components/library/PdfIndexNotice'
import { ReadingProgressCard } from '../components/library/ReadingProgressCard'
import { SourceCover } from '../components/library/SourceCover'
import { SourceFormDialog } from '../components/library/SourceFormDialog'
import { SourceNotesSection } from '../components/library/SourceNotesSection'
import { TrashSourceDialog } from '../components/library/TrashSourceDialog'
import {
  Badge,
  ButtonLink,
  Button,
  Chip,
  DownloadIcon,
  DropdownMenu,
  EditIcon,
  EmptyState,
  FileTextIcon,
  IconButton,
  LibraryIcon,
  Page,
  PageHeader,
  RatingStars,
  Skeleton,
  SplitPane,
  StarIcon,
  TrashIcon,
  UndoIcon,
  useToast,
} from '../components/ui'
import {
  SOURCE_TYPE_LABELS,
  READING_STATUS_LABELS,
  restoreSource,
  sourceStatus,
  toggleFavorite,
  trashSource,
  updateSource,
  useNotesBySource,
  useSource,
} from '../data'
import { STATUS_TONES } from '../components/library/format'
import styles from '../components/library/SourceDetail.module.css'

export function SourceDetailPage() {
  const { id } = useParams()
  const source = useSource(id)
  const notes = useNotesBySource(id)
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
  const status = sourceStatus(s)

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

  const byline = s.authors.join(', ')
  const imprint = [s.publisher, s.year].filter(Boolean).join(' · ')

  return (
    <Page width="wide">
      <PageHeader
        breadcrumbs={[{ label: 'Kitaplık', to: '/sources' }, { label: s.title }]}
        leading={<SourceCover source={s} size="lg" />}
        title={s.title}
        subtitle={s.subtitle}
        meta={
          <div className={styles.headMeta}>
            {byline && <p className={styles.headLine}>{byline}</p>}
            {imprint && <p className={styles.headLine}>{imprint}</p>}
            <div className={styles.badgeRow}>
              <Badge tone="accent">{SOURCE_TYPE_LABELS[s.type]}</Badge>
              <Badge tone={STATUS_TONES[status]}>{READING_STATUS_LABELS[status]}</Badge>
              {s.tags.map((t) => (
                <Chip key={t} tag size="sm" to={`/tags/${encodeURIComponent(t)}`}>
                  {t}
                </Chip>
              ))}
            </div>
            <div className={styles.badgeRow}>
              <RatingStars
                value={s.rating ?? 0}
                label="Puan"
                onChange={trashed ? undefined : (v) => void updateSource(s.id, { rating: v || undefined })}
              />
              <IconButton
                label={s.favorite ? 'Favorilerden çıkar' : 'Favorilere ekle'}
                pressed={!!s.favorite}
                disabled={trashed}
                icon={<StarIcon size={20} fill={s.favorite ? 'currentColor' : 'none'} />}
                onClick={() => void toggleFavorite(s.id)}
              />
            </div>
          </div>
        }
        actions={
          <>
            {s.pdfFileId && !trashed && (
              <ButtonLink to={`/pdf/${s.pdfFileId}`} variant="primary" icon={<FileTextIcon size={18} />}>
                PDF’i aç
              </ButtonLink>
            )}
            {!trashed && (
              <>
                <Button icon={<EditIcon size={18} />} onClick={() => setEditing(true)}>
                  Düzenle
                </Button>
                <Button icon={<DownloadIcon size={18} />} onClick={() => setExportOpen(true)}>
                  Dışa aktar
                </Button>
                <DropdownMenu
                  label="Kaynak işlemleri"
                  items={[
                    { label: 'Düzenle', icon: <EditIcon size={16} />, onSelect: () => setEditing(true) },
                    { label: 'Kapak değiştir', onSelect: () => setCoverOpen(true) },
                    { type: 'separator' },
                    { label: 'Çöp kutusuna taşı', icon: <TrashIcon size={16} />, danger: true, onSelect: () => setTrashOpen(true) },
                  ]}
                />
              </>
            )}
          </>
        }
      />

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

      <SplitPane
        endWidth={380}
        start={<SourceNotesSection source={s} />}
        end={
          <div className={styles.side}>
            <ReadingProgressCard source={s} />
            <CitationCard source={s} />
          </div>
        }
      />

      <SourceFormDialog key={`edit-${editing}`} open={editing} source={s} onClose={() => setEditing(false)} />
      <ExportDialog open={exportOpen} onClose={() => setExportOpen(false)} scope={{ kind: 'source', sourceId: s.id }} />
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
