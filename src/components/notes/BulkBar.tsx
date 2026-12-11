import { Button, TagIcon, TrashIcon } from '../ui'
import { ShelfAddIcon } from './icons'
import styles from './BulkBar.module.css'

interface Props {
  count: number
  total: number
  onSelectAll: () => void
  onClear: () => void
  onShelf: () => void
  onTag: () => void
  onTrash: () => void
  onDone: () => void
}

/** Sticky action bar of the multi-select mode. */
export function BulkBar({ count, total, onSelectAll, onClear, onShelf, onTag, onTrash, onDone }: Props) {
  const none = count === 0
  return (
    <div className={styles.bar} role="region" aria-label="Toplu işlemler">
      <div className={styles.info} aria-live="polite">
        <strong>{count}</strong> not seçildi
        {count < total ? (
          <button type="button" className={styles.link} onClick={onSelectAll}>
            Tümünü seç ({total})
          </button>
        ) : (
          <button type="button" className={styles.link} onClick={onClear}>
            Seçimi temizle
          </button>
        )}
      </div>
      <div className={styles.actions}>
        <Button icon={<ShelfAddIcon size={18} />} disabled={none} onClick={onShelf}>
          Rafa ekle
        </Button>
        <Button icon={<TagIcon size={18} />} disabled={none} onClick={onTag}>
          Etiket ekle
        </Button>
        <Button variant="danger" icon={<TrashIcon size={18} />} disabled={none} onClick={onTrash}>
          Çöp kutusuna taşı
        </Button>
        <Button variant="ghost" onClick={onDone}>
          Vazgeç
        </Button>
      </div>
    </div>
  )
}
