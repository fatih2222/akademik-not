import { describe, expect, it } from 'vitest'
import { filterSlashItems, matchSlash, SLASH_ITEMS } from './slash'

describe('matchSlash', () => {
  it('matches a slash at the start or after a space', () => {
    expect(matchSlash('/')).toEqual({ query: '', length: 1 })
    expect(matchSlash('/baş')).toEqual({ query: 'baş', length: 4 })
    expect(matchSlash('metin /tab')).toEqual({ query: 'tab', length: 4 })
  })
  it('ignores slashes inside words, URLs and finished commands', () => {
    expect(matchSlash('a/b')).toBeNull()
    expect(matchSlash('https://x.com')).toBeNull()
    expect(matchSlash('/baslik ')).toBeNull()
    expect(matchSlash('merhaba')).toBeNull()
  })
})

describe('filterSlashItems', () => {
  const labels = (q: string) => filterSlashItems(SLASH_ITEMS, q).map((i) => i.label)
  it('returns everything for an empty query', () => {
    expect(labels('')).toHaveLength(SLASH_ITEMS.length)
  })
  it('is Turkish-insensitive and prefers prefixes', () => {
    expect(labels('baslik')).toEqual(['Başlık 1', 'Başlık 2', 'Başlık 3'])
    expect(labels('ALINTI')[0]).toBe('Alıntı')
    expect(labels('sayfa').slice(0, 2)).toEqual(['Sayfa', 'Sayfa alıntısı'])
    expect(labels('page')[0]).toBe('Sayfa')
    expect(labels('ayirici')).toEqual(['Ayırıcı'])
  })
  it('matches keywords and returns nothing for gibberish', () => {
    expect(labels('todo')).toEqual(['Yapılacaklar'])
    expect(labels('zzzz')).toEqual([])
  })
})
