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

  it('preserves note links, page quotes, multi-paragraph cells, underline and drawings', () => {
    const content = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'bkz. ' },
            { type: 'noteLink', attrs: { noteId: 'x', label: 'Hedef not' } },
            { type: 'text', text: ' ' },
            { type: 'text', text: 'altı çizili', marks: [{ type: 'underline' }] },
          ],
        },
        {
          type: 'pageQuote',
          attrs: { page: 42 },
          content: [
            { type: 'text', text: 'Bilgi ' },
            { type: 'text', text: 'güç', marks: [{ type: 'bold' }] },
            { type: 'text', text: 'tür' },
          ],
        },
        {
          type: 'table',
          content: [
            {
              type: 'tableRow',
              content: [
                {
                  type: 'tableCell',
                  content: [
                    { type: 'paragraph', content: [{ type: 'text', text: 'ilk' }] },
                    { type: 'paragraph', content: [{ type: 'text', text: 'sonraki' }] },
                  ],
                },
              ],
            },
          ],
        },
        { type: 'drawing', attrs: { strokes: [{ t: 'pen', c: 'ink', w: 5, p: [1, 1, 1] }], height: 200 } },
      ],
    }
    const out = noteToMarkdown({ title: 'T', content, plainText: '' })
    expect(out).toContain('bkz. [[Hedef not]] <u>altı çizili</u>')
    expect(out).toContain('> Bilgi **güç**tür (s. 42)')
    expect(out).toContain('| ilk sonraki |')
    expect(out).toContain('_[Çizim]_')
  })

  it('builds a doc from plain text', () => {
    const doc = plainTextToDoc('a\n\nb') as { content: unknown[] }
    expect(doc.content).toHaveLength(3)
  })
})
