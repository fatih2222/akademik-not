import { describe, expect, it } from 'vitest'
import { pickPdfTitle } from './title'

describe('pickPdfTitle', () => {
  it('uses a meaningful metadata title', () => {
    expect(pickPdfTitle('Microsoft Word - Giriş', 'a.pdf')).toBe('Giriş')
    expect(pickPdfTitle('Sosyal Teori', 'a.pdf')).toBe('Sosyal Teori')
  })
  it('falls back to a cleaned file name', () => {
    expect(pickPdfTitle('untitled', 'my_file-name.pdf')).toBe('my file name')
    expect(pickPdfTitle('', 'test.pdf')).toBe('test')
    expect(pickPdfTitle(undefined, 'a_b.PDF')).toBe('a b')
  })
})
