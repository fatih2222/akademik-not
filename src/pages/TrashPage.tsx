import { useMemo } from 'react'
import { daysLeft, formatDate } from '../components/notes/dates'
import { RestoreIcon } from '../components/notes/icons'
import { SourceCover } from '../components/notes/SourceMini'
import { snippet } from '../lib/format'
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Icon,
  InfoIcon,
  NotesIcon,
  Page,
  PageHeader,
  Section,
  Skeleton,
  TrashIcon,
  useConfirm,
  useToast,
} from '../components/ui'
import {
  NOTE_KIND_LABELS,
  SOURCE_TYPE_LABELS,
  TRASH_RETENTION_MS,
  emptyTrash,
  purgeNote,
  purgeSource,
  restoreNote,
  restoreSource,
  useTrash,
  type Note,
  type Source,
} from '../data'
import styles from './TrashPage.module.css'

function remaining(deletedAt: number | null | undefined): string {
  const d = daysLeft(deletedAt ?? 0, TRASH_RETENTION_MS)
  return d <= 0 ? 'Yakında silinecek' : d === 1 ? 'Silinmesine 1 gün kaldı' : `Silinmesine ${d} gün kaldı`
}

export function TrashPage() {
  const trash = useTrash()
  const toast = useToast()
  const confirm = useConfirm()

  // Notes trashed together with a source are shown under that source.
  const { looseNotes, withSource } = useMemo(() => {
    const byOwner = new Map<string, Note[]>()
    const loose: Note[] = []
    const sourceIds = new Set((trash?.sources ?? []).map((s) => s.id))
    for (const n of trash?.notes ?? []) {
      if (n.trashedWithSourceId && sourceIds.has(n.trashedWithSourceId)) {
        byOwner.set(n.trashedWithSourceId, [...(byOwner.get(n.trashedWithSourceId) ?? []), n])
      } else loose.push(n)
    }
    return { looseNotes: loose, withSource: byOwner }
  }, [trash])

  const total = (trash?.notes.length ?? 0) + (trash?.sources.length ?? 0)

  async function restoreN(n: Note) {
    try {
      await restoreNote(n.id)
      toast.success('Not geri yüklendi.')
    } catch {
      toast.error('İşlem tamamlanamadı; yeniden deneyin.')
    }
  }
  async function restoreS(s: Source) {
    try {
      await restoreSource(s.id)
      toast.success('Kaynak geri yüklendi.')
    } catch {
      toast.error('İşlem tamamlanamadı; yeniden deneyin.')
    }
  }
  async function purgeN(n: Note) {
    const ok = await confirm({
      title: 'Not kalıcı olarak silinsin mi?',
      message: `“${n.title.trim() || 'Başlıksız not'}” kalıcı olarak silinecek. Bu işlem geri alınamaz.`,
      confirmLabel: 'Kalıcı olarak sil',
      tone: 'danger',
    })
    if (!ok) return
    try {
      await purgeNote(n.id)
      toast.success('Not kalıcı olarak silindi.')
    } catch {
      toast.error('İşlem tamamlanamadı; yeniden deneyin.')
    }
  }
  async function purgeS(s: Source) {
    const count = withSource.get(s.id)?.length ?? 0
    const ok = await confirm({
      title: 'Kaynak kalıcı olarak silinsin mi?',
      message: `“${s.title}” kaynağı${s.pdfFileId ? ', PDF dosyası' : ''}${count ? ` ve birlikte silinen ${count} not` : ''} kalıcı olarak silinecek. Bu işlem geri alınamaz.`,
      confirmLabel: 'Kalıcı olarak sil',
      tone: 'danger',
    })
    if (!ok) return
    try {
      await purgeSource(s.id)
      toast.success('Kaynak kalıcı olarak silindi.')
    } catch {
      toast.error('İşlem tamamlanamadı; yeniden deneyin.')
    }
  }
  async function empty() {
    const ok = await confirm({
      title: 'Çöp kutusu boşaltılsın mı?',
      message: `Çöp kutusundaki ${total} öğe kalıcı olarak silinecek. Bu işlem geri alınamaz.`,
      confirmLabel: 'Çöp kutusunu boşalt',
      tone: 'danger',
    })
    if (!ok) return
    try {
      const r = await emptyTrash()
      toast.success(`Çöp kutusu boşaltıldı (${r.notes + r.sources} öğe).`)
    } catch {
      toast.error('İşlem tamamlanamadı; yeniden deneyin.')
    }
  }

  return (
    <Page>
      <PageHeader
        title="Çöp Kutusu"
        subtitle="Silinen notlar ve kaynaklar 30 gün sonra otomatik olarak silinir."
        actions={
          <Button variant="danger" icon={<TrashIcon size={18} />} disabled={total === 0} onClick={() => void empty()}>
            Çöp kutusunu boşalt
          </Button>
        }
      />

      {trash === undefined ? (
        <Skeleton height={120} />
      ) : total === 0 ? (
        <EmptyState
          icon={TrashIcon}
          title="Çöp kutusu boş"
          text="Sildiğiniz notlar ve kaynaklar burada 30 gün saklanır; bu süre içinde geri yükleyebilirsiniz."
        />
      ) : (
        <>
          {trash.sources.length > 0 && (
            <Section title={`Kaynaklar (${trash.sources.length})`}>
              <ul className={styles.list}>
                {trash.sources.map((s) => {
                  const notes = withSource.get(s.id) ?? []
                  return (
                    <li key={s.id}>
                      <Card padding="sm" className={styles.item}>
                        <div className={styles.row}>
                          <SourceCover source={s} size={44} />
                          <div className={styles.text}>
                            <span className={styles.title}>{s.title}</span>
                            <span className={styles.meta}>
                              <Badge size="sm">{SOURCE_TYPE_LABELS[s.type]}</Badge>
                              {s.authors.length > 0 && <span>{s.authors.join(', ')}</span>}
                              <span>Silinme: {formatDate(s.deletedAt ?? 0)}</span>
                              <span className={styles.left}>{remaining(s.deletedAt)}</span>
                            </span>
                          </div>
                          <div className={styles.actions}>
                            <Button size="sm" icon={<RestoreIcon size={16} />} onClick={() => void restoreS(s)}>
                              Geri yükle
                            </Button>
                            <Button size="sm" variant="danger" onClick={() => void purgeS(s)}>
                              Kalıcı olarak sil
                            </Button>
                          </div>
                        </div>
                        {notes.length > 0 && (
                          <ul className={styles.nested} aria-label={`${s.title} ile silinen notlar`}>
                            {notes.map((n) => (
                              <li key={n.id}>
                                <Icon icon={NotesIcon} size={14} className={styles.nestedIcon} />
                                <span className={styles.nestedTitle}>{n.title.trim() || snippet(n.plainText, 60) || 'Başlıksız not'}</span>
                              </li>
                            ))}
                            <li className={styles.nestedHint}>Bu notlar kaynakla birlikte geri yüklenir.</li>
                          </ul>
                        )}
                      </Card>
                    </li>
                  )
                })}
              </ul>
            </Section>
          )}

          {looseNotes.length > 0 && (
            <Section title={`Notlar (${looseNotes.length})`}>
              <ul className={styles.list}>
                {looseNotes.map((n) => (
                  <li key={n.id}>
                    <Card padding="sm" className={styles.item}>
                      <div className={styles.row}>
                        <div className={styles.text}>
                          <span className={styles.title}>{n.title.trim() || 'Başlıksız not'}</span>
                          {n.plainText.trim() && <span className={styles.excerpt}>{snippet(n.plainText, 140)}</span>}
                          <span className={styles.meta}>
                            <Badge size="sm">{NOTE_KIND_LABELS[n.kind]}</Badge>
                            <span>Silinme: {formatDate(n.deletedAt ?? 0)}</span>
                            <span className={styles.left}>{remaining(n.deletedAt)}</span>
                          </span>
                        </div>
                        <div className={styles.actions}>
                          <Button size="sm" icon={<RestoreIcon size={16} />} onClick={() => void restoreN(n)}>
                            Geri yükle
                          </Button>
                          <Button size="sm" variant="danger" onClick={() => void purgeN(n)}>
                            Kalıcı olarak sil
                          </Button>
                        </div>
                      </div>
                    </Card>
                  </li>
                ))}
              </ul>
            </Section>
          )}

          <p className={styles.note}>
            <Icon icon={InfoIcon} size={16} />
            Öğeler çöp kutusuna taşındıktan 30 gün sonra otomatik olarak kalıcı silinir.
          </p>
        </>
      )}
    </Page>
  )
}
