import type { BookLookupResult, LookupOptions } from './types'
import { normalizeIsbn } from './isbn'
import { finiteNumber, isRecord, nameList, normalizeLanguage, parseYear, text } from './normalize'
import { requestJson } from './http'

const API = 'https://openlibrary.org'
const COVERS = 'https://covers.openlibrary.org'
const SEARCH_FIELDS = [
  'title',
  'subtitle',
  'author_name',
  'publisher',
  'first_publish_year',
  'isbn',
  'number_of_pages_median',
  'cover_i',
  'language',
].join(',')

/** Book data for one ISBN, from the Open Library books API. */
export async function lookupOpenLibrary(isbn13: string, opts: LookupOptions): Promise<BookLookupResult | null> {
  const key = `ISBN:${isbn13}`
  const json = await requestJson(`${API}/api/books?bibkeys=${key}&format=json&jscmd=data`, opts)
  if (!isRecord(json)) return null
  const entry = json[key]
  if (!isRecord(entry)) return null

  const title = text(entry.title)
  if (!title) return null

  const identifiers = isRecord(entry.identifiers) ? entry.identifiers : {}
  const isbn = normalizeIsbn(nameList(identifiers.isbn_13)[0] ?? '') ?? isbn13

  const languageKey = Array.isArray(entry.languages) ? entry.languages.filter(isRecord)[0]?.key : undefined
  const publishPlaces = nameList(entry.publish_places)

  return {
    title,
    subtitle: text(entry.subtitle),
    authors: nameList(entry.authors),
    publisher: nameList(entry.publishers)[0],
    year: parseYear(entry.publish_date),
    city: publishPlaces[0],
    totalPages: finiteNumber(entry.number_of_pages),
    isbn,
    language: normalizeLanguage(languageKey),
    coverUrl: isRecord(entry.cover) ? `${COVERS}/b/isbn/${isbn}-L.jpg?default=false` : undefined,
    source: 'openlibrary',
  }
}

/** Title/author search. Returns null when the request fails, [] when there are no hits. */
export async function searchOpenLibrary(query: string, opts: LookupOptions): Promise<BookLookupResult[] | null> {
  const params = new URLSearchParams({ q: query, limit: '10', fields: SEARCH_FIELDS })
  const json = await requestJson(`${API}/search.json?${params.toString()}`, opts)
  if (!isRecord(json) || !Array.isArray(json.docs)) return null

  const results: BookLookupResult[] = []
  for (const doc of json.docs) {
    if (!isRecord(doc)) continue
    const title = text(doc.title)
    if (!title) continue
    const isbn = nameList(doc.isbn)
      .map((candidate) => normalizeIsbn(candidate))
      .find((candidate): candidate is string => candidate !== null)
    const coverId = finiteNumber(doc.cover_i)
    results.push({
      title,
      subtitle: text(doc.subtitle),
      authors: nameList(doc.author_name),
      publisher: nameList(doc.publisher)[0],
      year: parseYear(doc.first_publish_year),
      totalPages: finiteNumber(doc.number_of_pages_median),
      isbn,
      language: normalizeLanguage(nameList(doc.language)[0]),
      coverUrl: coverId !== undefined ? `${COVERS}/b/id/${coverId}-L.jpg` : undefined,
      source: 'openlibrary',
    })
    if (results.length === 10) break
  }
  return results
}
