import { useState } from 'react'
import { removeCover, setCover, sourceCoverColor, useCoverUrl, type Source } from '../../data'
import { Button, Dialog, useToast } from '../ui'
import { CoverPicker } from './CoverPicker'
import { resizeImageToJpeg } from './imageResize'

/** Change or remove the cover of an existing source; changes are saved immediately. */
export function CoverDialog({ source, open, onClose }: { source: Source; open: boolean; onClose: () => void }) {
  const toast = useToast()
  const url = useCoverUrl(source.hasCover ? source.id : undefined)
  const [busy, setBusy] = useState(false)

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="sm"
      title="Kapağı değiştir"
      footer={
        <Button variant="primary" onClick={onClose}>
          Tamam
        </Button>
      }
    >
      <CoverPicker
        title={source.title}
        authors={source.authors}
        color={sourceCoverColor(source)}
        imageUrl={url}
        busy={busy}
        onPick={async (file) => {
          setBusy(true)
          try {
            await setCover(source.id, await resizeImageToJpeg(file, 600))
            toast.success('Kapak güncellendi.')
          } catch {
            toast.error('Kapak kaydedilemedi. Farklı bir görsel deneyin.')
          } finally {
            setBusy(false)
          }
        }}
        onRemove={async () => {
          await removeCover(source.id)
          toast.info('Kapak kaldırıldı.')
        }}
      />
    </Dialog>
  )
}
