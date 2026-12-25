import type { PDFDocumentProxy } from 'pdfjs-dist'
import { db, putIndexedTexts } from '../../data'
import type { PdfPageText } from '../../data'
import { pagesNeedingOcr } from '../../data/pdfOcr'
import { computeIndexStatus, type PdfIndexStatus } from './indexStatus'
import { joinTextItems } from './text'

const yieldToUi = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

export interface PdfIndexProgress {
  fileId: string
  /** Pages with extracted text so far (including pages indexed earlier). */
  indexedPages: number
  pageCount: number
  done: boolean
}

export interface IndexPdfTextOptions {
  onProgress?: (progress: PdfIndexProgress) => void
  /** Reuse an already opened document (it is NOT destroyed). */
  doc?: PDFDocumentProxy
  /** Stops after the current page; the next call resumes with the missing pages. */
  signal?: AbortSignal
}

type Listener = (p: PdfIndexProgress) => void
const globalListeners = new Set<Listener>()
const fileListeners = new Map<string, Set<Listener>>()
const inflight = new Map<string, Promise<void>>()
/** Jobs run strictly one after another (each decodes a whole PDF in memory). */
let queue: Promise<void> = Promise.resolve()

/** Subscribe to progress of every indexing job. Returns an unsubscribe function. */
export function subscribePdfIndexProgress(listener: Listener): () => void {
  globalListeners.add(listener)
  return () => {
    globalListeners.delete(listener)
  }
}

function emit(p: PdfIndexProgress) {
  for (const l of globalListeners) l(p)
  for (const l of fileListeners.get(p.fileId) ?? []) l(p)
}

/** Whether a job for this file is queued or running. */
export function isPdfIndexing(fileId: string): boolean {
  return inflight.has(fileId)
}

async function runIndex(fileId: string, options: IndexPdfTextOptions): Promise<void> {
  if (options.signal?.aborted) return
  let loadingTask: { destroy: () => Promise<void> } | null = null
  try {
    const file = await db.pdfFiles.get(fileId)
    if (!file) return
    let doc = options.doc
    if (!doc) {
      const { openPdfBlob } = await import('./pdfjs')
      const task = await openPdfBlob(file.blob)
      loadingTask = task
      doc = await task.promise
    }
    const numPages = doc.numPages
    if (file.pageCount !== numPages) await db.pdfFiles.update(fileId, { pageCount: numPages })

    const existing = new Set((await db.pdfPageTexts.where('fileId').equals(fileId).primaryKeys()) as string[])
    let indexed = 0
    for (let p = 1; p <= numPages; p++) if (existing.has(`${fileId}:${p}`)) indexed++
    emit({ fileId, indexedPages: indexed, pageCount: numPages, done: indexed >= numPages })
    if (indexed >= numPages) return

    let batch: PdfPageText[] = []
    const flush = async () => {
      if (batch.length === 0) return
      await putIndexedTexts(batch)
      indexed += batch.length
      batch = []
      emit({ fileId, indexedPages: indexed, pageCount: numPages, done: indexed >= numPages })
    }
    for (let p = 1; p <= numPages; p++) {
      if (options.signal?.aborted) break
      const id = `${fileId}:${p}`
      if (existing.has(id)) continue
      try {
        const page = await doc.getPage(p)
        const content = await page.getTextContent()
        batch.push({ id, fileId, page: p, text: joinTextItems(content.items as { str?: string; hasEOL?: boolean }[]) })
        page.cleanup()
      } catch (err) {
        if (options.signal?.aborted) break
        console.error('PDF page skipped', p, err)
        continue
      }
      if (batch.length >= 5) await flush()
      await yieldToUi()
    }
    await flush()
    if (!options.signal?.aborted && indexed < numPages) emit({ fileId, indexedPages: indexed, pageCount: numPages, done: true })
  } catch (err) {
    if (!options.signal?.aborted) console.error('indexPdfText failed', err)
  } finally {
    try {
      await loadingTask?.destroy()
    } catch {
      /* ignore */
    }
  }
}

/**
 * Extract the text of every page of a stored PDF into `db.pdfPageTexts` (for search) and record
 * `pageCount`. Resumable and idempotent: only missing pages are processed, so it can be called again
 * (e.g. whenever the viewer opens). Jobs are serialized; a second call for the same file joins the
 * running job. Never rejects.
 */
export function indexPdfText(fileId: string, options: IndexPdfTextOptions = {}): Promise<void> {
  if (options.onProgress) {
    let set = fileListeners.get(fileId)
    if (!set) fileListeners.set(fileId, (set = new Set()))
    set.add(options.onProgress)
  }
  const running = inflight.get(fileId)
  if (running) return running
  const job = queue.then(() => runIndex(fileId, options))
  queue = job.catch(() => undefined)
  const tracked = job.finally(() => {
    inflight.delete(fileId)
    fileListeners.delete(fileId)
  })
  inflight.set(fileId, tracked)
  return tracked
}

/**
 * Index state of a stored PDF: how many pages have text, the page count and whether the file
 * looks scanned (no text layer -> in-document search impossible).
 */
export async function getPdfIndexStatus(fileId: string): Promise<PdfIndexStatus> {
  const file = await db.pdfFiles.get(fileId)
  const rows = await db.pdfPageTexts.where('fileId').equals(fileId).toArray()
  const status = computeIndexStatus(
    file?.pageCount ?? 0,
    rows.map((r) => r.text.trim().length),
  )
  if (status.scannedLikely) return status
  // Recognised pages carry text now, which hides the scan; judge by the pages that had none of their own.
  const ocrRows = rows.filter((r) => r.ocr)
  if (ocrRows.length === 0) return status
  const own = computeIndexStatus(
    file?.pageCount ?? 0,
    rows.map((r) => (r.ocr ? 0 : r.text.trim().length)),
  )
  const todo = pagesNeedingOcr(file?.pageCount ?? 0, new Map(rows.map((r) => [r.page, r])))
  const incomplete = own.scannedLikely && todo.length > 0
  return incomplete ? { ...status, ocrIncomplete: true } : status
}
