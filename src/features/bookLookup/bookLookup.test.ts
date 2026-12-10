import { describe, expect, it } from 'vitest'
import { fetchCoverBlob, lookupByIsbn, normalizeIsbn, searchBooks } from './index'

/** ISBN-13 with a valid checksum, used as the lookup key in fixtures. */
const ISBN13 = '9780306406157'
const ISBN10 = '0306406152'

/** Open Library api/books?jscmd=data entry, shaped like the real response. */
const OL_HIT = {
  [`ISBN:${ISBN13}`]: {
    title: 'Saf Akıl Eleştirisi',
    subtitle: 'Giriş',
    authors: [{ url: 'https://openlibrary.org/authors/OL1A', name: 'Immanuel Kant' }],
    publishers: [{ name: 'Say Yayınları' }],
    publish_places: [{ name: 'İstanbul' }],
    publish_date: '1998',
    number_of_pages: 472,
    identifiers: { isbn_13: [ISBN13], isbn_10: [ISBN10] },
    cover: { small: 'https://covers.openlibrary.org/b/id/1-S.jpg', large: 'https://covers.openlibrary.org/b/id/1-L.jpg' },
    languages: [{ key: '/languages/tur' }],
  },
}

/** Google Books volumes?q=isbn:... response. */
const GOOGLE_HIT = {
  totalItems: 1,
  items: [
    {
      id: 'abc',
      volumeInfo: {
        title: 'Introduction to Algorithms',
        authors: ['Thomas H. Cormen'],
        publisher: 'MIT Press',
        publishedDate: '2010-05',
        pageCount: 320,
        language: 'en',
        industryIdentifiers: [
          { type: 'ISBN_10', identifier: ISBN10 },
          { type: 'ISBN_13', identifier: ISBN13 },
        ],
        imageLinks: { smallThumbnail: 'http://books.google.com/small.jpg', thumbnail: 'http://books.google.com/thumb.jpg' },
      },
    },
  ],
}

/** Open Library search.json response with an ISBN-10 and an ISBN-13 on one doc. */
const OL_SEARCH = {
  numFound: 12,
  docs: Array.from({ length: 12 }, (_, i) => ({
    title: `Kant Kitabı ${i + 1}`,
    subtitle: i === 0 ? 'Alt başlık' : undefined,
    author_name: ['Immanuel Kant'],
    publisher: ['Say Yayınları', 'Other'],
    first_publish_year: 1781,
    isbn: ['0306406152', ISBN13],
    number_of_pages_median: 472,
    cover_i: 1000 + i,
    language: ['tur', 'eng'],
  })),
}

const GOOGLE_SEARCH = {
  totalItems: 1,
  items: [
    {
      volumeInfo: {
        title: 'Critique of Pure Reason',
        authors: ['Immanuel Kant', 'Paul Guyer'],
        publisher: 'Cambridge University Press',
        publishedDate: '1998',
        industryIdentifiers: [{ type: 'ISBN_13', identifier: ISBN13 }],
        language: 'en',
      },
    },
  ],
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
}

interface FakeFetch {
  fetchImpl: typeof fetch
  calls: string[]
}

/** A fetch stub that records every URL it is asked for. */
function fakeFetch(handler: (url: string, init?: RequestInit) => Response | Promise<Response>): FakeFetch {
  const calls: string[] = []
  const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    calls.push(url)
    return handler(url, init)
  }) as unknown as typeof fetch
  return { fetchImpl, calls }
}

/** Never answers; only rejects when the caller aborts. */
function hang(_url: string, init?: RequestInit): Promise<Response> {
  return new Promise((_, reject) => {
    init?.signal?.addEventListener('abort', () => reject(new DOMException('The operation was aborted.', 'AbortError')))
  })
}

describe('normalizeIsbn', () => {
  it('accepts hyphens, spaces and the ISBN prefix', () => {
    expect(normalizeIsbn('978-0-306-40615-7')).toBe(ISBN13)
    expect(normalizeIsbn('978 0 306 40615 7')).toBe(ISBN13)
    expect(normalizeIsbn('ISBN: 978-0-306-40615-7')).toBe(ISBN13)
    expect(normalizeIsbn('ISBN-13: 9780306406157')).toBe(ISBN13)
  })

  it('converts a valid ISBN-10 to ISBN-13', () => {
    expect(normalizeIsbn('0-306-40615-2')).toBe(ISBN13)
    expect(normalizeIsbn('0306406152')).toBe(ISBN13)
    expect(normalizeIsbn('0-8044-2957-X')).toBe('9780804429573')
    expect(normalizeIsbn('080442957x')).toBe('9780804429573')
  })

  it('rejects bad checksums, wrong lengths, misplaced X and non-strings', () => {
    expect(normalizeIsbn('978-0-306-40615-8')).toBeNull()
    expect(normalizeIsbn('0306406153')).toBeNull()
    expect(normalizeIsbn('08044X2957')).toBeNull()
    expect(normalizeIsbn('12345')).toBeNull()
    expect(normalizeIsbn('')).toBeNull()
    expect(normalizeIsbn(undefined as unknown as string)).toBeNull()
  })
})

