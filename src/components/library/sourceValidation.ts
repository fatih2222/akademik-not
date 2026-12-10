import { normalizeIsbn } from '../../features/bookLookup'

/** '' -> undefined, valid integer string -> number, anything else -> null (invalid). */
export function parseOptionalInt(value: string): number | undefined | null {
  const t = value.trim()
  if (!t) return undefined
  if (!/^\d+$/.test(t)) return null
  return Number.parseInt(t, 10)
}

export interface SourceDraft {
  title: string
  year: string
  originalYear: string
  totalPages: string
  currentPage: string
  isbn: string
  url: string
  pages: string
}

export type SourceErrors = Partial<Record<keyof SourceDraft, string>>

/** Validates the raw (string) values of the source form. Empty object = valid. */
export function validateSourceDraft(d: SourceDraft, thisYear = new Date().getFullYear()): SourceErrors {
  const errors: SourceErrors = {}
  if (!d.title.trim()) errors.title = 'Başlık gereklidir.'

  for (const key of ['year', 'originalYear'] as const) {
    const n = parseOptionalInt(d[key])
    if (n === null || (n !== undefined && (n < 1 || n > thisYear + 1))) {
      errors[key] = `1 ile ${thisYear + 1} arasında bir yıl girin.`
    }
  }

  const total = parseOptionalInt(d.totalPages)
  const current = parseOptionalInt(d.currentPage)
  if (total === null || total === 0) errors.totalPages = 'Toplam sayfa pozitif bir tam sayı olmalıdır.'
  if (current === null) errors.currentPage = 'Sayfa numarası tam sayı olmalıdır.'
  else if (typeof total === 'number' && total > 0 && typeof current === 'number' && current > total) {
    errors.currentPage = 'Şu anki sayfa toplam sayfadan büyük olamaz.'
  }

  if (d.isbn.trim() && !normalizeIsbn(d.isbn)) errors.isbn = 'Geçerli bir ISBN girin (10 veya 13 hane).'
  if (d.url.trim() && !/^https?:\/\/\S+\.\S+/i.test(d.url.trim())) {
    errors.url = 'Adres http:// veya https:// ile başlamalıdır.'
  }
  if (d.pages.trim() && !/^\d+(\s*[-–]\s*\d+)?$/.test(d.pages.trim())) {
    errors.pages = 'Örnek: 12-34'
  }
  return errors
}
