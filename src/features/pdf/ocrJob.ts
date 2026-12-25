// Background text recognition of scanned PDF pages. One job at a time, one page at a time, low priority:
// each page is rendered at a modest size, recognised, stored in `pdfPageTexts` and released before the
// next one starts, so a long scanned book never grows memory.
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { db, hasRealText, normalizeOcrWords, pagesNeedingOcr, savePageOcr } from '../../data'
import { joinTextItems } from './text'

export interface OcrState {
  fileId: string | null
  running: boolean
  /** Pages handled in this run (recognised or skipped) / pages queued in this run. */
  done: number
  total: number
  error: 'network' | 'failed' | null
}

export interface OcrPageEvent {
  fileId: string
  page: number
}

type Listener = (state: OcrState, finished?: OcrPageEvent) => void

const IDLE: OcrState = { fileId: null, running: false, done: 0, total: 0, error: null }
let state: OcrState = IDLE
const listeners = new Set<Listener>()

interface Job {
  fileId: string
  doc: PDFDocumentProxy
  ctrl: AbortController
  queue: number[]
  /** Pages already queued or handled in this run. */
  seen: Set<number>
}
let job: Job | null = null
let waiting: (() => void) | null = null

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

function publish(next: Partial<OcrState>, finished?: OcrPageEvent) {
  state = { ...state, ...next }
  for (const l of listeners) l(state, finished)
}

export function getOcrState(): OcrState {
  return state
}

/** Subscribe to OCR progress and finished pages. Returns an unsubscribe function. */
export function subscribeOcr(listener: Listener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function isOcrRunning(fileId: string): boolean {
  return state.running && state.fileId === fileId
}

/** Stop after the current page; finished pages stay stored and a later run resumes with the rest. */
export function cancelOcr(): void {
  waiting = null
  job?.ctrl.abort()
}

function zero(c: HTMLCanvasElement) {
  c.width = 0
  c.height = 0
}

async function recognizeOne(j: Job, p: number): Promise<void> {
  const id = `${j.fileId}:${p}`
  const row = await db.pdfPageTexts.get(id)
  if (row?.ocr || hasRealText(row)) return
  const page = await j.doc.getPage(p).catch(() => null)
  if (!page) return
  let first: HTMLCanvasElement | null = null
  let grey: HTMLCanvasElement | null = null
  try {
    if (!row) {
      // Not indexed yet: a page that has a text layer needs no recognition.
      const content = await page.getTextContent()
      if (hasRealText({ text: joinTextItems(content.items as { str?: string; hasEOL?: boolean }[]) })) return
    }
    const [{ ocrRenderScale }, { preprocess }, { recognizePageCanvas }] = await Promise.all([
      import('../ocr/ocrWords'),
      import('../ocr/imageUtils'),
      import('../ocr/pageOcr'),
    ])
    const base = page.getViewport({ scale: 1 })
    const viewport = page.getViewport({ scale: ocrRenderScale(base.width, base.height) })
    first = document.createElement('canvas')
    first.width = Math.max(1, Math.floor(viewport.width))
    first.height = Math.max(1, Math.floor(viewport.height))
    const ctx = first.getContext('2d')
    if (!ctx) throw new Error('canvas')
    await page.render({ canvas: first, canvasContext: ctx, viewport }).promise
    grey = preprocess(first, null)
    zero(first)
    first = null
    const w = grey.width
    const h = grey.height
    const result = await recognizePageCanvas(grey)
    await savePageOcr(j.fileId, p, result.text, normalizeOcrWords(result.words, w, h))
  } finally {
    if (first) zero(first)
    if (grey) zero(grey)
    page.cleanup()
  }
}

async function run(j: Job): Promise<void> {
  try {
    while (j.queue.length > 0 && !j.ctrl.signal.aborted) {
      const p = j.queue.shift()!
      await recognizeOne(j, p)
      publish({ done: state.done + 1 }, { fileId: j.fileId, page: p })
      await pause(120)
    }
  } catch (err) {
    if (!j.ctrl.signal.aborted) {
      console.error('OCR failed', err)
      publish({ error: navigator.onLine ? 'failed' : 'network' })
    }
  } finally {
    const { closePageOcr } = await import('../ocr/pageOcr')
    closePageOcr()
    if (job === j) {
      job = null
      publish({ running: false })
      const next = waiting
      waiting = null
      next?.()
    } else {
      publish({ running: false })
    }
  }
}

function start(fileId: string, doc: PDFDocumentProxy, pages: number[]): void {
  const j: Job = { fileId, doc, ctrl: new AbortController(), queue: [...pages], seen: new Set(pages) }
  job = j
  state = { fileId, running: true, done: 0, total: pages.length, error: null }
  publish({})
  void run(j)
}

/** Recognise one page now (jumps ahead of a running book job of the same file). */
export function ocrPage(fileId: string, doc: PDFDocumentProxy, page: number): void {
  if (job?.ctrl.signal.aborted) {
    waiting = () => ocrPage(fileId, doc, page)
    return
  }
  if (job) {
    if (job.fileId !== fileId) return
    job.queue = job.queue.filter((p) => p !== page)
    job.queue.unshift(page)
    if (!job.seen.has(page)) {
      job.seen.add(page)
      publish({ total: state.total + 1 })
    }
    return
  }
  start(fileId, doc, [page])
}

/** Recognise every page without a text layer, starting at `fromPage`; resumable (finished pages are skipped). */
export async function ocrBook(fileId: string, doc: PDFDocumentProxy, fromPage = 1): Promise<void> {
  if (job?.ctrl.signal.aborted) {
    waiting = () => void ocrBook(fileId, doc, fromPage)
    return
  }
  if (job && job.fileId !== fileId) return
  const rows = await db.pdfPageTexts.where('fileId').equals(fileId).toArray()
  const need = pagesNeedingOcr(doc.numPages, new Map(rows.map((r) => [r.page, r])))
  const ordered = [...need.filter((p) => p >= fromPage), ...need.filter((p) => p < fromPage)]
  if (job) {
    const fresh = ordered.filter((p) => !job!.seen.has(p))
    for (const p of fresh) job.seen.add(p)
    job.queue.push(...fresh)
    publish({ total: state.total + fresh.length })
    return
  }
  if (ordered.length === 0) return
  start(fileId, doc, ordered)
}
