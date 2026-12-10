import { describe, expect, it } from 'vitest'
import type { Note, Source } from '../../data'
import { buildNotesMarkdown, groupNotesByPage } from './exportMarkdown'
import { fitWithin } from './imageResize'
import { DEFAULT_FILTER, filterSources, progressPercent, tabCounts } from './libraryFilters'
import { parseOptionalInt, validateSourceDraft, type SourceDraft } from './sourceValidation'
import { foldTurkish, matchesQuery, nameLocale, slugify } from './text'

const src = (o: Partial<Source>): Source => ({
  id: o.id ?? 'x',
  type: 'book',
  title: 'T',
  authors: [],
  tags: [],
  collectionIds: [],
  createdAt: 1,
  updatedAt: 1,
  ...o,
})
const note = (o: Partial<Note>): Note => ({
  id: 'n',
  sourceId: 's',
  kind: 'free',
  title: '',
  content: null,
  plainText: '',
  tags: [],
  collectionIds: [],
  createdAt: 1,
  updatedAt: 1,
  ...o,
})

describe('text helpers', () => {
  it('folds Turkish letters', () => {
    expect(foldTurkish('ÇIĞIR İŞÇİ Öğüt')).toBe('cigir isci ogut')
  })
  it('matches queries insensitively on all words', () => {
    expect(matchesQuery(['Varlık ve Zaman', 'Heidegger'], 'varlik heidegger')).toBe(true)
    expect(matchesQuery(['Varlık ve Zaman'], 'kant')).toBe(false)
    expect(matchesQuery(['x'], '   ')).toBe(true)
  })
  it('slugifies titles to ASCII', () => {
    expect(slugify('Varlık ve Zaman: Giriş!')).toBe('varlik-ve-zaman-giris')
    expect(slugify('???')).toBe('kaynak')
    expect(slugify('a'.repeat(100)).length).toBeLessThanOrEqual(60)
  })
  it('picks the casing locale from letters', () => {
    expect(nameLocale('Heidegger')).toBe('en')
    expect(nameLocale('Işık Öğretmen')).toBe('tr')
  })
})

describe('library filters', () => {
  const list = [
    src({ id: '1', title: 'Işık', status: 'reading', favorite: true }),
    src({ id: '2', title: 'Kant', authors: ['Immanuel Kant'], status: 'finished', type: 'pdf' }),
    src({ id: '3', title: 'Hegel' }),
  ]
  it('filters by tab, type and query', () => {
    expect(filterSources(list, { ...DEFAULT_FILTER, tab: 'reading' }).map((s) => s.id)).toEqual(['1'])
    expect(filterSources(list, { ...DEFAULT_FILTER, tab: 'favorites' }).map((s) => s.id)).toEqual(['1'])
    expect(filterSources(list, { ...DEFAULT_FILTER, type: 'pdf' }).map((s) => s.id)).toEqual(['2'])
    expect(filterSources(list, { ...DEFAULT_FILTER, query: 'isik' }).map((s) => s.id)).toEqual(['1'])
    expect(filterSources(list, { ...DEFAULT_FILTER, tab: 'to-read' }).map((s) => s.id)).toEqual(['3'])
  })
  it('counts per tab', () => {
    const c = tabCounts(list, { type: 'all', query: '' })
    expect(c).toMatchObject({ all: 3, reading: 1, finished: 1, 'to-read': 1, favorites: 1, abandoned: 0 })
  })
  it('computes progress', () => {
    expect(progressPercent({ currentPage: 50, totalPages: 200 })).toBe(25)
    expect(progressPercent({ currentPage: 300, totalPages: 200 })).toBe(100)
    expect(progressPercent({ currentPage: 5 })).toBeNull()
  })
})

