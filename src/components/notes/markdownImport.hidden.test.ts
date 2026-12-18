import { describe, expect, it } from 'vitest'
import { markdownToDoc } from './markdownImport'

type N = Record<string, unknown>

/** Canonical form: drop null/undefined attrs, empty attrs/marks/content, sort marks, merge equal adjacent text. */
function norm(n: unknown): unknown {
  if (Array.isArray(n)) {
    const out: N[] = []
    for (const c of n.map(norm) as N[]) {
      const prev = out[out.length - 1]
      if (prev && prev.type === 'text' && c.type === 'text' && JSON.stringify(prev.marks ?? []) === JSON.stringify(c.marks ?? [])) {
        prev.text = String(prev.text) + String(c.text)
      } else out.push(c)
    }
    return out
  }
  if (!n || typeof n !== 'object') return n
  const o = n as N
  const r: N = { type: o.type }
  if (o.text !== undefined) r.text = o.text
  if (o.attrs && typeof o.attrs === 'object') {
    const a: N = {}
    for (const [k, v] of Object.entries(o.attrs as N)) {
      if (v === null || v === undefined) continue
      if (o.type === 'orderedList' && k === 'start' && v === 1) continue
      if (o.type === 'orderedList' && k === 'type') continue
      if ((k === 'colspan' || k === 'rowspan') && v === 1) continue
      if (k === 'colwidth' || k === 'textAlign') continue
      a[k] = v
    }
    if (Object.keys(a).length) r.attrs = a
  }
  if (Array.isArray(o.marks) && o.marks.length) {
    r.marks = (o.marks as N[])
      .map((m) => {
        const mm: N = { type: m.type }
        if (m.type === 'link' && m.attrs) mm.attrs = { href: (m.attrs as N).href }
        return mm
      })
      .sort((a, b) => String(a.type).localeCompare(String(b.type)))
  }
  if (Array.isArray(o.content) && o.content.length) r.content = norm(o.content)
  return r
}

const doc = (md: string) => norm(markdownToDoc(md)) as N
const body = (md: string) => (doc(md).content ?? []) as N[]
const t = (text: string, ...marks: string[]) => (marks.length ? { type: 'text', text, marks: marks.sort().map((type) => ({ type })) } : { type: 'text', text })
const p = (...content: N[]) => (content.length ? { type: 'paragraph', content } : { type: 'paragraph' })
const li = (...content: N[]) => ({ type: 'listItem', content })

