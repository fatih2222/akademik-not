export interface PageParse {
  value: number | undefined
  error?: string
}

/** Strict page-number parsing: empty => undefined, digits only, >= 1. */
export function parsePage(input: string): PageParse {
  const t = input.trim()
  if (t === '') return { value: undefined }
  if (!/^\d+$/.test(t)) return { value: undefined, error: 'Yalnızca rakam girin.' }
  const n = Number.parseInt(t, 10)
  if (n < 1 || !Number.isSafeInteger(n)) return { value: undefined, error: 'Sayfa numarası 1 veya daha büyük olmalıdır.' }
  return { value: n }
}

export interface PageRangeResult {
  start: PageParse
  end: PageParse
  /** Values that are safe to store (invalid parts are `undefined` and flagged in the matching error). */
  ok: boolean
}

export function validatePageRange(startInput: string, endInput: string): PageRangeResult {
  const start = parsePage(startInput)
  let end = parsePage(endInput)
  if (!start.error && !end.error && start.value != null && end.value != null && end.value < start.value) {
    end = { value: undefined, error: 'Bitiş sayfası başlangıçtan küçük olamaz.' }
  }
  return { start, end, ok: !start.error && !end.error }
}

export const PAGE_RANGE_EXAMPLE = 'Örnek: 12 ya da 12–18'

export interface PageRangeParse {
  start: number | undefined
  end: number | undefined
  error?: string
}

/**
 * Single-field page parsing: "12", "12-18", "12–18", "12 - 18", "s. 12–18", "ss. 3-5".
 * Empty => no pages. An end before the start is an error, never silently swapped.
 */
export function parsePageRange(input: string): PageRangeParse {
  const t = input.trim().replace(/^(?:sf|ss|s|p|pp)\.?\s*/i, '')
  if (t === '') return { start: undefined, end: undefined }
  const m = /^(\d+)\s*(?:[-–—]\s*(\d+))?$/.exec(t)
  if (!m) return { start: undefined, end: undefined, error: PAGE_RANGE_EXAMPLE }
  const start = Number.parseInt(m[1], 10)
  const end = m[2] === undefined ? undefined : Number.parseInt(m[2], 10)
  if (start < 1 || !Number.isSafeInteger(start) || (end !== undefined && !Number.isSafeInteger(end))) {
    return { start: undefined, end: undefined, error: PAGE_RANGE_EXAMPLE }
  }
  if (end !== undefined && end < start) return { start: undefined, end: undefined, error: 'Bitiş başlangıçtan küçük olamaz. ' + PAGE_RANGE_EXAMPLE }
  return { start, end: end === start ? undefined : end }
}

/** "12" or "12–18" (empty when there is no start). */
export function formatPageRange(start: number | undefined, end: number | undefined): string {
  if (start == null) return ''
  return end != null && end !== start ? `${start}–${end}` : String(start)
}
