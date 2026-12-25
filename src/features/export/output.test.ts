import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { strFromU8, unzipSync } from 'fflate'
import { createCollection, createNote, createSource, db } from '../../data'
import { markdownToDoc } from '../../components/notes/markdownImport'
import type { CitableSource } from '../citation'
import { renderDocx } from './docx'
import { renderHtml } from './html'
import { loadExportData } from './load'
import { renderMarkdown } from './markdown'
import { buildDocument, type NoteLike } from './model'

const t = (text: string, ...marks: unknown[]) => ({
  type: 'text',
  text,
  marks: marks.map((m) => (typeof m === 'string' ? { type: m } : m)),
})
const p = (...content: unknown[]) => ({ type: 'paragraph', content })
const doc = (...content: unknown[]) => ({ type: 'doc', content })
const note = (content: unknown): NoteLike => ({ title: 'N', kind: 'free', content, plainText: '', createdAt: 1 })
const build = (content: unknown) =>
  buildDocument({ title: 'D', exportedAt: new Date(0), sources: [], looseNotes: [note(content)] }, { style: 'apa', grouping: 'source', includePages: true })
const cite = (extra: Partial<CitableSource>): CitableSource => ({
  type: 'book',
  title: 'Derleme',
  authors: [],
  year: 2020,
  publisher: 'Y',
  ...extra,
})

beforeEach(async () => {
  await Promise.all(db.tables.map((tbl) => tbl.clear()))
})

describe('export output fidelity', () => {
  it('preserves link targets, highlight marks, inline code and code blocks across formats', async () => {
    const content = doc(
      p(
        t('site', { type: 'link', attrs: { href: 'https://ornek.org/x' } }),
        t(' ve '),
        t('vurgu', { type: 'highlight', attrs: { color: '#fff3b0' } }),
        t(' '),
        t('x = 1', 'code'),
      ),
      { type: 'codeBlock', content: [t('# yorum\nif x:\n    y()')] },
    )
    const d = build(content)
    const md = renderMarkdown(d)
    expect(md).toContain('[site](https://ornek.org/x)')
    expect(md).toContain('==vurgu==')
    expect(md).toContain('`x = 1`')
    expect(md).toContain('```\n# yorum\nif x:\n    y()\n```')
    // Re-importing the code block keeps it as codeBlock rather than a heading.
    const body = md.split('### 1 N\n\n')[1]
    const round = markdownToDoc(body) as { content: { type: string }[] }
    expect(round.content.map((b) => b.type)).toEqual(['paragraph', 'codeBlock'])

    const html = renderHtml(d)
    expect(html).toContain('<a href="https://ornek.org/x">site</a>')
    expect(html).toContain('<mark style="background:#fff3b0">vurgu</mark>')
    expect(html).toContain('<code>x = 1</code>')
    expect(html).toContain('<pre><code># yorum\nif x:\n    y()</code></pre>')

    const docxBlob = await renderDocx(d)
    const xml = strFromU8(unzipSync(new Uint8Array(await docxBlob.arrayBuffer()))['word/document.xml'])
    expect(xml).toContain('w:hyperlink')
    expect(xml).toContain('fff3b0')
    expect(xml).toContain('Consolas')
  })

  it('keeps list items inside table cells separated', () => {
    const li = (s: string) => ({ type: 'listItem', content: [p(t(s))] })
    const content = doc({
      type: 'table',
      content: [{ type: 'tableRow', content: [{ type: 'tableCell', content: [{ type: 'bulletList', content: [li('elma'), li('armut')] }] }] }],
    })
    const html = renderHtml(build(content))
    expect(html).toContain('elma<br>armut')
    expect(html).not.toContain('elmaarmut')
  })

  it('escapes Markdown block starters and keeps multi-paragraph list items separate on round trip', () => {
    const paraDoc = doc(p(t('1923. yılda kuruldu')), p(t('# işareti')), p(t('- tire')))
    const paraBody = renderMarkdown(build(paraDoc)).split('### 1 N\n\n')[1]
    const parsedParas = markdownToDoc(paraBody) as { content: { type: string }[] }
    expect(parsedParas.content.map((b) => b.type)).toEqual(['paragraph', 'paragraph', 'paragraph'])

    const listDoc = doc({ type: 'bulletList', content: [{ type: 'listItem', content: [p(t('birinci')), p(t('ikinci'))] }] })
    const listBody = renderMarkdown(build(listDoc)).split('### 1 N\n\n')[1]
    const parsedList = markdownToDoc(listBody)
    expect(JSON.stringify(parsedList)).not.toContain('birinci ikinci')
  })

  it('sorts bibliography ignoring quotes and placing single-author works before multi-author ones, with italics', async () => {
    const src = (title: string, x: Partial<CitableSource>) => ({ id: title, title, citable: cite({ title, ...x }), notes: [] })
    const d = buildDocument(
      {
        title: 'D',
        exportedAt: new Date(0),
        looseNotes: [],
        sources: [
          src('Zaman', { type: 'article', journal: 'J' }),
          src('Huzur', { authors: ['Ali Ak'] }),
          src('A', { authors: ['Ali Ak', 'Can Er'] }),
        ],
      },
      { style: 'chicago', grouping: 'source', includePages: true },
    )
    expect(d.bibliography[0]).toMatch(/^Ak, Ali\. /)
    expect(d.bibliography[1]).toMatch(/^Ak, Ali, ve Can Er\. /)
    expect(d.bibliography[2]).toContain('Zaman')

    const html = renderHtml(d)
    expect(html).toContain('<i>Huzur</i>')
    expect(renderMarkdown(d)).toContain('*Huzur*')
    const docxBlob = await renderDocx(d)
    const xml = strFromU8(unzipSync(new Uint8Array(await docxBlob.arrayBuffer()))['word/document.xml'])
    expect(xml).toContain('<w:i/>')
  })

  it('shelf export keeps notes whose book is not on the shelf and attaches their source & citation', async () => {
    const shelf = await createCollection({ name: 'Raf' })
    const src = await createSource({ type: 'book', title: 'Kitap', authors: ['Ali Ak'], year: 2020 })
    await createNote({ title: 'Rafta', sourceId: src.id, collectionIds: [shelf.id], pageStart: 12 })
    const withoutKids = await loadExportData({ kind: 'collection', collectionId: shelf.id }, { includeChildren: false })
    const d = buildDocument({ ...withoutKids, exportedAt: new Date(0) }, { style: 'apa', grouping: 'source', includePages: true })
    expect(withoutKids.sources).toHaveLength(1)
    expect(withoutKids.sources[0].notes).toHaveLength(1)
    expect(d.sections[0].heading).toContain('Kitap')
    expect(d.bibliography).toHaveLength(1)
    expect(d.bibliography[0]).toContain('Ak, A.')
  })
})
