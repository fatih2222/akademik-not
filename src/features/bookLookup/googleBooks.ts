import type { BookLookupResult, LookupOptions } from './types'
import { normalizeIsbn } from './isbn'
import { finiteNumber, isRecord, nameList, normalizeLanguage, parseYear, text } from './normalize'
import { requestJson } from './http'

const API = 'https://www.googleapis.com/books/v1/volumes'

interface Identifier {
  type: string
  identifier: string
}

function mapVolume(item: Record<string, unknown>, isbn13: string | undefined): BookLookupResult | null {
  const info = isRecord(item.volumeInfo) ? item.volumeInfo : undefined
  if (!info) return null
  const title = text(info.title)
  if (!title) return null

  const identifiers: Identifier[] = Array.isArray(info.industryIdentifiers)
    ? info.industryIdentifiers.filter(isRecord).map((x) => ({
        type: text(x.type) ?? '',
        identifier: text(x.identifier) ?? '',
      }))
    : []
  const fromNumber13 = identifiers.find((x) => x.type === 'ISBN_13')?.identifier
  const fromNumber10 = identifiers.find((x) => x.type === 'ISBN_10')?.identifier
  const isbn = normalizeIsbn(fromNumber13 ?? '') ?? normalizeIsbn(fromNumber10 ?? '') ?? isbn13

  const links = isRecord(info.imageLinks) ? info.imageLinks : {}
  const thumb = text(links.thumbnail) ?? text(links.smallThumbnail)

  return {
    title,
    subtitle: text(info.subtitle),
    authors: nameList(info.authors),
    publisher: text(info.publisher),
    year: parseYear(info.publishedDate),
    totalPages: finiteNumber(info.pageCount),
    isbn,
    language: normalizeLanguage(info.language),
    coverUrl: thumb ? thumb.replace(/^http:\/\//, 'https://') : undefined,
    source: 'googlebooks',
  }
}

function mapVolumes(json: unknown, isbn13: string | undefined): BookLookupResult[] {
  if (!isRecord(json) || !Array.isArray(json.items)) return []
  const out: BookLookupResult[] = []
  for (const item of json.items) {
    if (!isRecord(item)) continue
    const mapped = mapVolume(item, isbn13)
    if (mapped) out.push(mapped)
  }
  return out
}

/** Google Books lookup by ISBN. Prefers the volume whose ISBN matches exactly. */
export async function lookupGoogleBooks(isbn13: string, opts: LookupOptions): Promise<BookLookupResult | null> {
  const json = await requestJson(`${API}?q=isbn:${isbn13}`, opts)
  const results = mapVolumes(json, isbn13)
  return results.find((r) => r.isbn === isbn13) ?? results[0] ?? null
}

/** Free-text search on Google Books. Returns null when the request fails. */
export async function searchGoogleBooks(query: string, opts: LookupOptions): Promise<BookLookupResult[] | null> {
  const params = new URLSearchParams({ q: query, maxResults: '10' })
  const json = await requestJson(`${API}?${params.toString()}`, opts)
  if (!isRecord(json)) return null
  return mapVolumes(json, undefined).slice(0, 10)
}
