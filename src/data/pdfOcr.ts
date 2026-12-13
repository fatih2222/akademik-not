// Text recognised from scanned PDF pages. It lives in `pdfPageTexts` (so book search, in-reader search and
// global search find it) with `ocr: true` and the word boxes for the selectable text layer.
import { db } from './db'
import type { OcrWord, PdfPageText } from './types'

/** A page whose text has fewer trimmed characters than this counts as "no text layer" (same as the index status). */
const MIN_REAL_TEXT = 16

const round4 = (n: number) => Math.round(n * 10_000) / 10_000
const clamp01 = (n: number) => Math.min(1, Math.max(0, n))

/** Pixel boxes -> fractions of the image, dropping empty words and degenerate boxes. */
export function normalizeOcrWords(
  words: readonly { text: string; x0: number; y0: number; x1: number; y1: number }[],
  imageWidth: number,
  imageHeight: number,
): OcrWord[] {
  if (!(imageWidth > 0) || !(imageHeight > 0)) return []
  const out: OcrWord[] = []
  for (const w of words) {
    const t = w.text.trim()
    if (!t) continue
    const x = clamp01(w.x0 / imageWidth)
    const y = clamp01(w.y0 / imageHeight)
    const right = clamp01(w.x1 / imageWidth)
    const bottom = clamp01(w.y1 / imageHeight)
    if (right - x <= 0 || bottom - y <= 0) continue
    out.push({ t, x: round4(x), y: round4(y), w: round4(right - x), h: round4(bottom - y) })
  }
  return out
}

/** Whether a stored row is a real text layer (so OCR must never replace it). */
export function hasRealText(row: Pick<PdfPageText, 'text' | 'ocr'> | undefined): boolean {
  return !!row && !row.ocr && row.text.trim().length >= MIN_REAL_TEXT
}

/**
 * Store the recognised text of one page. A page that has a real text layer is left alone (returns
 * false). An empty result is stored too (marked OCR) so a blank page is not recognised again.
 */
export async function savePageOcr(fileId: string, page: number, text: string, words: OcrWord[]): Promise<boolean> {
  const id = `${fileId}:${page}`
  const existing = await db.pdfPageTexts.get(id)
  if (hasRealText(existing)) return false
  await db.pdfPageTexts.put({ id, fileId, page, text: text.trim(), ocr: true, ocrWords: words })
  return true
}

/** Word boxes of an OCR'd page, or undefined when the page has none. */
export async function getPageOcrWords(fileId: string, page: number): Promise<OcrWord[] | undefined> {
  const row = await db.pdfPageTexts.get(`${fileId}:${page}`)
  return row?.ocr && row.ocrWords && row.ocrWords.length > 0 ? row.ocrWords : undefined
}

/** Pages of a file that already hold OCR text. */
export async function listOcrPages(fileId: string): Promise<Set<number>> {
  const rows = await db.pdfPageTexts.where('fileId').equals(fileId).toArray()
  return new Set(rows.filter((r) => r.ocr).map((r) => r.page))
}

/**
 * Store freshly extracted (text layer) page texts without ever overwriting an OCR row: indexing and
 * recognition can run at the same time.
 */
export async function putIndexedTexts(rows: PdfPageText[]): Promise<void> {
  if (rows.length === 0) return
  await db.transaction('rw', db.pdfPageTexts, async () => {
    const current = await db.pdfPageTexts.bulkGet(rows.map((r) => r.id))
    await db.pdfPageTexts.bulkPut(rows.filter((_, i) => !current[i]?.ocr))
  })
}

/**
 * Pages that may still need recognition: no stored row (unknown yet) or a stored row without real text
 * that is not OCR'd already. `rows` maps page -> stored row.
 */
export function pagesNeedingOcr(numPages: number, rows: ReadonlyMap<number, Pick<PdfPageText, 'text' | 'ocr'>>): number[] {
  const out: number[] = []
  for (let p = 1; p <= numPages; p++) {
    const row = rows.get(p)
    if (row?.ocr || hasRealText(row)) continue
    out.push(p)
  }
  return out
}
