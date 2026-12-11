import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useCollections } from '../../data'
import { TagInput } from '../TagInput'
import { Button, Chip, Dialog } from '../ui'
import styles from './BulkDialogs.module.css'

interface ShelfProps {
  open: boolean
  count: number
  onClose: () => void
  onPick: (collectionId: string) => void | Promise<void>
}

/** Choose a shelf to add the selected notes to. */
export function ShelfPickerDialog({ open, count, onClose, onPick }: ShelfProps) {
  const collections = useCollections()
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Rafa ekle"
      description={`Seçili ${count} not bir rafa eklenecek.`}
      size="sm"
      footer={
        <Button variant="ghost" onClick={onClose}>
          Vazgeç
        </Button>
      }
    >
      {collections === undefined ? null : collections.length === 0 ? (
        <p className={styles.hint}>
          Henüz raf yok. <Link to="/collections">Önce bir raf oluşturun</Link>.
        </p>
      ) : (
        <div className={styles.chips}>
          {collections.map((c) => (
            <Chip key={c.id} color={c.color} onClick={() => void onPick(c.id)}>
              {c.name}
            </Chip>
          ))}
        </div>
      )}
    </Dialog>
  )
}

interface TagProps {
  open: boolean
  count: number
  onClose: () => void
  onSubmit: (tags: string[]) => void | Promise<void>
}

/** Choose tags to add to the selected notes. */
export function TagPickerDialog({ open, count, onClose, onSubmit }: TagProps) {
  return open ? <TagForm count={count} onClose={onClose} onSubmit={onSubmit} /> : null
}

function TagForm({ count, onClose, onSubmit }: Omit<TagProps, 'open'>) {
  const [tags, setTags] = useState<string[]>([])
  return (
    <Dialog
      open
      onClose={onClose}
      title="Etiket ekle"
      description={`Seçili ${count} nota eklenecek etiketleri yazın. Birden fazla etiket için Enter veya virgül kullanın.`}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Vazgeç
          </Button>
          <Button variant="primary" disabled={tags.length === 0} onClick={() => void onSubmit(tags)}>
            Etiketle
          </Button>
        </>
      }
    >
      <TagInput value={tags} onChange={setTags} aria-label="Eklenecek etiketler" autoFocus />
    </Dialog>
  )
}
