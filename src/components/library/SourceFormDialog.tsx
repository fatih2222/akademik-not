import { useToast, Dialog } from '../ui'
import type { Source } from '../../data'
import { SourceForm } from '../SourceForm'
import { createSourceFromForm, updateSourceFromForm } from './sourceActions'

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
  return (
    <Dialog open={open} onClose={onClose} size="lg" title={source ? 'Kaynağı düzenle' : 'Yeni kaynak ekle'}>
      <SourceForm
        initial={source}
        startWithLookup={startWithLookup}
        submitLabel={source ? 'Değişiklikleri kaydet' : 'Kaynağı ekle'}
        onCancel={onClose}
        onSubmit={async (values, cover) => {
          if (source) {
            await updateSourceFromForm(source, values, cover)
            toast.success('Kaynak güncellendi.')
            onSaved?.(source)
          } else {
            const created = await createSourceFromForm(values, cover)
            toast.success('Kaynak kitaplığa eklendi.')
            onSaved?.(created)
          }
          onClose()
        }}
      />
    </Dialog>
  )
}
