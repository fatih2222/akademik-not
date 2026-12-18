import { describe, expect, it } from 'vitest'
import { markdownToDoc } from './markdownImport'
import { noteToMarkdown } from './content'
import { norm } from './norm'

type N = Record<string, unknown>
const body = (md: string) => ((norm(markdownToDoc(md)) as N).content ?? []) as N[]
const t = (text: string, ...marks: string[]) => (marks.length ? { type: 'text', text, marks: marks.sort().map((type) => ({ type })) } : { type: 'text', text })
const p = (...content: N[]) => ({ type: 'paragraph', content })
const li = (...content: N[]) => ({ type: 'listItem', content })
const link = (text: string, href: string, ...marks: string[]) => ({ type: 'text', text, marks: [...marks.map((type) => ({ type })), { type: 'link', attrs: { href } }].sort((a, b) => a.type.localeCompare(b.type)) })

/** Export with the app's own exporter, drop the title line, import back: must give the same body. */
function roundTrip(content: N[]) {
  const md = noteToMarkdown({ title: 'T', content: { type: 'doc', content }, plainText: '' }).replace(/^# T\n\n/, '')
  expect(body(md), md).toEqual(norm(content))
}

describe('hard: round trip through noteToMarkdown', () => {
  it('marks', () => roundTrip([p(t('a '), t('b', 'bold'), t(' '), t('c', 'italic'), t(' '), t('d', 'strike'), t(' '), t('e', 'code'), t(' '), t('f', 'highlight'), t(' '), link('g', 'https://x.org/a?b=1'))]))
  it('nested mixed lists', () =>
    roundTrip([
      { type: 'orderedList', attrs: { start: 4 }, content: [li(p(t('dört')), { type: 'bulletList', content: [li(p(t('alt')), { type: 'orderedList', content: [li(p(t('derin')))] })] }), li(p(t('beş')))] },
    ]))
  it('task list', () => roundTrip([{ type: 'taskList', content: [{ type: 'taskItem', attrs: { checked: true }, content: [p(t('ok', 'bold'))] }, { type: 'taskItem', attrs: { checked: false }, content: [p(t('değil'))] }] }]))
  it('blockquote holding heading, paragraphs and a list', () =>
    roundTrip([{ type: 'blockquote', content: [{ type: 'heading', attrs: { level: 3 }, content: [t('Kaynak')] }, p(t('bir')), p(t('iki')), { type: 'bulletList', content: [li(p(t('m')))] }] }]))
  it('code block, rule, table', () =>
    roundTrip([
      { type: 'codeBlock', content: [t('if (a) {\n  b()\n}\n\n- değil liste')] },
      { type: 'horizontalRule' },
      { type: 'table', content: [
        { type: 'tableRow', content: [{ type: 'tableHeader', content: [p(t('Yazar'))] }, { type: 'tableHeader', content: [p(t('Eser'))] }] },
        { type: 'tableRow', content: [{ type: 'tableCell', content: [p(t('Kant', 'italic'))] }, { type: 'tableCell', content: [p(t('Kritik ==', 'bold'))] }] },
      ] },
      p(t('son')),
    ]))
})

describe('hard: edge cases within the spec', () => {
  it('URL with parentheses (Wikipedia style)', () => {
    expect(body('[Kant](https://tr.wikipedia.org/wiki/Kant_(filozof)) okudum')).toEqual([p(link('Kant', 'https://tr.wikipedia.org/wiki/Kant_(filozof)'), t(' okudum'))])
  })
  it('adjacent and interleaved emphasis', () => {
    expect(body('**a**b*c*')).toEqual([p(t('a', 'bold'), t('b'), t('c', 'italic'))])
    expect(body('*eğik **ikisi** eğik*')).toEqual([p(t('eğik ', 'italic'), t('ikisi', 'bold', 'italic'), t(' eğik', 'italic'))])
  })
  it('Turkish letters inside emphasis and intraword underscores', () => {
    expect(body('**ŞĞÜİçö** ve _ığdır_ ama dosya_adı_burada')).toEqual([p(t('ŞĞÜİçö', 'bold'), t(' ve '), t('ığdır', 'italic'), t(' ama dosya_adı_burada'))])
  })
  it('emphasis inside a link inside emphasis', () => {
    expect(body('**bak [şu *yer*](https://a.b) bak**')).toEqual([p(t('bak ', 'bold'), link('şu ', 'https://a.b', 'bold'), link('yer', 'https://a.b', 'bold', 'italic'), t(' bak', 'bold'))])
  })
  it('a blank line between items keeps one list', () => {
    expect(body('- a\n\n- b')).toEqual([{ type: 'bulletList', content: [li(p(t('a'))), li(p(t('b')))] }])
  })
  it('ordered list resumes after a nested bullet', () => {
    expect(body('1. a\n   - x\n2. b')).toEqual([{ type: 'orderedList', content: [li(p(t('a')), { type: 'bulletList', content: [li(p(t('x')))] }), li(p(t('b')))] }])
  })
  it('escaped pipe and marks in table cells; short rows', () => {
    expect(body('| a | b |\n|---|---|\n| x \\| y | ==h== |\n| tek |')).toEqual([
      { type: 'table', content: [
        { type: 'tableRow', content: [{ type: 'tableHeader', content: [p(t('a'))] }, { type: 'tableHeader', content: [p(t('b'))] }] },
        { type: 'tableRow', content: [{ type: 'tableCell', content: [p(t('x | y'))] }, { type: 'tableCell', content: [p(t('h', 'highlight'))] }] },
        { type: 'tableRow', content: [{ type: 'tableCell', content: [p(t('tek'))] }, { type: 'tableCell', content: [{ type: 'paragraph' }] }] },
      ] },
    ])
  })
  it('heading and fence right after a paragraph line interrupt it', () => {
    expect(body('metin\n# Başlık\nmetin2\n```\nk\n```')).toEqual([p(t('metin')), { type: 'heading', attrs: { level: 1 }, content: [t('Başlık')] }, p(t('metin2')), { type: 'codeBlock', content: [t('k')] }])
  })
  it('a quote ends at a blank line', () => {
    expect(body('> a\n\nb')).toEqual([{ type: 'blockquote', content: [p(t('a'))] }, p(t('b'))])
  })
})