describe('hidden: markdownToDoc', () => {
  it('empty input gives one empty paragraph', () => {
    expect(doc('')).toEqual({ type: 'doc', content: [p()] })
    expect(doc('\n\n  \n')).toEqual({ type: 'doc', content: [p()] })
  })
  it('headings 1-6, trailing hashes dropped, # without space is text', () => {
    expect(body('# Bir\n## İki ##\n###### Altı\n#etiket')).toEqual([
      { type: 'heading', attrs: { level: 1 }, content: [t('Bir')] },
      { type: 'heading', attrs: { level: 2 }, content: [t('İki')] },
      { type: 'heading', attrs: { level: 6 }, content: [t('Altı')] },
      p(t('#etiket')),
    ])
  })
  it('soft line breaks join with a space; blank lines split paragraphs; CRLF', () => {
    expect(body('bir\r\niki\r\n\r\nüç')).toEqual([p(t('bir iki')), p(t('üç'))])
  })
  it('two trailing spaces or a backslash make a hard break', () => {
    expect(body('a  \nb\\\nc')).toEqual([p(t('a'), { type: 'hardBreak' }, t('b'), { type: 'hardBreak' }, t('c'))])
  })
  it('bold, italic, strike, code, underline, highlight', () => {
    expect(body('**k** __k2__ *i* _i2_ ~~s~~ `c` <u>u</u> ==h==')).toEqual([
      p(t('k', 'bold'), t(' '), t('k2', 'bold'), t(' '), t('i', 'italic'), t(' '), t('i2', 'italic'), t(' '), t('s', 'strike'), t(' '), t('c', 'code'), t(' '), t('u', 'underline'), t(' '), t('h', 'highlight')),
    ])
  })
  it('nested emphasis', () => {
    expect(body('***iki*** ve **kalın *eğik* kalın**')).toEqual([
      p(t('iki', 'bold', 'italic'), t(' ve '), t('kalın ', 'bold'), t('eğik', 'bold', 'italic'), t(' kalın', 'bold')),
    ])
  })
  it('code spans are literal', () => {
    expect(body('`**değil**` ve `a_b_c`')).toEqual([p(t('**değil**', 'code'), t(' ve '), t('a_b_c', 'code'))])
  })
  it('backslash escapes and lone markers stay text', () => {
    expect(body('\\*yıldız\\* 2 * 3 = 6 snake_case_word')).toEqual([p(t('*yıldız* 2 * 3 = 6 snake_case_word'))])
  })
  it('links, with marks inside', () => {
    expect(body('[site](https://ornek.com) ve [**kalın**](https://a.b)')).toEqual([
      p(
        { type: 'text', text: 'site', marks: [{ type: 'link', attrs: { href: 'https://ornek.com' } }] },
        t(' ve '),
        { type: 'text', text: 'kalın', marks: [{ type: 'bold' }, { type: 'link', attrs: { href: 'https://a.b' } }] },
      ),
    ])
  })
  it('bullet lists with -, * and +', () => {
    expect(body('- a\n* b\n+ c')).toEqual([{ type: 'bulletList', content: [li(p(t('a'))), li(p(t('b'))), li(p(t('c')))] }])
  })
  it('ordered lists keep their start number', () => {
    expect(body('1. a\n2. b')).toEqual([{ type: 'orderedList', content: [li(p(t('a'))), li(p(t('b')))] }])
    expect(body('3) c\n4) d')).toEqual([{ type: 'orderedList', attrs: { start: 3 }, content: [li(p(t('c'))), li(p(t('d')))] }])
  })
  it('nested lists by indentation (2 or 4 spaces, tab)', () => {
    const want = [
      {
        type: 'bulletList',
        content: [li(p(t('a')), { type: 'orderedList', content: [li(p(t('a1'))), li(p(t('a2')))] }), li(p(t('b')))],
      },
    ]
    expect(body('- a\n  1. a1\n  2. a2\n- b')).toEqual(want)
    expect(body('- a\n    1. a1\n    2. a2\n- b')).toEqual(want)
    expect(body('- a\n\t1. a1\n\t2. a2\n- b')).toEqual(want)
  })
  it('three levels deep', () => {
    expect(body('- a\n  - b\n    - c')).toEqual([
      { type: 'bulletList', content: [li(p(t('a')), { type: 'bulletList', content: [li(p(t('b')), { type: 'bulletList', content: [li(p(t('c')))] })] })] },
    ])
  })
  it('a list item continuation line joins its paragraph', () => {
    expect(body('- uzun bir\n  madde')).toEqual([{ type: 'bulletList', content: [li(p(t('uzun bir madde')))] }])
  })
  it('task lists', () => {
    expect(body('- [ ] yap\n- [x] bitti\n- [X] Bitti')).toEqual([
      {
        type: 'taskList',
        content: [
          { type: 'taskItem', attrs: { checked: false }, content: [p(t('yap'))] },
          { type: 'taskItem', attrs: { checked: true }, content: [p(t('bitti'))] },
          { type: 'taskItem', attrs: { checked: true }, content: [p(t('Bitti'))] },
        ],
      },
    ])
  })
  it('a paragraph right after a list ends the list', () => {
    expect(body('- a\n\nmetin')).toEqual([{ type: 'bulletList', content: [li(p(t('a')))] }, p(t('metin'))])
  })
  it('blockquotes, multi-line and nested, may hold other blocks', () => {
    expect(body('> bir\n> iki\n>\n> - m')).toEqual([
      { type: 'blockquote', content: [p(t('bir iki')), { type: 'bulletList', content: [li(p(t('m')))] }] },
    ])
    expect(body('> a\n>> b')).toEqual([{ type: 'blockquote', content: [p(t('a')), { type: 'blockquote', content: [p(t('b'))] }] }])
  })
  it('fenced code blocks keep content verbatim, with or without a language', () => {
    expect(body('```ts\nconst a = **1**\n  girinti\n```')).toEqual([
      { type: 'codeBlock', attrs: { language: 'ts' }, content: [t('const a = **1**\n  girinti')] },
    ])
    expect(body('```\n```')).toEqual([{ type: 'codeBlock' }])
    expect(body('~~~\nx\n~~~')).toEqual([{ type: 'codeBlock', content: [t('x')] }])
  })
  it('an unclosed fence runs to the end without throwing', () => {
    expect(body('```\nkod\ndevam')).toEqual([{ type: 'codeBlock', content: [t('kod\ndevam')] }])
  })
  it('horizontal rules', () => {
    expect(body('a\n\n---\n\n***\n\n___\nb')).toEqual([p(t('a')), { type: 'horizontalRule' }, { type: 'horizontalRule' }, { type: 'horizontalRule' }, p(t('b'))])
  })
  it('GFM tables: header row as tableHeader, others tableCell, inline marks inside', () => {
    const cell = (type: string, ...c: N[]) => ({ type, content: [p(...c)] })
    expect(body('| Ad | Yıl |\n| --- | :-: |\n| **Kant** | 1781 |')).toEqual([
      {
        type: 'table',
        content: [
          { type: 'tableRow', content: [cell('tableHeader', t('Ad')), cell('tableHeader', t('Yıl'))] },
          { type: 'tableRow', content: [cell('tableCell', t('Kant', 'bold')), cell('tableCell', t('1781'))] },
        ],
      },
    ])
  })
  it('a pipe line without a delimiter row is a paragraph', () => {
    expect(body('a | b')).toEqual([p(t('a | b'))])
  })
  it('mixed document keeps order', () => {
    const d = body('# Başlık\n\nGiriş **metni**.\n\n> alıntı\n\n1. bir\n2. iki\n\n```\nx\n```\n\n---\n\nSon.')
    expect(d.map((n) => n.type)).toEqual(['heading', 'paragraph', 'blockquote', 'orderedList', 'codeBlock', 'horizontalRule', 'paragraph'])
  })
  it('never throws on odd input and always returns a doc', () => {
    for (const s of ['**', '[', '[a](', '`', '> ', '- ', '1.', '|', '| a |\n| - |', '***', '~~~', '<u>', '==', '\\']) {
      const d = markdownToDoc(s) as N
      expect(d.type).toBe('doc')
      expect(Array.isArray(d.content) && (d.content as unknown[]).length > 0).toBe(true)
    }
  })
  it('a large document is fast', () => {
    const big = Array.from({ length: 2000 }, (_, i) => `- madde **${i}** [l](https://x.y/${i})\n  - alt *${i}*`).join('\n')
    const t0 = performance.now()
    markdownToDoc(big)
    expect(performance.now() - t0).toBeLessThan(1500)
  })
})
