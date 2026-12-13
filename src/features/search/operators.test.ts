import { describe, expect, it } from 'vitest'
import { parseSearchInput } from './operators'
import { groupPdfHits } from './group'
import type { SearchHit } from './searchIndex'

describe('parseSearchInput', () => {
  it('leaves plain text alone', () => {
    const p = parseSearchInput('saf akıl "a priori"')
    expect(p.text).toBe('saf akıl "a priori"')
    expect(p.hasOperators).toBe(false)
  })
  it('parses every operator and keeps the rest as free text', () => {
    const p = parseSearchInput('zaman tür:alıntı kaynak:"Saf Aklın" yazar:KANT sayfa:40-60 -kuram')
    expect(p.text).toBe('zaman')
    expect(p.filters.kinds).toEqual(['quote'])
    expect(p.filters.sources).toEqual(['saf aklin'])
    expect(p.filters.authors).toEqual(['kant'])
    expect(p.filters.pages).toEqual({ from: 40, to: 60 })
    expect(p.exclude.terms).toEqual(['kuram'])
    expect(p.hasOperators).toBe(true)
    expect(p.invalid).toEqual([])
  })
  it('is diacritic/case insensitive for keys and values, supports source types and single pages', () => {
    const p = parseSearchInput('TUR:Makale Tür:düşünce sayfa:7 sayfa:60-40')
    expect(p.filters.sourceTypes).toEqual(['article'])
    expect(p.filters.kinds).toEqual(['thought'])
    expect(p.filters.pages).toEqual({ from: 40, to: 7 }) // intersection of 7 and 40-60 is empty
  })
  it('handles excluded phrases', () => {
    const p = parseSearchInput('kant -"saf akıl" -ışık')
    expect(p.text).toBe('kant')
    expect(p.exclude.phrases).toEqual(['saf akil'])
    expect(p.exclude.terms).toEqual(['isik'])
  })
  it('reports bad values; unknown keys and mid-word dashes stay free text', () => {
    const p = parseSearchInput('tür:bogus sayfa:abc ön-yargı http://x')
    expect(p.invalid).toEqual(['tür:bogus', 'sayfa:abc'])
    expect(p.text).toBe('ön-yargı http://x')
  })
  it('treats #word and the old etiket: key as plain text', () => {
    const p = parseSearchInput('#felsefe etiket:ahlak')
    expect(p.text).toBe('#felsefe etiket:ahlak')
    expect(p.hasOperators).toBe(false)
  })
})

const hit = (o: Partial<SearchHit>): SearchHit => ({
  key: 'p:x', type: 'pdf', link: '', title: 'T', score: 1, ts: 1, text: '', terms: [], phrases: [], ...o,
})

describe('groupPdfHits', () => {
  it('one group per document, top 3 by score, rest counted', () => {
    const hits = [
      ...[1, 2, 3, 4, 5].map((n) => hit({ key: `a:${n}`, fileId: 'a', page: n, score: n === 4 ? 9 : n, title: 'A' })),
      hit({ key: 'b:1', fileId: 'b', page: 1, score: 20, title: 'B' }),
      hit({ key: 'n', type: 'note' }),
    ]
    const g = groupPdfHits(hits)
    expect(g.map((x) => x.fileId)).toEqual(['b', 'a'])
    const a = g[1]
    expect(a.top.map((h) => h.page)).toEqual([4, 5, 3])
    expect(a.more).toBe(2)
    expect(a.all.map((h) => h.page)).toEqual([1, 2, 3, 4, 5])
    expect(a.score).toBe(9)
  })
  it('sorts by recency on request', () => {
    const g = groupPdfHits([hit({ fileId: 'a', ts: 1, score: 5, key: 'a1' }), hit({ fileId: 'b', ts: 9, score: 1, key: 'b1' })], { sort: 'newest' })
    expect(g.map((x) => x.fileId)).toEqual(['b', 'a'])
  })
})
