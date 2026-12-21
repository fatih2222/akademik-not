import { describe, expect, it } from 'vitest'
import { looksLikeMarkdown, markdownNote } from './markdownNote'

describe('markdownNote', () => {
  it('uses H1 as title and strips it from content', () => {
    const res = markdownNote('# İlk Başlık\n\nBirinci paragraf.', 'dosya.md')
    expect(res.title).toBe('İlk Başlık')
    const blocks = res.content.content as Array<{ type: string }>
    expect(blocks).toHaveLength(1)
    expect(blocks[0].type).toBe('paragraph')
    expect(res.plainText).toBe('Birinci paragraf.')
  })

  it('falls back to file name without extension when there is no H1', () => {
    const res = markdownNote('Sadece gövde metni.', 'Ders 3.MD')
    expect(res.title).toBe('Ders 3')
    expect(res.plainText).toBe('Sadece gövde metni.')
  })

  it('keeps h2 at the start of the document', () => {
    const res = markdownNote('## Alt Başlık\n\nİçerik', 'not.markdown')
    expect(res.title).toBe('not')
    const blocks = res.content.content as Array<{ type: string; attrs?: { level?: number } }>
    expect(blocks[0].type).toBe('heading')
    expect(blocks[0].attrs?.level).toBe(2)
    expect(res.plainText).toContain('Alt Başlık')
  })

  it('returns a single empty paragraph when document has only H1', () => {
    const res = markdownNote('# Yalnızca Başlık')
    expect(res.title).toBe('Yalnızca Başlık')
    expect(res.content).toEqual({ type: 'doc', content: [{ type: 'paragraph' }] })
    expect(res.plainText).toBe('')
  })
})

describe('looksLikeMarkdown', () => {
  it('returns true for heading + bullet list', () => {
    expect(looksLikeMarkdown('# Başlık\n- madde')).toBe(true)
  })

  it('returns true for bold + link', () => {
    expect(looksLikeMarkdown('**a** ve [b](https://x.org)')).toBe(true)
  })

  it('returns false for plain paragraph', () => {
    expect(looksLikeMarkdown('Bu sıradan bir Türkçe paragraftır.')).toBe(false)
  })

  it('returns false for a single bullet item', () => {
    expect(looksLikeMarkdown('- madde')).toBe(false)
  })

  it('returns false for math expression with asterisk', () => {
    expect(looksLikeMarkdown('2 * 3 = 6')).toBe(false)
  })

  it('returns false for empty string', () => {
    expect(looksLikeMarkdown('')).toBe(false)
  })
})
