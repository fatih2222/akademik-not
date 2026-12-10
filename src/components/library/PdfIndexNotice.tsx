import { useEffect, useState } from 'react'
import { getPdfIndexStatus, indexPdfText, subscribePdfIndexProgress, type PdfIndexStatus } from '../../features/pdf'
import { Button } from '../ui'
import styles from './SourceDetail.module.css'

/** Index state of a PDF source: progress, scanned-PDF hint, resume button. Renders nothing when fine. */
export function PdfIndexNotice({ fileId }: { fileId: string }) {
  const [status, setStatus] = useState<PdfIndexStatus | null>(null)
  const [live, setLive] = useState<{ indexed: number; total: number } | null>(null)

  useEffect(() => {
    let cancelled = false
    const refresh = () =>
      void getPdfIndexStatus(fileId)
        .then((s) => !cancelled && setStatus(s))
        .catch(() => undefined)
    refresh()
    const off = subscribePdfIndexProgress((p) => {
      if (p.fileId !== fileId) return
      if (p.done) {
        setLive(null)
        refresh()
      } else setLive({ indexed: p.indexedPages, total: p.pageCount })
    })
    return () => {
      cancelled = true
      off()
    }
  }, [fileId])

  if (live) {
    return (
      <p className={styles.indexNote} role="status">
        Metin dizinleniyor: {live.indexed}/{live.total} sayfa. Arama dizin tamamlanınca bu dosyayı kapsayacak.
      </p>
    )
  }
  if (!status) return null
  if (status.scannedLikely) {
    return (
      <p className={styles.indexNote} role="status">
        Bu PDF taranmış görünüyor; metin araması yapılamaz. Alıntıları sayfa numarasıyla elle not alabilirsiniz.
      </p>
    )
  }
  if (status.pageCount > 0 && status.indexedPages < status.pageCount) {
    return (
      <p className={styles.indexNote} role="status">
        Metin dizini eksik ({status.indexedPages}/{status.pageCount} sayfa); arama bu dosyanın bir bölümünü kapsamayabilir.{' '}
        <Button size="sm" onClick={() => void indexPdfText(fileId)}>
          Dizinlemeyi sürdür
        </Button>
      </p>
    )
  }
  return null
}