describe('lookupByIsbn', () => {
  it('returns the Open Library result and does not call Google when OL hits', async () => {
    const { fetchImpl, calls } = fakeFetch((url) => json(url.includes('openlibrary') ? OL_HIT : {}))
    const result = await lookupByIsbn('0-306-40615-2', { fetchImpl })
    expect(result).toEqual({
      title: 'Saf Akıl Eleştirisi',
      subtitle: 'Giriş',
      authors: ['Immanuel Kant'],
      publisher: 'Say Yayınları',
      year: 1998,
      city: 'İstanbul',
      totalPages: 472,
      isbn: ISBN13,
      language: 'tr',
      coverUrl: `https://covers.openlibrary.org/b/isbn/${ISBN13}-L.jpg?default=false`,
      source: 'openlibrary',
    })
    expect(calls).toHaveLength(1)
    expect(calls[0]).toContain(`bibkeys=ISBN:${ISBN13}`)
    expect(calls[0]).toContain('jscmd=data')
  })

  it('falls back to Google Books when Open Library misses', async () => {
    const { fetchImpl, calls } = fakeFetch((url) => (url.includes('openlibrary') ? json({}) : json(GOOGLE_HIT)))
    const result = await lookupByIsbn(ISBN13, { fetchImpl })
    expect(result).toEqual({
      title: 'Introduction to Algorithms',
      subtitle: undefined,
      authors: ['Thomas H. Cormen'],
      publisher: 'MIT Press',
      year: 2010,
      totalPages: 320,
      isbn: ISBN13,
      language: 'en',
      coverUrl: 'https://books.google.com/thumb.jpg',
      source: 'googlebooks',
    })
    expect(calls).toHaveLength(2)
    expect(calls[1]).toBe(`https://www.googleapis.com/books/v1/volumes?q=isbn:${ISBN13}`)
  })

  it('returns null when both providers miss', async () => {
    const { fetchImpl } = fakeFetch((url) => (url.includes('openlibrary') ? json({}) : json({ totalItems: 0 })))
    expect(await lookupByIsbn(ISBN13, { fetchImpl })).toBeNull()
  })

  it('treats a network error from Open Library as a miss and tries Google', async () => {
    const { fetchImpl, calls } = fakeFetch((url) => {
      if (url.includes('openlibrary')) throw new TypeError('fetch failed')
      return json(GOOGLE_HIT)
    })
    const result = await lookupByIsbn(ISBN13, { fetchImpl })
    expect(result?.source).toBe('googlebooks')
    expect(calls).toHaveLength(2)
  })

  it('returns null for an HTTP error status without throwing', async () => {
    const { fetchImpl } = fakeFetch(() => json({ error: 'nope' }, 503))
    expect(await lookupByIsbn(ISBN13, { fetchImpl })).toBeNull()
  })

  it('returns null when both providers time out', async () => {
    const { fetchImpl, calls } = fakeFetch(hang)
    const started = Date.now()
    const result = await lookupByIsbn(ISBN13, { fetchImpl, timeoutMs: 15 })
    expect(result).toBeNull()
    expect(calls).toHaveLength(2)
    expect(Date.now() - started).toBeLessThan(2000)
  })

  it('returns null without calling fetch when the caller already aborted', async () => {
    const controller = new AbortController()
    controller.abort()
    const { fetchImpl, calls } = fakeFetch(() => json(OL_HIT))
    expect(await lookupByIsbn(ISBN13, { fetchImpl, signal: controller.signal })).toBeNull()
    expect(calls).toHaveLength(0)
  })

  it('returns null when the caller aborts while a request is in flight', async () => {
    const controller = new AbortController()
    const { fetchImpl } = fakeFetch(hang)
    const pending = lookupByIsbn(ISBN13, { fetchImpl, signal: controller.signal })
    setTimeout(() => controller.abort(), 5)
    expect(await pending).toBeNull()
  })

  it('returns null for an invalid ISBN without fetching', async () => {
    const { fetchImpl, calls } = fakeFetch(() => json(OL_HIT))
    expect(await lookupByIsbn('978-0-306-40615-8', { fetchImpl })).toBeNull()
    expect(calls).toHaveLength(0)
  })

  it('throws a TypeError for a non-string ISBN (programmer error)', async () => {
    await expect(lookupByIsbn(123 as unknown as string)).rejects.toThrow(TypeError)
  })
})

