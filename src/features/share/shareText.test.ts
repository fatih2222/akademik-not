import { describe, expect, it } from 'vitest'
import { buildShareNote, hasSharedText } from './shareText'

describe('buildShareNote', () => {
  it('puts title, text and url on separate paragraphs', () => {
    expect(buildShareNote({ title: 'Baslik', text: 'Metin', url: 'https://example.com' })).toBe('Baslik\n\nMetin\n\nhttps://example.com')
  })
  it('does not repeat a url already inside the text', () => {
    expect(buildShareNote({ text: 'Bak https://example.com', url: 'https://example.com' })).toBe('Bak https://example.com')
  })
  it('skips a title the text already starts with, or that equals the url', () => {
    expect(buildShareNote({ title: 'Merhaba', text: 'Merhaba dünya' })).toBe('Merhaba dünya')
    expect(buildShareNote({ title: 'https://a.b', url: 'https://a.b' })).toBe('https://a.b')
  })
  it('handles empty and whitespace input', () => {
    expect(buildShareNote({ title: ' ', text: null })).toBe('')
    expect(hasSharedText({})).toBe(false)
    expect(hasSharedText({ url: 'https://x.y' })).toBe(true)
  })
})
