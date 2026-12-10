import { describe, expect, it } from 'vitest'
import { joinTextItems } from './text'

describe('joinTextItems', () => {
  it('joins items and respects hasEOL', () => {
    expect(
      joinTextItems([{ str: 'Merhaba ' }, { str: 'dünya', hasEOL: true }, { str: 'İkinci satır', hasEOL: true }]),
    ).toBe('Merhaba dünya\nİkinci satır')
  })
  it('skips marked-content entries and trims', () => {
    expect(joinTextItems([{}, { str: '  a ', hasEOL: true }, { str: '', hasEOL: true }])).toBe('a')
  })
  it('collapses blank runs', () => {
    expect(joinTextItems([{ str: 'a', hasEOL: true }, { str: '', hasEOL: true }, { str: '', hasEOL: true }, { str: 'b' }])).toBe('a\n\nb')
  })
})