describe('searchBooks', () => {
  it('maps Open Library docs and caps results at 10', async () => {
    const { fetchImpl, calls } = fakeFetch(() => json(OL_SEARCH))
    const results = await searchBooks('Kant', { fetchImpl })
    expect(results).toHaveLength(10)
    expect(results[0]).toEqual({
      title: 'Kant Kitabı 1',
      subtitle: 'Alt başlık',
      authors: ['Immanuel Kant'],
      publisher: 'Say Yayınları',
      year: 1781,
      totalPages: 472,
      isbn: ISBN13,
      language: 'tr',
      coverUrl: 'https://covers.openlibrary.org/b/id/1000-L.jpg',
      source: 'openlibrary',
    })
    expect(calls[0]).toContain('search.json?')
    expect(calls[0]).toContain('q=Kant')
    expect(calls[0]).toContain('limit=10')
    expect(calls[0]).toContain('fields=')
  })

  it('falls back to Google Books when Open Library has no hits', async () => {
    const { fetchImpl, calls } = fakeFetch((url) => (url.includes('openlibrary') ? json({ docs: [] }) : json(GOOGLE_SEARCH)))
    const results = await searchBooks('  Critique  ', { fetchImpl })
    expect(results).toEqual([
      {
        title: 'Critique of Pure Reason',
        subtitle: undefined,
        authors: ['Immanuel Kant', 'Paul Guyer'],
        publisher: 'Cambridge University Press',
        year: 1998,
        totalPages: undefined,
        isbn: ISBN13,
        language: 'en',
        coverUrl: undefined,
        source: 'googlebooks',
      },
    ])
    expect(calls[1]).toContain('q=Critique')
  })

  it('returns [] for an empty query without fetching', async () => {
    const { fetchImpl, calls } = fakeFetch(() => json(OL_SEARCH))
    expect(await searchBooks('   ', { fetchImpl })).toEqual([])
    expect(calls).toHaveLength(0)
  })

  it('returns [] when every provider fails', async () => {
    const { fetchImpl } = fakeFetch(() => {
      throw new TypeError('offline')
    })
    expect(await searchBooks('Kant', { fetchImpl })).toEqual([])
  })
})

describe('fetchCoverBlob', () => {
  it('returns a Blob for an image response', async () => {
    const { fetchImpl } = fakeFetch(
      () => new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), { headers: { 'content-type': 'image/jpeg' } }),
    )
    const blob = await fetchCoverBlob(`https://covers.openlibrary.org/b/isbn/${ISBN13}-L.jpg?default=false`, { fetchImpl })
    expect(blob).toBeInstanceOf(Blob)
    expect(blob?.size).toBe(4)
  })

  it('returns null for 404, non-image content, empty body, bad URL and timeout', async () => {
    const notFound = fakeFetch(() => new Response('', { status: 404 }))
    expect(await fetchCoverBlob('https://covers.openlibrary.org/x.jpg', { fetchImpl: notFound.fetchImpl })).toBeNull()

    const html = fakeFetch(() => new Response('<html></html>', { headers: { 'content-type': 'text/html' } }))
    expect(await fetchCoverBlob('https://covers.openlibrary.org/x.jpg', { fetchImpl: html.fetchImpl })).toBeNull()

    const empty = fakeFetch(() => new Response(new Uint8Array(0), { headers: { 'content-type': 'image/png' } }))
    expect(await fetchCoverBlob('https://covers.openlibrary.org/x.jpg', { fetchImpl: empty.fetchImpl })).toBeNull()

    const bad = fakeFetch(() => json({}))
    expect(await fetchCoverBlob('javascript:alert(1)', { fetchImpl: bad.fetchImpl })).toBeNull()
    expect(bad.calls).toHaveLength(0)

    const slow = fakeFetch(hang)
    expect(await fetchCoverBlob('https://covers.openlibrary.org/x.jpg', { fetchImpl: slow.fetchImpl, timeoutMs: 10 })).toBeNull()
  })
})
