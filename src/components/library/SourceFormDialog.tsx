import { useState } from 'react'
import { useToast, Dialog, UploadIcon } from '../ui'
import type { Source } from '../../data'
import { SourceForm } from '../SourceForm'
import { attachPdfToSource } from './attachPdf'
import { createSourceFromForm, updateSourceFromForm } from './sourceActions'
import styles from './SourceFormDialog.module.css'

interface Props {
  open: boolean
  onClose: () => void
  /** Existing source to edit; omit to create. */
  source?: Source
  startWithLookup?: boolean
  onSaved?: (source: Source) => void
}

/** Add / edit source in a modal dialog. */
export function SourceFormDialog({ open, onClose, source, startWithLookup, onSaved }: Props) {
  const toast = useToast()
  const [pdf, setPdf] = useState<File | null>(null)
  const [dragOver, setDragOver] = useState(false)
  const close = () => {
    setPdf(null)
    onClose()
  }
  return (
    <Dialog open={open} onClose={close} size="lg" title={source ? 'Kaynağı düzenle' : 'Yeni kaynak ekle'}>
      {!source && (
        <div className={styles.drop}>
          <div className={styles.dropTitle}>PDF ekle (isteğe bağlı)</div>
          <label
            className={`${styles.zone} ${dragOver ? styles.zoneOver : ''} ${pdf ? styles.zoneFilled : ''}`}
            onDragOver={(e) => {
              e.preventDefault()
              setDragOver(true)
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault()
              setDragOver(false)
              const f = e.dataTransfer.files?.[0]
              if (f && (f.type === 'application/pdf' || /\.pdf$/i.test(f.name))) setPdf(f)
            }}
          >
            <input
              type="file"
              accept="application/pdf,.pdf"
              aria-label="PDF ekle"
              className={styles.native}
              onChange={(e) => setPdf(e.target.files?.[0] ?? null)}
            />
            <UploadIcon size={24} aria-hidden="true" />
            <span className={styles.zoneText}>{pdf ? pdf.name : 'PDF seçin veya buraya bırakın'}</span>
            <span className={styles.zoneSub}>
              {pdf ? `${(pdf.size / 1048576).toFixed(1)} MB · değiştirmek için dokunun` : 'Seçerseniz kitapla birlikte kaydedilir ve okunabilir.'}
            </span>
          </label>
        </div>
      )}
      <SourceForm
        initial={source}
        startWithLookup={startWithLookup}
        submitLabel={source ? 'Değişiklikleri kaydet' : 'Kaynağı ekle'}
        onCancel={close}
        onSubmit={async (values, cover) => {
          if (source) {
            await updateSourceFromForm(source, values, cover)
            toast.success('Kaynak güncellendi.')
            onSaved?.(source)
          } else {
            const created = await createSourceFromForm(values, cover)
            if (pdf) {
              try {
                await attachPdfToSource(created.id, pdf)
              } catch {
                toast.error('PDF eklenemedi; kaynak PDF olmadan kaydedildi.')
              }
            }
            setPdf(null)
            toast.success('Kaynak kitaplığa eklendi.')
            onSaved?.(created)
          }
          close()
        }}
      />
    </Dialog>
  )
}
