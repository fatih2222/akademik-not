import { useCallback, useState } from 'react'
import { addPdf, db, updateSource } from '../../data'
import { getPdfIndexStatus, indexPdfText, readPdfTitle } from '../../features/pdf'
import { useConfirm, useToast } from '../ui'

/** Pure: does the file head look like a PDF (a "%PDF-" marker within the first KB)? */
export function looksLikePdf(head: string): boolean {
  return head.includes('%PDF-')
}

export function describeUploadError(err: unknown): string {
  const name = err instanceof Error ? err.name : ''
  if (name === 'QuotaExceededError' || /quota/i.test(String(err))) return 'depolama alanı yetersiz'
  return 'dosya kaydedilemedi'
}

interface Options {
  /** Called with the source id when exactly one file was added. */
  onSingleAdded?: (sourceId: string) => void
}

/** Multi-file PDF upload with validation, duplicate detection, quota check and indexing via the pdf feature. */
export function usePdfUpload({ onSingleAdded }: Options = {}) {
  const toast = useToast()
  const confirm = useConfirm()
  const [busy, setBusy] = useState(false)

  const upload = useCallback(
    async (files: File[]) => {
      if (files.length === 0) return
      setBusy(true)
      const added: string[] = []
      const failed: string[] = []
      try {
        for (const file of files) {
          try {
            const isPdfName = /\.pdf$/i.test(file.name) || file.type === 'application/pdf'
            const head = isPdfName ? await file.slice(0, 1024).text() : ''
            if (!isPdfName || !looksLikePdf(head)) {
              failed.push(`${file.name} (geçerli bir PDF değil)`)
              continue
            }
            const dup = await db.pdfFiles.where('name').equals(file.name).filter((f) => f.size === file.size).first()
            if (dup) {
              const keep = await confirm({
                title: 'Bu dosya zaten yüklenmiş görünüyor',
                message: `“${file.name}” aynı ada ve boyuta sahip bir dosya olarak kitaplığınızda mevcut. Yine de ikinci bir kopya eklensin mi?`,
                confirmLabel: 'Yine de ekle',
                cancelLabel: 'Atla',
              })
              if (!keep) continue
            }
            const est = await navigator.storage?.estimate?.().catch(() => undefined)
            if (est?.quota != null && est.usage != null && est.quota - est.usage < file.size * 1.1) {
              failed.push(`${file.name} (depolama alanı yetersiz)`)
              continue
            }
            const { source, pdfFile } = await addPdf(file)
            added.push(source.id) // the source exists from here on: never report it as failed
            const title = await readPdfTitle(file).catch(() => '')
            if (title && title !== source.title) await updateSource(source.id, { title }).catch(() => undefined)
            const label = title || source.title
            toast.info(`“${label}” için metin dizinleniyor…`, { duration: 2500, key: `pdf-index-${pdfFile.id}` })
            // The pdf feature serializes jobs and never rejects; inspect the result afterwards.
            void indexPdfText(pdfFile.id)
              .then(() => getPdfIndexStatus(pdfFile.id))
              .then((st) => {
                if (st.pageCount === 0) {
                  toast.error(`“${label}” açılamadı; parola korumalı ya da bozuk olabilir.`, { key: `pdf-index-${pdfFile.id}` })
                } else if (st.scannedLikely) {
                  toast.info(`“${label}” taranmış bir PDF; içinde arama yapılamaz.`, { duration: 4000, key: `pdf-index-${pdfFile.id}` })
                } else if (st.pageCount > 0 && st.indexedPages < st.pageCount) {
                  toast.error(`“${label}” tam dizinlenemedi (${st.indexedPages}/${st.pageCount}). Kaynak sayfasından sürdürebilirsiniz.`, { key: `pdf-index-${pdfFile.id}` })
                } else {
                  toast.success(`“${label}” metin aramasına hazır.`, { key: `pdf-index-${pdfFile.id}` })
                }
              })
              .catch(() => undefined)
          } catch (err) {
            failed.push(`${file.name} (${describeUploadError(err)})`)
          }
        }
      } finally {
        setBusy(false)
      }
      if (failed.length > 0) {
        const head = added.length > 0 ? `${added.length} PDF yüklendi, ${failed.length} başarısız: ` : 'Yüklenemedi: '
        toast.error(`${head}${failed.join('; ')}`, { duration: 9000 })
      } else if (added.length > 1) {
        toast.success(`${added.length} PDF kitaplığa eklendi.`)
      }
      if (added.length === 1 && failed.length === 0) onSingleAdded?.(added[0])
    },
    [confirm, toast, onSingleAdded],
  )

  return { busy, upload }
}
