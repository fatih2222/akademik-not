import { requestImageBlob } from './http'
import { normalizeIsbn } from './isbn'
import { lookupGoogleBooks, searchGoogleBooks } from './googleBooks'
import { lookupOpenLibrary, searchOpenLibrary } from './openLibrary'
import type { BookLookupResult, LookupOptions } from './types'

export type { BookLookupResult, LookupOptions } from './types'
export { normalizeIsbn } from './isbn'

/**
 * Looks up a book by ISBN-10 or ISBN-13. Open Library first, then Google Books.
 * Returns null for an invalid ISBN or when nothing is found. Network failures are
 * not thrown. Only a missing fetch implementation throws.
 */
export async function lookupByIsbn(isbn: string, opts: LookupOptions = {}): Promise<BookLookupResult | null> {
  if (typeof isbn !== 'string') throw new TypeError('isbn must be a string')
  const normalized = normalizeIsbn(isbn)
  if (!normalized) return null

  const fromOpenLibrary = await lookupOpenLibrary(normalized, opts)
  if (fromOpenLibrary) return fromOpenLibrary
  if (opts.signal?.aborted) return null

  return lookupGoogleBooks(normalized, opts)
}

/**
 * Title and/or author search, at most 10 results. Open Library first, Google Books
 * when Open Library fails or has no hits. Returns [] on failure.
 */
export async function searchBooks(query: string, opts: LookupOptions = {}): Promise<BookLookupResult[]> {
  if (typeof query !== 'string') throw new TypeError('query must be a string')
  const q = query.trim()
  if (!q) return []

  const fromOpenLibrary = await searchOpenLibrary(q, opts)
  if (fromOpenLibrary && fromOpenLibrary.length > 0) return fromOpenLibrary
  if (opts.signal?.aborted) return []

  return (await searchGoogleBooks(q, opts)) ?? []
}

/** Downloads a cover image as a Blob. Returns null for non-image responses, errors or timeouts. */
export async function fetchCoverBlob(url: string, opts: LookupOptions = {}): Promise<Blob | null> {
  if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) return null
  return requestImageBlob(url, opts)
}
