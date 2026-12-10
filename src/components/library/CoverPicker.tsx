import { useRef } from 'react'
import { BookCover, Button, TrashIcon, UploadIcon } from '../ui'
import styles from './CoverPicker.module.css'

interface Props {
  title: string
  authors: string[]
  color?: string
  /** Current image (stored or pending); null shows the generated cover. */
  imageUrl: string | null
  busy?: boolean
  onPick: (file: File) => void
  onRemove: () => void
}

/** Cover preview with "choose file", "take photo" (camera on tablets) and "remove". */
export function CoverPicker({ title, authors, color, imageUrl, busy, onPick, onRemove }: Props) {
  const fileRef = useRef<HTMLInputElement>(null)
  const cameraRef = useRef<HTMLInputElement>(null)

  function handle(files: FileList | null) {
    const f = files?.[0]
    if (f) onPick(f)
    if (fileRef.current) fileRef.current.value = ''
    if (cameraRef.current) cameraRef.current.value = ''
  }

  return (
    <div className={styles.wrap}>
      <BookCover title={title || 'Başlıksız'} authors={authors} color={color} imageUrl={imageUrl ?? undefined} size={112} />
      <div className={styles.actions}>
        <Button size="sm" icon={<UploadIcon size={16} />} loading={busy} onClick={() => fileRef.current?.click()}>
          Görsel seç
        </Button>
        <Button size="sm" disabled={busy} onClick={() => cameraRef.current?.click()}>
          Fotoğraf çek
        </Button>
        {imageUrl && (
          <Button size="sm" variant="ghost" icon={<TrashIcon size={16} />} disabled={busy} onClick={onRemove}>
            Kapağı kaldır
          </Button>
        )}
        <p className={styles.hint}>Görsel en fazla 600 piksele küçültülür.</p>
      </div>
      <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => handle(e.target.files)} />
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => handle(e.target.files)} />
    </div>
  )
}
