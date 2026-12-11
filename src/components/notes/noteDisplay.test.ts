import { describe, expect, it } from 'vitest'
import { noteDisplayParts, stripShownHashtags, titleRepeatsBody } from './noteDisplay'

describe('noteDisplay', () => {
  it('hides only hashtags shown as chips', () => {
    expect(stripShownHashtags('Güzel söz #Felsefe #başka', ['felsefe'])).toBe('Güzel söz #başka')
  })
  it('detects title equal to or prefix of body', () => {
    expect(titleRepeatsBody('Bir cümle.', 'Bir cümle. Devamı var.')).toBe(true)
    expect(titleRepeatsBody('Uzun başlık…', 'Uzun başlık devam eder')).toBe(true)
    expect(titleRepeatsBody('Farklı', 'Bambaşka metin')).toBe(false)
    // A typed title that is only the first word stays visible.
    expect(titleRepeatsBody('Etik', 'Etik, ahlakın felsefi incelemesidir.')).toBe(false)
  })
  it('drops the title line when it repeats the body', () => {
    const n = { title: '', plainText: 'Merhaba dünya. #x', tags: ['x'] }
    expect(noteDisplayParts(n, 'Merhaba dünya.')).toEqual({ title: null, body: 'Merhaba dünya.' })
  })
  it('keeps a distinct title', () => {
    const n = { title: 'Özet', plainText: 'Metin', tags: [] }
    expect(noteDisplayParts(n, 'Özet')).toEqual({ title: 'Özet', body: 'Metin' })
  })
})
