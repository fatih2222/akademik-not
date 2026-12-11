import { useEffect, useRef, useState } from 'react'
import { Button, Dialog, SegmentedControl, useToast } from '../ui'
import { canvasToPng, QUOTE_CARD_STYLES, renderQuoteCard, type QuoteCardStyleId } from './quoteCard'
import styles from './QuoteCardDialog.module.css'

export interface QuoteCardDialogProps {
  open: boolean
  onClose: () => void
  text: string
  bookTitle?: string
  authors?: string[]
  page?: number
}

const STYLE_OPTIONS = QUOTE_CARD_STYLES.map((s) => ({ value: s.id, label: s.label }))

/** Preview + share/download of a quote card rendered on a 1080x1350 canvas. */
export function QuoteCardDialog({ open, onClose, text, bookTitle, authors, page }: QuoteCardDialogProps) {
  const toast = useToast()
  // Kept in a ref so the render effect does not re-run when the toast API object changes identity.
  const toastRef = useRef(toast)
  useEffect(() => {
    toastRef.current = toast
  })
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [style, setStyle] = useState<QuoteCardStyleId>('paper')
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  // Primitive key so the effect does not re-run on every parent render (new array identity).
  const authorsKey = (authors ?? []).join('|')
  const hasText = text.trim().length > 0

  useEffect(() => {
    const canvas = canvasRef.current
    if (!open || !canvas) return
    let cancelled = false
    setReady(false)
    renderQuoteCard(
      canvas,
      { text, bookTitle, authors: authorsKey ? authorsKey.split('|') : [], page },
      style,
    ).then(
      () => {
        if (!cancelled) setReady(true)
      },
      () => {
        if (!cancelled) toastRef.current.error('Alıntı kartı çizilemedi.')
      },
    )
    return () => {
      cancelled = true
    }
  }, [open, style, text, bookTitle, authorsKey, page])

  async function getPng(): Promise<Blob | null> {
    const canvas = canvasRef.current
    if (!canvas || !ready) return null
    return canvasToPng(canvas)
  }

  async function share() {
    setBusy(true)
    try {
      const blob = await getPng()
      if (!blob) return
      const file = new File([blob], 'alinti-karti.png', { type: 'image/png' })
      if (typeof navigator.share !== 'function' || !navigator.canShare?.({ files: [file] })) {
        toast.info('Bu cihaz dosya paylaşımını desteklemiyor. "İndir" ile kaydedebilirsiniz.')
        return
      }
      await navigator.share({ files: [file], title: 'Alıntı kartı' })
    } catch (e) {
      // Cancelling the share sheet is not an error.
      if (!(e instanceof DOMException && e.name === 'AbortError')) toast.error('Paylaşılamadı.')
    } finally {
      setBusy(false)
    }
  }

  async function download() {
    setBusy(true)
    try {
      const blob = await getPng()
      if (!blob) return
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `alinti-karti-${Date.now()}.png`
      document.body.append(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      toast.success('Alıntı kartı indirildi.')
    } catch {
      toast.error('Kart indirilemedi.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Alıntı kartı"
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={() => void download()} disabled={!ready || busy || !hasText}>
            İndir
          </Button>
          <Button variant="primary" onClick={() => void share()} disabled={!ready || busy || !hasText}>
            Paylaş
          </Button>
        </>
      }
    >
      {hasText ? (
        <div className={styles.body}>
          <SegmentedControl
            aria-label="Kart stili"
            options={STYLE_OPTIONS}
            value={style}
            onChange={setStyle}
            block
          />
          <canvas
            ref={canvasRef}
            className={styles.canvas}
            data-ready={ready}
            role="img"
            aria-label="Alıntı kartı önizlemesi"
          />
        </div>
      ) : (
        <p className={styles.empty}>Kart için alıntı metni gerekli. Notta metin yazıp tekrar deneyin.</p>
      )}
    </Dialog>
  )
}
