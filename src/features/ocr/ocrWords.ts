/** Pure helpers for recognising whole PDF pages. */

/** Page images for recognition stay under this many pixels (a 160-page book must not strain a tablet). */
export const OCR_MAX_PIXELS = 2_500_000
/** Never magnify a small page beyond this (tiny pages would otherwise be rendered huge). */
export const OCR_MAX_SCALE = 3

/** pdf.js viewport scale that renders a `w` x `h` page into at most OCR_MAX_PIXELS. */
export function ocrRenderScale(w: number, h: number): number {
  if (!(w > 0) || !(h > 0)) return 1
  return Math.min(OCR_MAX_SCALE, Math.sqrt(OCR_MAX_PIXELS / (w * h)))
}

export interface RawWord {
  text: string
  x0: number
  y0: number
  x1: number
  y1: number
}

interface BlockLike {
  paragraphs?: { lines?: { words?: { text: string; bbox: { x0: number; y0: number; x1: number; y1: number } }[] }[] }[]
}

/** Flatten tesseract blocks -> paragraphs -> lines -> words in reading order. */
export function wordsFromBlocks(blocks: readonly BlockLike[] | null | undefined): RawWord[] {
  const out: RawWord[] = []
  for (const b of blocks ?? [])
    for (const p of b.paragraphs ?? [])
      for (const l of p.lines ?? [])
        for (const w of l.words ?? []) out.push({ text: w.text, x0: w.bbox.x0, y0: w.bbox.y0, x1: w.bbox.x1, y1: w.bbox.y1 })
  return out
}
