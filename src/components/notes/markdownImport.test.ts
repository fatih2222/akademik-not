import { describe, expect, it } from 'vitest'
import { markdownToDoc } from './markdownImport'
import { noteToMarkdown } from './content'

type N = { type: string; text?: string; attrs?: Record<string, unknown>; marks?: { type: string }[]; content?: N[] }

const blocks = (md: string): N[] => (markdownToDoc(md) as { content: N[] }).content
const inline = (md: string): N[] => blocks(md)[0].content ?? []
const t = (text: string, ...marks: string[]): N =>
  marks.length ? { type: 'text', text, marks: marks.map((type) => ({ type })) } : { type: 'text', text }
const p = (...content: N[]): N => (content.length ? { type: 'paragraph', content } : { type: 'paragraph' })

describe('markdownToDoc', () => {
  it('returns one empty paragraph for blank input', () => {
    expect(markdownToDoc('')).toEqual({ type: 'doc', content: [{ type: 'paragraph' }] })
    expect(markdownToDoc('  \r\n \n')).toEqual({ type: 'doc', content: [{ type: 'paragraph' }] })
  })

  it('parses headings', () => {
    expect(blocks('## Başlık ##')).toEqual([{ type: 'heading', attrs: { level: 2 }, content: [t('Başlık')] }])
    expect(blocks('#etiket')).toEqual([p(t('#etiket'))])
    expect(blocks('Metin\n===')[0].type).toBe('paragraph')
  })

  it('joins paragraph lines and handles hard breaks', () => {
    expect(blocks('a\r\nb\rc')).toEqual([p(t('a b c'))])
    expect(blocks('a  \nb\\\nc')).toEqual([p(t('a'), { type: 'hardBreak' }, t('b'), { type: 'hardBreak' }, t('c'))])
    expect(blocks('a\n\nb')).toEqual([p(t('a')), p(t('b'))])
  })

  it('parses inline marks', () => {
    expect(inline('**k** *e* __k__ _e_')).toEqual([t('k', 'bold'), t(' '), t('e', 'italic'), t(' '), t('k', 'bold'), t(' '), t('e', 'italic')])
    expect(inline('***x***')).toEqual([t('x', 'bold', 'italic')])
    expect(inline('~~s~~ ==h== <u>u</u>')).toEqual([t('s', 'strike'), t(' '), t('h', 'highlight'), t(' '), t('u', 'underline')])
    expect(inline('`a **b**`')).toEqual([t('a **b**', 'code')])
    expect(inline('**kalın *eğik* kalın**')).toEqual([t('kalın ', 'bold'), t('eğik', 'bold', 'italic'), t(' kalın', 'bold')])
  })

  it('parses links with marks inside', () => {
    expect(inline('[**a** b](https://x.y)')).toEqual([
      { type: 'text', text: 'a', marks: [{ type: 'link', attrs: { href: 'https://x.y' } }, { type: 'bold' }] },
      { type: 'text', text: ' b', marks: [{ type: 'link', attrs: { href: 'https://x.y' } }] },
    ])
  })

  it('keeps escapes and unmatched markers literal', () => {
    expect(inline('\\*a\\*')).toEqual([t('*a*')])
    expect(inline('2 * 3 = 6')).toEqual([t('2 * 3 = 6')])
    expect(inline('snake_case_word')).toEqual([t('snake_case_word')])
    expect(inline('**açık')).toEqual([t('**açık')])
  })

  it('parses bullet, ordered and task lists', () => {
    expect(blocks('- a\n* b\n+ c')).toEqual([
      { type: 'bulletList', content: ['a', 'b', 'c'].map((x) => ({ type: 'listItem', content: [p(t(x))] })) },
    ])
    expect(blocks('3. a\n4) b')[0]).toMatchObject({ type: 'orderedList', attrs: { start: 3 } })
    expect(blocks('1. a')[0].attrs).toBeUndefined()
    expect(blocks('- [ ] a\n- [X] b')).toEqual([
      {
        type: 'taskList',
        content: [
          { type: 'taskItem', attrs: { checked: false }, content: [p(t('a'))] },
          { type: 'taskItem', attrs: { checked: true }, content: [p(t('b'))] },
        ],
      },
    ])
  })

  it('nests lists three levels and appends continuation lines', () => {
    const doc = blocks('- a\n  devam\n  - b\n\t- c\n- d')
    expect(doc).toEqual([
      {
        type: 'bulletList',
        content: [
          {
            type: 'listItem',
            content: [
              p(t('a devam')),
              {
                type: 'bulletList',
                content: [
                  {
                    type: 'listItem',
                    content: [p(t('b')), { type: 'bulletList', content: [{ type: 'listItem', content: [p(t('c'))] }] }],
                  },
                ],
              },
            ],
          },
          { type: 'listItem', content: [p(t('d'))] },
        ],
      },
    ])
    const four = blocks('1. a\n    1. b\n        1. c')
    expect(four[0].content?.[0].content?.[1].content?.[0].content?.[1].type).toBe('orderedList')
  })

  it('ends a list at a blank line followed by unindented text', () => {
    expect(blocks('- a\n\nmetin').map((b) => b.type)).toEqual(['bulletList', 'paragraph'])
  })

  it('parses blockquotes', () => {
    expect(blocks('> # B\n> a\n>\n> - x\n>> iç')).toEqual([
      {
        type: 'blockquote',
        content: [
          { type: 'heading', attrs: { level: 1 }, content: [t('B')] },
          p(t('a')),
          { type: 'bulletList', content: [{ type: 'listItem', content: [p(t('x'))] }] },
          { type: 'blockquote', content: [p(t('iç'))] },
        ],
      },
    ])
    expect(blocks('> a\n>\n> b')[0].content).toEqual([p(t('a')), p(t('b'))])
  })

  it('parses code blocks', () => {
    expect(blocks('```ts\nconst a = 1\n  **b**\n```')).toEqual([
      { type: 'codeBlock', attrs: { language: 'ts' }, content: [t('const a = 1\n  **b**')] },
    ])
    expect(blocks('~~~\n~~~')).toEqual([{ type: 'codeBlock', attrs: { language: null } }])
    expect(blocks('```\na\n~~~\nb')).toEqual([{ type: 'codeBlock', attrs: { language: null }, content: [t('a\n~~~\nb')] }])
  })

  it('parses horizontal rules', () => {
    expect(blocks('---\n***\n___').map((b) => b.type)).toEqual(['horizontalRule', 'horizontalRule', 'horizontalRule'])
  })

  it('parses GFM tables', () => {
    expect(blocks('| a | b |\n| --- | :-: |\n| **x** | |')).toEqual([
      {
        type: 'table',
        content: [
          { type: 'tableRow', content: [{ type: 'tableHeader', content: [p(t('a'))] }, { type: 'tableHeader', content: [p(t('b'))] }] },
          { type: 'tableRow', content: [{ type: 'tableCell', content: [p(t('x', 'bold'))] }, { type: 'tableCell', content: [p()] }] },
        ],
      },
    ])
    expect(blocks('| a | b |\n| c | d |')[0].type).toBe('paragraph')
  })

  it('parses code blocks and blockquotes inside list items and keeps wrapped numbered lines in paragraphs', () => {
    const withBlocks = blocks('1. adım\n\n   ```\n   a()\n   b()\n   ```\n2. iki\n   > alıntı')
    expect(withBlocks).toHaveLength(1)
    expect(withBlocks[0].type).toBe('orderedList')
    expect(withBlocks[0].content?.[0].content?.[1]).toEqual({
      type: 'codeBlock',
      attrs: { language: null },
      content: [t('a()\nb()')],
    })
    expect(withBlocks[0].content?.[1].content?.[1]).toEqual({
      type: 'blockquote',
      content: [p(t('alıntı'))],
    })

    const wrapped = blocks('Bu konu Anayasanın\n29. maddesinde geçer.')
    expect(wrapped).toEqual([p(t('Bu konu Anayasanın 29. maddesinde geçer.'))])
  })

  it('never throws and handles big lists fast', () => {
    for (const s of ['*', '**', '[', '[a](', '```', '>', '- ', '|', '| - |', '<u>', '\\', '***', '1.']) {
      expect(blocks(s).length).toBeGreaterThan(0)
    }
    const md = Array.from({ length: 2000 }, (_, i) => `- madde **${i}**`).join('\n')
    const start = performance.now()
    const doc = blocks(md)
    expect(performance.now() - start).toBeLessThan(1000)
    expect(doc[0].content).toHaveLength(2000)
  })
})

describe('round trip with noteToMarkdown', () => {
  it('export -> import -> export gives the same Markdown', () => {
    const md = [
      '## Egemenlik',
      '',
      'Hobbes **kalın** ve *eğik*, `kod`, ==vurgu==, [bağlantı](https://example.org).',
      '',
      '1. bir',
      '   - alt',
      '2. iki',
      '',
      '- [x] okundu',
      '- [ ] okunacak',
      '',
      '> alıntı',
      '',
      '| Yazar | Eser |',
      '| --- | --- |',
      '| Kant | Kritik |',
      '',
      '```js',
      'a()',
      '```',
    ].join('\n')
    const once = noteToMarkdown({ title: 'T', content: markdownToDoc(md), plainText: '' })
    const body = once.replace(/^# T\n\n/, '')
    const twice = noteToMarkdown({ title: 'T', content: markdownToDoc(body), plainText: '' })
    expect(twice).toBe(once)
  })
})
