import { Button, Dialog } from '../ui'

interface Props {
  open: boolean
  title: string
  noteCount: number
  onClose: () => void
  onChoose: (withNotes: boolean) => void
}

/** Explicit three-way choice when trashing a source (replaces chained confirms). */
export function TrashSourceDialog({ open, title, noteCount, onClose, onChoose }: Props) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      alert
      size="sm"
      title="Kaynak çöp kutusuna taşınsın mı?"
      description={
        noteCount > 0
          ? `“${title}” kaynağına bağlı ${noteCount} not var. Notları da çöp kutusuna taşıyabilir ya da kaynaksız olarak saklayabilirsiniz. Çöp kutusundaki öğeleri 30 gün içinde geri yükleyebilirsiniz.`
          : `“${title}” çöp kutusuna taşınacak. 30 gün içinde geri yükleyebilirsiniz.`
      }
      footer={
        <>
          <Button variant="ghost" onClick={onClose} data-autofocus>
            Vazgeç
          </Button>
          {noteCount > 0 && (
            <Button onClick={() => onChoose(false)}>Yalnızca kaynağı taşı</Button>
          )}
          <Button variant="danger" onClick={() => onChoose(true)}>
            {noteCount > 0 ? `Kaynağı ve ${noteCount} notu taşı` : 'Çöp kutusuna taşı'}
          </Button>
        </>
      }
    />
  )
}
