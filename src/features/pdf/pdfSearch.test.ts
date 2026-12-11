import { describe, expect, it } from 'vitest'
import { foldTurkish } from './fold'
import { findMatches, firstMatchFromPage, flattenMatches, foldQuery, matchLength, stepIndex } from './pdfSearch'
import { locateOffset } from './searchDom'

describe('foldTurkish', () => {
  it('is length preserving', () => {
    for (const s of ['İstanbul ŞÇĞÖÜ ışçğöü', 'Ünlü\nsatır\tsonu', 'ﬁnal ß Ørsted', 'café naïve']) {
      expect(foldTurkish(s).length).toBe(s.length)
    }
  })
  it('folds Turkish letters and case', () => {
    expect(foldTurkish('IŞIK İSTANBUL ığdır')).toBe('isik istanbul igdir')
    expect(foldTurkish('Çağrı ÖĞRETMEN Üzüm')).toBe('cagri ogretmen uzum')
  })
  it('maps whitespace to a space and keeps non-latin text', () => {
    expect(foldTurkish('a\nb\tc')).toBe('a b c')
    expect(foldTurkish('日本語')).toBe('日本語')
  })
})

describe('findMatches', () => {
  const text = 'Işık hızı; ışık Isık İŞIK. Hiz yok.'
  it('matches insensitive to case and Turkish diacritics', () => {
    expect(findMatches(text, 'isik')).toEqual([0, 11, 16, 21])
    expect(findMatches(text, 'ISIK')).toEqual([0, 11, 16, 21])
  })
  it('returns original-text offsets and does not overlap', () => {
    expect(findMatches('aaaa', 'aa')).toEqual([0, 2])
    expect(text.slice(11, 11 + matchLength('ışık'))).toBe('ışık')
  })
  it('matches across line breaks / repeated spaces in the query', () => {
    expect(findMatches('bir\niki', 'bir iki')).toEqual([0])
    expect(findMatches('bir iki', '  bir   iki ')).toEqual([0])
  })
  it('handles empty queries and uses a prefolded text', () => {
    expect(findMatches('abc', '   ')).toEqual([])
    expect(findMatches('', 'b', 'abc')).toEqual([1])
    expect(foldQuery('  Şu  ')).toBe('su')
  })
})

describe('match navigation', () => {
  const matches = flattenMatches(
    new Map([
      [3, 2],
      [1, 1],
      [7, 1],
    ]),
  )
  it('flattens in page order', () => {
    expect(matches).toEqual([
      { page: 1, index: 0 },
      { page: 3, index: 0 },
      { page: 3, index: 1 },
      { page: 7, index: 0 },
    ])
  })
  it('steps cyclically', () => {
    expect(stepIndex(-1, 4, 1)).toBe(0)
    expect(stepIndex(-1, 4, -1)).toBe(3)
    expect(stepIndex(3, 4, 1)).toBe(0)
    expect(stepIndex(0, 4, -1)).toBe(3)
    expect(stepIndex(0, 0, 1)).toBe(-1)
  })
  it('starts at the first match at or after the current page', () => {
    expect(firstMatchFromPage(matches, 2)).toBe(1)
    expect(firstMatchFromPage(matches, 7)).toBe(3)
    expect(firstMatchFromPage(matches, 9)).toBe(0)
  })
})

describe('locateOffset', () => {
  const segs = [
    { node: 'a', start: 0, end: 3 },
    { node: 'b', start: 3, end: 6 },
  ]
  it('finds start and end positions across segment boundaries', () => {
    expect(locateOffset(segs, 4)).toEqual({ node: 'b', offset: 1 })
    expect(locateOffset(segs, 3)).toEqual({ node: 'b', offset: 0 })
    expect(locateOffset(segs, 3, true)).toEqual({ node: 'a', offset: 3 })
    expect(locateOffset(segs, 6, true)).toEqual({ node: 'b', offset: 3 })
    expect(locateOffset(segs, 9)).toBeNull()
  })
})
