import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ShelfDialog } from '../components/notes/ShelfDialog'
import { useShelfCounts } from '../components/notes/noteData'
import {
  Button,
  DropdownMenu,
  EditIcon,
  EmptyState,
  Grid,
  Page,
  PageHeader,
  PlusIcon,
  ShelfIcon,
  Skeleton,
  TrashIcon,
  useConfirm,
  useToast,
  type MenuItem,
} from '../components/ui'
import { createCollection, deleteCollection, updateCollection, useCollections, type Collection } from '../data'
import styles from './CollectionsPage.module.css'

export function CollectionsPage() {
  const collections = useCollections()
  const counts = useShelfCounts(collections)
  const toast = useToast()
  const confirm = useConfirm()
  const [dialog, setDialog] = useState<{ mode: 'create' } | { mode: 'edit'; shelf: Collection } | null>(null)

  const editing = dialog?.mode === 'edit' ? dialog.shelf : null
  const takenNames = (collections ?? []).filter((c) => c.id !== editing?.id).map((c) => c.name)

  async function remove(c: Collection) {
    const ok = await confirm({
      title: `“${c.name}” rafı silinsin mi?`,
      message: 'Raf silinir; içindeki not ve kaynaklar silinmez, yalnızca raftan çıkarılır.',
      confirmLabel: 'Rafı sil',
      tone: 'danger',
    })
    if (!ok) return
    try {
      await deleteCollection(c.id)
      toast.success('Raf silindi.')
    } catch {
      toast.error('Raf silinemedi.')
    }
  }

  return (
    <Page width="wide">
      <PageHeader
        title="Raflar"
        subtitle="Notlarınızı ve kaynaklarınızı konulara göre gruplayın."
        actions={
          <Button variant="primary" icon={<PlusIcon size={18} />} onClick={() => setDialog({ mode: 'create' })}>
            Yeni raf
          </Button>
        }
      />

      {collections === undefined ? (
        <Grid minItemWidth={240}>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} height={132} />
          ))}
        </Grid>
      ) : collections.length === 0 ? (
        <EmptyState
          icon={ShelfIcon}
          title="Henüz raf yok"
          text="Raflar, notlarınızı ve kitaplarınızı konulara göre düzenlemenizi sağlar."
          action={
            <Button variant="primary" icon={<PlusIcon size={18} />} onClick={() => setDialog({ mode: 'create' })}>
              İlk rafı oluştur
            </Button>
          }
        />
      ) : (
        <Grid minItemWidth={250} as="ul">
          {collections.map((c) => {
            const n = counts?.get(c.id)
            const items: MenuItem[] = [
              { label: 'Düzenle', icon: <EditIcon size={16} />, onSelect: () => setDialog({ mode: 'edit', shelf: c }) },
              { type: 'separator' },
              { label: 'Sil', icon: <TrashIcon size={16} />, danger: true, onSelect: () => void remove(c) },
            ]
            return (
              <li key={c.id} className={styles.item}>
                <Link to={`/collections/${c.id}`} className={styles.card} style={{ '--shelf': c.color } as React.CSSProperties}>
                  <span className={styles.name}>{c.name}</span>
                  <span className={styles.counts}>
                    {n ? (
                      <>
                        <span>{n.notes} not</span>
                        <span aria-hidden="true">·</span>
                        <span>{n.sources} kaynak</span>
                      </>
                    ) : (
                      <span>&nbsp;</span>
                    )}
                  </span>
                </Link>
                <div className={styles.menu}>
                  <DropdownMenu label={`${c.name} rafı işlemleri`} items={items} />
                </div>
              </li>
            )
          })}
        </Grid>
      )}

      <ShelfDialog
        open={dialog !== null}
        mode={dialog?.mode ?? 'create'}
        initial={editing ? { name: editing.name, color: editing.color } : undefined}
        takenNames={takenNames}
        onClose={() => setDialog(null)}
        onSubmit={async (v) => {
          if (editing) {
            await updateCollection(editing.id, v)
            toast.success('Raf güncellendi.')
          } else {
            await createCollection(v)
            toast.success('Raf oluşturuldu.')
          }
          setDialog(null)
        }}
      />
    </Page>
  )
}
