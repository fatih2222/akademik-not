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
