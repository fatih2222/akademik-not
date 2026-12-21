import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useNoteComposer } from '../components/compose'
import type { SourceRef } from '../components/notes/NoteGroupList'
import { NoteTree } from '../components/notes/NoteTree'
import { toNoteLike } from '../components/notes/noteData'
import { ShelfDialog } from '../components/notes/ShelfDialog'
import { SourceCover } from '../components/notes/SourceMini'
import { ExportDialog } from '../features/export'
import {
  Button,
  DownloadIcon,
  EditIcon,
  EmptyState,
  Grid,
  Page,
  PageHeader,
  PlusIcon,
  Section,
  ShelfIcon,
  Skeleton,
  TrashIcon,
  useConfirm,
  useToast,
} from '../components/ui'
import {
  SOURCE_TYPE_LABELS,
  deleteCollection,
  updateCollection,
  useCollection,
  useCollections,
  useNotesByCollection,
  useSources,
  useSourcesFiltered,
} from '../data'
import styles from './CollectionDetailPage.module.css'

export function CollectionDetailPage() {
  const { id } = useParams()
  const collection = useCollection(id)
  const collections = useCollections()
  const notes = useNotesByCollection(id)
  const sources = useSourcesFiltered(id ? { collectionId: id, sort: 'title' } : {})
  const allSources = useSources()
  const sourceRefs = useMemo(() => new Map<string, SourceRef>((allSources ?? []).map((s) => [s.id, s])), [allSources])
  const noteRows = useMemo(() => notes?.map(toNoteLike), [notes])
  const navigate = useNavigate()
  const composer = useNoteComposer()
  const toast = useToast()
  const confirm = useConfirm()
  const [editing, setEditing] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)

  if (collection === undefined) {
    return (
      <Page>
        <Skeleton height={48} width="50%" />
      </Page>
    )
  }
  if (collection === null) {
    return (
      <Page>
        <EmptyState
          icon={ShelfIcon}
          title="Raf bulunamadı"
          text="Bu raf silinmiş olabilir."
          action={
            <Button variant="primary" onClick={() => navigate('/collections')}>
              Raflara dön
            </Button>
          }
        />
      </Page>
    )
  }
  const col = collection

  async function remove() {
    const ok = await confirm({
      title: `“${col.name}” rafı silinsin mi?`,
      message: 'Raf silinir; içindeki not ve kaynaklar silinmez, yalnızca raftan çıkarılır.',
      confirmLabel: 'Rafı sil',
      tone: 'danger',
    })
    if (!ok) return
    try {
      await deleteCollection(col.id)
      toast.success('Raf silindi.')
      navigate('/collections', { replace: true })
    } catch {
      toast.error('Raf silinemedi.')
    }
  }

  const noteCount = notes?.length
  const sourceCount = sources?.length

  return (
    <Page width="wide">
      <PageHeader
        breadcrumbs={[{ label: 'Raflar', to: '/collections' }, { label: col.name }]}
        leading={<span className={styles.dot} style={{ background: col.color }} aria-hidden="true" />}
        title={col.name}
        subtitle={
          noteCount !== undefined && sourceCount !== undefined ? `${sourceCount} kaynak · ${noteCount} not` : undefined
        }
        actions={
          <>
            <Button icon={<EditIcon size={18} />} onClick={() => setEditing(true)}>
              Düzenle
            </Button>
            <Button icon={<DownloadIcon size={18} />} onClick={() => setExportOpen(true)}>
              Dışa aktar
            </Button>
            <Button variant="danger" icon={<TrashIcon size={18} />} onClick={() => void remove()}>
              Rafı sil
            </Button>
            <Button
              variant="primary"
              icon={<PlusIcon size={18} />}
              onClick={() => composer.open({ collectionIds: [col.id] })}
            >
              Not ekle
            </Button>
          </>
        }
      />

      {sources !== undefined && sources.length > 0 && (
        <Section title="Kitaplar ve kaynaklar">
          {
            <Grid minItemWidth={130} as="ul" gap="lg">
              {sources.map((s) => (
                <li key={s.id}>
                  <Link to={`/sources/${s.id}`} className={styles.book}>
                    <SourceCover
                      source={s}
                      size="md"
                      kind={s.type === 'book' ? undefined : SOURCE_TYPE_LABELS[s.type]}
                    />
                    <span className={styles.bookTitle}>{s.title}</span>
                    {s.authors.length > 0 && <span className={styles.bookAuthor}>{s.authors.join(', ')}</span>}
                  </Link>
                </li>
              ))}
            </Grid>
          }
        </Section>
      )}

      <Section title="Notlar">
        {noteRows === undefined ? (
          <Skeleton height={96} />
        ) : noteRows.length === 0 ? (
          <EmptyState icon={ShelfIcon} title="Bu rafta henüz not yok." compact />
        ) : (
          <NoteTree notes={noteRows} sources={sourceRefs} />
        )}
      </Section>

      <ExportDialog
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        scope={{ kind: 'collection', collectionId: col.id }}
      />

      <ShelfDialog
        open={editing}
        mode="edit"
        initial={{ name: col.name, color: col.color }}
        takenNames={(collections ?? []).filter((c) => c.id !== col.id).map((c) => c.name)}
        onClose={() => setEditing(false)}
        onSubmit={async (v) => {
          await updateCollection(col.id, v)
          toast.success('Raf güncellendi.')
          setEditing(false)
        }}
      />
    </Page>
  )
}
