import { describe, expect, it } from 'vitest'
import { activeHashtag, completeHashtag, parseHashtags, suggestTags } from './hashtags'

describe('hashtags', () => {
  it('parses, lowercases (tr) and dedupes', () => {
    expect(parseHashtags('Işık #Işık ve #felsefe, #FELSEFE #çocuk')).toEqual(['ışık', 'felsefe', 'çocuk'])
  })
  it('ignores mid-word hashes and pure numbers', () => {
    expect(parseHashtags('a#b #12 #')).toEqual([])
  })
  it('detects the active hashtag', () => {
    expect(activeHashtag('metin #fel')).toBe('fel')
    expect(activeHashtag('metin #fel ')).toBeNull()
    expect(activeHashtag('metin #')).toBe('')
  })
  it('completes and suggests', () => {
    expect(completeHashtag('metin #fel', 'felsefe')).toBe('metin #felsefe ')
    expect(suggestTags(['felsefe', 'fen', 'tarih'], 'fe')).toEqual(['felsefe', 'fen'])
  })
})
