import { db } from '../../data'
import type { PdfPageText } from '../../data'
import { joinTextItems } from './text'

const yieldToUi = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

/**
 * Extract the text of every page of a stored PDF into `db.pdfPageTexts` (for
 * search) and record `pageCount`. Idempotent: does nothing if all pages are
 * already indexed. Never throws (fire-and-forget).
 */
export async function indexPdfText(fileId: string): Promise<void> {
  let loadingTask: { destroy: () => Promise<void> } | null = null
  try {
    const file = await db.pdfFiles.get(fileId)
    if (!file) return
    const { pdfjs } = await import('./pdfjs')
    const task = pdfjs.getDocument({ data: new Uint8Array(await file.blob.arrayBuffer()) })
    loadingTask = task
    const doc = await task.promise
    const numPages = doc.numPages
    if (file.pageCount !== numPages) await db.pdfFiles.update(fileId, { pageCount: numPages })

    const existing = new Set(
      (await db.pdfPageTexts.where('fileId').equals(fileId).primaryKeys()) as string[],
    )
    if (existing.size >= numPages && Array.from({ length: numPages }, (_, i) => `${fileId}:${i + 1}`).every((id) => existing.has(id))) {
      return
    }

    let batch: PdfPageText[] = []
    for (let p = 1; p <= numPages; p++) {
      const id = `${fileId}:${p}`
      if (!existing.has(id)) {
        const page = await doc.getPage(p)
        const content = await page.getTextContent()
        batch.push({ id, fileId, page: p, text: joinTextItems(content.items as { str?: string; hasEOL?: boolean }[]) })
        page.cleanup()
      }
      if (batch.length >= 10 || (p === numPages && batch.length > 0)) {
        await db.pdfPageTexts.bulkPut(batch)
        batch = []
      }
      await yieldToUi()
    }
  } catch (err) {
    console.error('indexPdfText failed', err)
  } finally {
    try {
      await loadingTask?.destroy()
    } catch {
      /* ignore */
    }
  }
}
