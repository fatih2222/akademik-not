import { describe, expect, it } from 'vitest'
import { autoTitle, displayTitle } from './autoTitle'

describe('autoTitle', () => {
  it('uses the first sentence', () => {
    expect(autoTitle('Birinci cümle. İkinci cümle burada.')).toBe('Birinci cümle.')
  })
  it('keeps short text as is', () => {
    expect(autoTitle('  kısa not ')).toBe('kısa not')
  })
  it('cuts long text at a word boundary with an ellipsis', () => {
    const t = autoTitle('kelime '.repeat(30))
    expect(t.endsWith('…')).toBe(true)
    expect(t.length).toBeLessThanOrEqual(61)
    expect(t).not.toMatch(/kelim…$/)
  })
  it('is empty for empty text', () => {
    expect(autoTitle('  ')).toBe('')
  })
})

describe('displayTitle', () => {
  it('prefers the stored title', () => {
    expect(displayTitle({ title: ' Başlık ', plainText: 'x' })).toBe('Başlık')
  })
  it('falls back to the text', () => {
    expect(displayTitle({ title: '', plainText: 'Merhaba dünya' })).toBe('Merhaba dünya')
  })
})
