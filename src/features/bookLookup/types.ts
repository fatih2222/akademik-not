export interface BookLookupResult {
  title: string
  subtitle?: string
  authors: string[]
  publisher?: string
  year?: number
  city?: string
  totalPages?: number
  /** Normalized ISBN-13 (digits only). */
  isbn?: string
  /** Lowercase ISO 639-1 code when known ("tr", "en"), otherwise the raw provider code. */
  language?: string
  coverUrl?: string
  source: 'openlibrary' | 'googlebooks'
}

export interface LookupOptions {
  signal?: AbortSignal
  /** Defaults to globalThis.fetch. Must be provided where fetch is not available. */
  fetchImpl?: typeof fetch
  /** Per-request timeout. Defaults to 8000 ms. */
  timeoutMs?: number
}
