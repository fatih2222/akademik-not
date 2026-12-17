import { useState } from 'react'
import { useToast, Dialog, Field } from '../ui'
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
  const close = () => {
    setPdf(null)
    onClose()
  }
  return (
    <Dialog open={open} onClose={close} size="lg" title={source ? 'Kaynağı düzenle' : 'Yeni kaynak ekle'}>
      {!source && (
        <div className={styles.drop}>
        <Field label="PDF ekle (isteğe bağlı)" hint="Seçerseniz kitapla birlikte kaydedilir ve okunabilir.">
          <input
            type="file"
            accept="application/pdf,.pdf"
            aria-label="PDF ekle"
            onChange={(e) => setPdf(e.target.files?.[0] ?? null)}
          />
        </Field>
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
