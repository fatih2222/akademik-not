import { describe, expect, it } from 'vitest'
import { flowText, joinLines, parseOcrLines } from './textUtils'

describe('ocr text utils', () => {
  it('joins lines with spaces', () => {
    expect(flowText('Bir iki\nüç dört')).toBe('Bir iki üç dört')
  })
  it('fixes hyphenated line breaks', () => {
    expect(flowText('Bu kitap-\nlar çok güzel')).toBe('Bu kitaplar çok güzel')
  })
  it('does not merge before an uppercase continuation', () => {
    expect(flowText('Ali -\nVeli')).toBe('Ali - Veli')
    expect(flowText('Ankara-\nİstanbul')).toBe('Ankara- İstanbul')
  })
  it('keeps paragraph breaks', () => {
    expect(flowText('Birinci.\n\n\nİkinci satır\ndevam')).toBe('Birinci.\n\nİkinci satır devam')
  })
  it('handles empty input and selections', () => {
    expect(flowText('  \n ')).toBe('')
    const lines = parseOcrLines('a\nb\n\nc')
    expect(joinLines(lines.slice(1))).toBe('b\n\nc')
  })
})
