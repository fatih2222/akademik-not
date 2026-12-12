import { describe, expect, it } from 'vitest'
import { autoTitle, displayTitle, splitTitleBody } from './autoTitle'

describe('autoTitle', () => {
  it('uses the first line', () => {
    expect(autoTitle('Birinci cümle. İkinci cümle burada.')).toBe('Birinci cümle. İkinci cümle burada.')
  })
  it('keeps short text as is', () => {
    expect(autoTitle('  kısa not ')).toBe('kısa not')
  })
  it('cuts long text at a word boundary with an ellipsis', () => {
    const t = autoTitle('kelime '.repeat(40))
    expect(t.endsWith('…')).toBe(true)
    expect(t.length).toBeLessThanOrEqual(121)
    expect(t).not.toMatch(/kelim…$/)
  })
  it('is empty for empty text', () => {
    expect(autoTitle('  ')).toBe('')
  })
})

describe('autoTitle numbering and abbreviations', () => {
  it.each([
    ['1. Bölüm — Osmanlı\'da Batılılaşma', '1. Bölüm — Osmanlı\'da Batılılaşma'],
    ['2.3 Alt başlık', '2.3 Alt başlık'],
    ['I. Kısım', 'I. Kısım'],
    ['Bkz. Tanzimat Fermanı ile karşılaştırınız.', 'Bkz. Tanzimat Fermanı ile karşılaştırınız.'],
    ['s. 12 civarında vb. örnekler', 's. 12 civarında vb. örnekler'],
    ['Dr. Ahmet Bey 12.03.1839 tarihinde 3.5 oranını açıkladı.', 'Dr. Ahmet Bey 12.03.1839 tarihinde 3.5 oranını açıkladı.'],
  ])('keeps %s whole', (input, expected) => {
    expect(autoTitle(input)).toBe(expected)
  })
  it('uses the first line, not the first sentence', () => {
    expect(autoTitle('Kısa başlık. Devamı\nikinci satır')).toBe('Kısa başlık. Devamı')
  })
  it('cuts a long first line at the first real sentence end', () => {
    const long = `Bkz. Tanzimat. Metin ${'uzun '.repeat(40)}`
    expect(autoTitle(long)).toBe('Bkz. Tanzimat.')
    const two = `Dr. Ahmet ${'uzun '.repeat(15)}burada bitti. İkinci cümle ${'uzun '.repeat(30)}`
    expect(autoTitle(two)).toMatch(/burada bitti\.$/)
  })
})

describe('splitTitleBody', () => {
  it('moves the first line to the title only', () => {
    expect(splitTitleBody("1. Bölüm — Osmanlı'da Batılılaşma\nİlk paragraf.\nİkinci.")).toEqual({
      title: "1. Bölüm — Osmanlı'da Batılılaşma",
      body: 'İlk paragraf.\nİkinci.',
    })
  })
  it('keeps a single line as the body', () => {
    expect(splitTitleBody('Tek satır not')).toEqual({ title: 'Tek satır not', body: 'Tek satır not' })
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
