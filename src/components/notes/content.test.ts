import { describe, expect, it } from 'vitest'
import { noteToMarkdown, plainTextToDoc } from './content'

describe('noteToMarkdown', () => {
  it('converts headings, marks, lists and quotes', () => {
    const content = {
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Giriş' }] },
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'kalın', marks: [{ type: 'bold' }] },
            { type: 'text', text: ' ve ' },
            { type: 'text', text: 'bağ', marks: [{ type: 'link', attrs: { href: 'https://a.b' } }] },
          ],
        },
        {
          type: 'bulletList',
          content: [
            { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'bir' }] }] },
            { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'iki' }] }] },
          ],
        },
        { type: 'blockquote', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'alıntı' }] }] },
      ],
    }
    const md = noteToMarkdown({ title: 'Başlık', content, plainText: '', sourceTitle: 'Kitap', pages: 's. 4' })
    expect(md).toBe('# Başlık\n\n*Kitap, s. 4*\n\n## Giriş\n\n**kalın** ve [bağ](https://a.b)\n\n- bir\n- iki\n\n> alıntı\n')
  })

  it('handles legacy plain content, null content and empty titles', () => {
    expect(noteToMarkdown({ title: '', content: { type: 'plain', text: 'merhaba' }, plainText: '' })).toBe(
      '# Başlıksız not\n\nmerhaba\n',
    )
    expect(noteToMarkdown({ title: 'T', content: null, plainText: 'düz metin' })).toBe('# T\n\ndüz metin\n')
  })

  it('builds a doc from plain text', () => {
    const doc = plainTextToDoc('a\n\nb') as { content: unknown[] }
    expect(doc.content).toHaveLength(3)
  })
})
