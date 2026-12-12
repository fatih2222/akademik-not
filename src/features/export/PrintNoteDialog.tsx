import { useState } from 'react'
import { Button, Checkbox, DownloadIcon, Dialog, useToast } from '../../components/ui'

export interface PrintNoteDialogProps {
  open: boolean
  onClose: () => void
  noteId: string
}

/** Asks whether the sub-notes go into the PDF too (shown only for notes that have sub-notes). */
export function PrintNoteDialog({ open, onClose, noteId }: PrintNoteDialogProps) {
  const toast = useToast()
  const [includeChildren, setIncludeChildren] = useState(true)
  const [busy, setBusy] = useState(false)

  async function go() {
    setBusy(true)
    try {
      // Lazy: keeps the print renderer out of the main bundle.
      const { printNote } = await import('./printNote')
      await printNote(noteId, { includeChildren })
      onClose()
    } catch {
      toast.error('Yazdırma ekranı açılamadı. Lütfen tekrar deneyin.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="PDF olarak kaydet"
      dismissable={!busy}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            İptal
          </Button>
          <Button variant="primary" icon={<DownloadIcon size={18} />} loading={busy} onClick={() => void go()}>
            PDF olarak kaydet
          </Button>
        </>
      }
    >
      <Checkbox label="Alt notları da ekle" checked={includeChildren} onChange={(e) => setIncludeChildren(e.target.checked)} />
    </Dialog>
  )
}
