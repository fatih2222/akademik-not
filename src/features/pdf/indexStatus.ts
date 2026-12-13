export interface PdfIndexStatus {
  indexedPages: number
  pageCount: number
  /** True when (nearly) no page has a text layer: most likely a scanned PDF. */
  scannedLikely: boolean
  /**
   * A scan whose text recognition stopped half way (some pages OCR'd, others still empty): reading
   * keeps offering "Metni tanı" so the run can be resumed after a stop or a reload.
   */
  ocrIncomplete?: boolean
}

/** A page with fewer trimmed characters than this counts as "no text". */
export const MIN_TEXT_CHARS = 16

/**
 * Pure status computation. `textLengths` are the trimmed text lengths of the indexed pages.
 * A PDF is "scanned likely" once enough pages were indexed (all of a short document, or 10) and
 * >= 90% of them are empty. Cover pages alone never trigger it.
 */
export function computeIndexStatus(pageCount: number, textLengths: readonly number[]): PdfIndexStatus {
  const indexedPages = textLengths.length
  const needed = Math.min(pageCount > 0 ? pageCount : 10, 10)
  const empty = textLengths.filter((n) => n < MIN_TEXT_CHARS).length
  const scannedLikely = indexedPages > 0 && indexedPages >= needed && empty / indexedPages >= 0.9
  return { indexedPages, pageCount, scannedLikely }
}
