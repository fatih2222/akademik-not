import { describe, expect, it } from 'vitest'
import { escapeHtml, renderHtml, renderNoteHtml } from './html'
import { buildDocument, contentToBlocks, type ExportDocument, type ExportNote } from './model'
import { renderMarkdown } from './markdown'

const doc = (content: unknown) => ({ type: 'doc', content })
const p = (...content: unknown[]) => ({ type: 'paragraph', content })
const t = (text: string, ...marks: string[]) => ({ type: 'text', text, marks: marks.map((type) => ({ type })) })
const opts = { includePages: true }

function docWith(blocks: ExportNote['blocks'], extra: Partial<ExportNote> = {}): ExportDocument {
  return {
    title: 'Başlık',
    dateLabel: '1 Ocak 2026',
    bibliography: ['Kant, I. (1781). Saf Aklın Eleştirisi.'],
    sections: [{ heading: 'Kitap', notes: [{ title: 'Not', kindLabel: 'Düşünce', tags: [], blocks, ...extra }] }],
  }
}

describe('escapeHtml', () => {
  it('escapes markup and quotes', () => {
    expect(escapeHtml(`<b a="1">&'</b>`)).toBe('&lt;b a=&quot;1&quot;&gt;&amp;&#39;&lt;/b&gt;')
  })
})

describe('renderHtml', () => {
  it('escapes title, headings, note text, tags and bibliography', () => {
    const d = docWith([{ type: 'paragraph', runs: [{ text: '<script>alert(1)</script>' }] }], { tags: ['a&b'] })
    d.title = '<img src=x onerror=1>'
    d.sections[0].heading = '<h>'
    d.bibliography = ['<u>']
    const html = renderHtml(d)
    expect(html).not.toContain('<script>')
    expect(html).not.toContain('<img')
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
    expect(html).toContain('<title>&lt;img src=x onerror=1&gt;</title>')
    expect(html).toContain('a&amp;b')
    expect(html).toContain('&lt;u&gt;')
  })

  it('has title, date, A4 page rule and Turkish text', () => {
    const html = renderHtml(docWith([{ type: 'paragraph', runs: [{ text: 'Çalışma ğüşiöı İ' }] }]))
    expect(html).toContain('<h1>Başlık</h1>')
    expect(html).toContain('Dışa aktarma tarihi: 1 Ocak 2026')
    expect(html).toContain('size: A4')
    expect(html).toContain('lang="tr"')
    expect(html).toContain('Çalışma ğüşiöı İ')
    expect(html).toContain('<h2>Kaynakça</h2>')
  })

  it('renders note head, meta line, marks and line breaks', () => {
    const html = renderHtml(
      docWith(
        [
          {
            type: 'paragraph',
            runs: [{ text: 'a', bold: true }, { text: 'b', italic: true }, { text: 'c', underline: true }, { text: 'd', strike: true }, { text: '\n' }, { text: 'e' }],
          },
        ],
        { pages: 's. 3–4', tags: ['x', 'y'] },
      ),
    )
    expect(html).toContain('<h3>Düşünce: Not</h3>')
    expect(html).toContain('<p class="meta">s. 3–4 · Etiketler: x, y</p>')
    expect(html).toContain('<strong>a</strong><em>b</em><u>c</u><s>d</s><br>e')
  })

  it('renders headings below the note title, quotes and lists', () => {
    const html = renderHtml(
      docWith([
        { type: 'heading', level: 3, runs: [{ text: 'H' }] },
        { type: 'quote', blocks: [{ type: 'paragraph', runs: [{ text: 'Q' }] }] },
        { type: 'list', ordered: true, start: 3, items: [[{ type: 'paragraph', runs: [{ text: 'one' }] }]] },
        { type: 'list', ordered: false, start: 1, items: [[{ type: 'paragraph', runs: [{ text: 'dot' }] }]] },
      ]),
    )
    expect(html).toContain('<h4>H</h4>')
    expect(html).toContain('<blockquote><p>Q</p></blockquote>')
    expect(html).toContain('<ol start="3"><li><p>one</p></li></ol>')
    expect(html).toContain('<ul><li><p>dot</p></li></ul>')
  })

  it('renders tables as real tables with header cells', () => {
    const content = doc([
      {
        type: 'table',
        content: [
          { type: 'tableRow', content: [{ type: 'tableHeader', content: [p(t('Ad'))] }, { type: 'tableHeader', content: [p(t('Yaş'))] }] },
          { type: 'tableRow', content: [{ type: 'tableCell', content: [p(t('Ali', 'bold'))] }, { type: 'tableCell', content: [p()] }] },
        ],
      },
    ])
    const html = renderHtml(docWith(contentToBlocks(content, opts)))
    expect(html).toContain('<table><tr><th>Ad</th><th>Yaş</th></tr><tr><td><strong>Ali</strong></td><td></td></tr></table>')
  })

  it('renders drawings as inline SVG paths scaled to the page', () => {
    const content = doc([
      { type: 'drawing', attrs: { height: 300, strokes: [{ t: 'pen', c: 'red', w: 5, p: [10, 10, 0.5, 100, 50, 0.5, 200, 20, 0.5] }] } },
    ])
    const html = renderHtml(docWith(contentToBlocks(content, opts)))
    expect(html).toContain('<svg')
    expect(html).toContain('viewBox="0 0 1000 300"')
    expect(html).toContain('<path d="M')
    expect(html).toContain('#b3261e')
  })

  it('shows an empty-state line for sections without notes', () => {
    const d = docWith([])
    d.sections[0].notes = []
    expect(renderHtml(d)).toContain('Bu kaynak için henüz not yok.')
  })
})

describe('renderNoteHtml', () => {
  it('prints title, citation, meta and body of one note', () => {
    const note: ExportNote = { title: 'N', kindLabel: 'Serbest', pages: 's. 2', tags: ['t'], blocks: [{ type: 'paragraph', runs: [{ text: 'Gövde' }] }] }
    const html = renderNoteHtml(note, 'Not Başlığı', 'Kant (1781)')
    expect(html).toContain('<h1>Not Başlığı</h1>')
    expect(html).toContain('<p class="meta">Kant (1781)</p>')
    expect(html).toContain('s. 2 · Etiketler: t')
    expect(html).toContain('<p>Gövde</p>')
  })
})

describe('model: tables and drawings in other formats', () => {
  it('markdown keeps the "a | b" row and marks a drawing', () => {
    const content = doc([
      { type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableCell', content: [p(t('a'))] }, { type: 'tableCell', content: [p(t('b'))] }] }] },
      { type: 'drawing', attrs: { height: 200, strokes: [{ t: 'pen', c: 'ink', w: 5, p: [0, 0, 1, 5, 5, 1] }] } },
      { type: 'drawing', attrs: { strokes: [] } },
    ])
    const d = buildDocument(
      {
        title: 'T',
        exportedAt: new Date(2026, 0, 1),
        sources: [],
        looseNotes: [{ title: 'n', kind: 'free', content, plainText: '', pageStart: null, pageEnd: null, createdAt: 1, tags: [] } as never],
      },
      { style: 'apa', grouping: 'source', includePages: true, includeTags: true },
    )
    const md = renderMarkdown(d)
    expect(md).toContain('a | b')
    expect(md.match(/\[Çizim\]/g)).toHaveLength(1)
  })
})