describe('fitWithin', () => {
  it('scales down keeping the ratio', () => {
    expect(fitWithin(1200, 1800, 600)).toEqual({ width: 400, height: 600 })
    expect(fitWithin(1800, 900, 600)).toEqual({ width: 600, height: 300 })
  })
  it('never upscales', () => {
    expect(fitWithin(300, 200, 600)).toEqual({ width: 300, height: 200 })
  })
  it('handles empty images', () => {
    expect(fitWithin(0, 10, 600)).toEqual({ width: 0, height: 0 })
  })
})

describe('source validation', () => {
  const ok: SourceDraft = {
    title: 'Başlık',
    year: '',
    originalYear: '',
    totalPages: '',
    currentPage: '',
    isbn: '',
    url: '',
    pages: '',
  }
  it('accepts a minimal draft', () => {
    expect(validateSourceDraft(ok)).toEqual({})
  })
  it('requires a title and sane numbers', () => {
    const e = validateSourceDraft({ ...ok, title: ' ', year: '99999', totalPages: '0', currentPage: 'x' }, 2026)
    expect(Object.keys(e).sort()).toEqual(['currentPage', 'title', 'totalPages', 'year'])
  })
  it('checks currentPage against totalPages', () => {
    expect(validateSourceDraft({ ...ok, totalPages: '100', currentPage: '101' }).currentPage).toBeTruthy()
    expect(validateSourceDraft({ ...ok, totalPages: '100', currentPage: '100' }).currentPage).toBeUndefined()
  })
  it('checks isbn, url and page range', () => {
    expect(validateSourceDraft({ ...ok, isbn: '123' }).isbn).toBeTruthy()
    expect(validateSourceDraft({ ...ok, isbn: '9780306406157' }).isbn).toBeUndefined()
    expect(validateSourceDraft({ ...ok, url: 'foo' }).url).toBeTruthy()
    expect(validateSourceDraft({ ...ok, url: 'https://a.org/x' }).url).toBeUndefined()
    expect(validateSourceDraft({ ...ok, pages: '12-34' }).pages).toBeUndefined()
    expect(validateSourceDraft({ ...ok, pages: 'abc' }).pages).toBeTruthy()
  })
  it('parses optional ints', () => {
    expect(parseOptionalInt('')).toBeUndefined()
    expect(parseOptionalInt(' 12 ')).toBe(12)
    expect(parseOptionalInt('1.5')).toBeNull()
  })
})

describe('markdown export', () => {
  it('orders notes by page and renders quotes as blockquotes', () => {
    const md = buildNotesMarkdown({
      title: 'Varlık ve Zaman',
      authors: ['Martin Heidegger'],
      citation: 'Heidegger, M. (1927). Varlık ve Zaman.',
      notes: [
        note({ id: 'b', kind: 'thought', title: 'Fikir', plainText: 'Düşünce metni', pageStart: 50, createdAt: 2 }),
        note({ id: 'a', kind: 'quote', plainText: 'Birinci satır\nİkinci satır', pageStart: 42, createdAt: 3 }),
        note({ id: 'c', kind: 'summary', plainText: 'Sayfasız', createdAt: 1 }),
      ],
    })
    expect(md.startsWith('# Varlık ve Zaman')).toBe(true)
    expect(md).toContain('## Kaynakça')
    expect(md).toContain('> Birinci satır\n> İkinci satır')
    expect(md).toContain('— s. 42')
    expect(md.indexOf('### s. 42')).toBeLessThan(md.indexOf('### s. 50'))
    expect(md.indexOf('### s. 50')).toBeLessThan(md.indexOf('### Sayfa belirtilmemiş'))
  })
  it('handles an empty note list', () => {
    expect(buildNotesMarkdown({ title: 'X', authors: [], notes: [] })).toContain('henüz not yok')
  })
  it('groups consecutive notes of the same page', () => {
    const g = groupNotesByPage([note({ pageStart: 1 }), note({ pageStart: 1 }), note({ pageStart: 2 })])
    expect(g.map((x) => x.notes.length)).toEqual([2, 1])
  })
})
