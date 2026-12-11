import { describe, expect, it } from 'vitest'
import { addTag, canonicalTag, dedupeTags, groupTagVariants, mergeTags, normalizeTag, removeTag, tagKey } from './tags'

describe('tag normalisation', () => {
  it('normalizes whitespace and hash prefix', () => {
    expect(normalizeTag('  ##  Siyaset   felsefesi ')).toBe('Siyaset felsefesi')
    expect(normalizeTag('#')).toBe('')
  })

  it('compares with Turkish casing', () => {
    expect(tagKey('Felsefe')).toBe(tagKey('felsefe'))
    expect(tagKey('IŞIK')).toBe(tagKey('ışık'))
    expect(tagKey('İstanbul')).toBe(tagKey('istanbul'))
    expect(tagKey('Isık')).toBe(tagKey('ısık'))
    expect(tagKey('kor')).not.toBe(tagKey('kör'))
  })

  it('dedupes keeping the first spelling', () => {
    expect(dedupeTags(['Felsefe', 'felsefe', 'Etik', 'FELSEFE'])).toEqual(['Felsefe', 'Etik'])
  })

  it('adopts the known spelling and ignores equivalents', () => {
    expect(addTag(['Etik'], 'felsefe', ['Felsefe'])).toEqual(['Etik', 'Felsefe'])
    const same = ['Felsefe']
    expect(addTag(same, 'FELSEFE')).toBe(same)
    expect(addTag(same, '  #  ')).toBe(same)
    expect(canonicalTag('ışık', ['IŞIK'])).toBe('IŞIK')
  })

  it('removes by key and merges lists', () => {
    expect(removeTag(['Felsefe', 'Etik'], 'felsefe')).toEqual(['Etik'])
    expect(mergeTags(['Felsefe'], ['felsefe', 'Mantık'])).toEqual(['Felsefe', 'Mantık'])
  })

  it('groups variants by key and sums counts', () => {
    const groups = groupTagVariants([
      { tag: 'Felsefe', count: 2 },
      { tag: 'felsefe', count: 5 },
      { tag: 'Etik', count: 3 },
    ])
    expect(groups[0]).toEqual({ tag: 'felsefe', count: 7, variants: ['Felsefe', 'felsefe'] })
    expect(groups[1].tag).toBe('Etik')
  })
})
