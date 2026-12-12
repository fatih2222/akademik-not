import { describe, expect, it } from 'vitest'
import { renderHtml, renderNotesHtml } from './html'
import { renderMarkdown } from './markdown'
import { buildDocument, contentToBlocks, hasOwnNumber, placeTree, type ExportInput, type NoteLike } from './model'

const para = (...content: unknown[]) => ({ type: 'paragraph', content })
const text = (t: string) => ({ type: 'text', text: t })
const link = (noteId: string, label = 'x') => ({ type: 'noteLink', attrs: { noteId, label } })
const docOf = (...content: unknown[]) => ({ type: 'doc', content })

const mk = (id: string, title: string, extra: Partial<NoteLike> = {}): NoteLike => ({
  id,
  title,
  kind: 'thought',
  content: docOf(para(text(`${title} metni`))),
  plainText: `${title} metni`,
  createdAt: 1000 + Number(id.replace(/\D/g, '') || 0),
  tags: [],
  ...extra,
})

const OPTS = { style: 'apa' as const, grouping: 'source' as const, includePages: true, includeTags: true }
const book = { id: 's', title: 'Kitap', citable: { type: 'book' as const, title: 'Kitap', authors: ['A B'], year: 1964 } }

describe('hasOwnNumber', () => {
  it.each(['1. Bölüm — Osmanlı', '2.3 Alt başlık', 'I. Kısım', '3) Madde', '  4 Dört'])('detects %s', (t) => {
    expect(hasOwnNumber(t)).toBe(true)
  })
  it.each(['1856 Islahat Fermanı', 'Bölüm 1', 'Tanzimat', 'Cilt', 'Kant 1781', ''])('ignores %s', (t) => {
    expect(hasOwnNumber(t)).toBe(false)
  })
})

describe('placeTree', () => {
  it('orders a tree with relative numbers and survives cycles', () => {
    const notes = [
      mk('n1', 'A', { pageStart: 5 }),
      mk('n2', 'A1', { parentId: 'n1', position: 2 }),
      mk('n3', 'A0', { parentId: 'n1', position: 1 }),
      mk('n4', 'A0a', { parentId: 'n3' }),
      mk('n5', 'B', { pageStart: 9 }),
      mk('n6', 'C1', { parentId: 'n7' }),
      mk('n7', 'C2', { parentId: 'n6' }),
    ]
    const placed = placeTree(notes).map((p) => `${p.number} ${p.note.title}`)
    expect(placed.slice(0, 5)).toEqual(['1 A', '1.1 A0', '1.1.1 A0a', '1.2 A1', '2 B'])
    expect(placed).toHaveLength(7)
  })
})

describe('buildDocument tree', () => {
  const input: ExportInput = {
    title: 'Kitap',
    exportedAt: new Date(2026, 0, 1),
    sources: [{ ...book, notes: [
      mk('n1', '1. Bölüm — Giriş', { pageStart: 1 }),
      mk('n2', 'Alt konu', { parentId: 'n1' }),
      mk('n3', 'Vurgu', { kind: 'quote', pageStart: 3, pdfAnchor: { page: 3, rects: [], selectedText: 'v' } as never }),
    ] }],
    looseNotes: [],
  }

  it('nests sub-notes, skips numbers on numbered titles and splits highlights', () => {
    const d = buildDocument(input, OPTS)
    expect(d.sections[0].notes.map((n) => [n.title, n.depth, n.number])).toEqual([
      ['1. Bölüm — Giriş', 0, undefined],
      ['Alt konu', 1, '1.1'],
    ])
    expect(d.sections[0].sub?.[0].heading).toBe('Vurgular')
    expect(d.sections[0].sub?.[0].notes[0].title).toBe('Vurgu')
    const html = renderHtml(d)
    expect(html).toContain('İçindekiler')
    expect(html).toContain('<h4 class="nh">1.1 Alt konu</h4>')
    expect(html).toContain('<h3>Vurgular</h3>')
    expect(renderMarkdown(d)).toContain('#### 1.1 Alt konu')
  })

  it('numbering off adds no numbers', () => {
    const d = buildDocument(input, { ...OPTS, numbering: false })
    expect(d.sections[0].notes[1].number).toBeUndefined()
  })

  it('a shelf without sources has no section heading', () => {
    const d = buildDocument({ ...input, sources: [], looseNotes: [mk('n9', 'Serbest not', { kind: 'free' })] }, OPTS)
    expect(d.sections[0].heading).toBe('')
    const html = renderHtml(d)
    expect(html).not.toContain('Kaynaksız')
    expect(html).not.toContain('Serbest:')
    expect(html).toContain('<h3>1 Serbest not</h3>')
  })
})

describe('note links', () => {
  const content = docOf(para(text('Ayrıca bkz. '), link('t1', 'eski'), text(' ile karşılaştırınız.'), link('gone')))

  it('uses the target title, or marks deleted notes', () => {
    const blocks = contentToBlocks(content, { includePages: true, linkTitles: new Map([['t1', 'Tanzimat Fermanı']]) })
    const runs = blocks[0].type === 'paragraph' ? blocks[0].runs : []
    expect(runs.map((r) => r.text).join('')).toBe('Ayrıca bkz. Tanzimat Fermanı ile karşılaştırınız.(silinmiş not)')
    expect(runs.find((r) => r.noteLink)).toMatchObject({ noteLink: 't1' })
  })

  it('falls back to the label without a title map', () => {
    const blocks = contentToBlocks(content, { includePages: true })
    expect(blocks[0].type === 'paragraph' && blocks[0].runs[1].text).toBe('eski')
  })

  it('renders anchors inside the document, plain italics outside, [[ ]] in Markdown', () => {
    const titles = new Map([['t1', 'Tanzimat Fermanı']])
    const d = buildDocument(
      { title: 'T', exportedAt: new Date(2026, 0, 1), sources: [], looseNotes: [mk('n1', 'Not', { content }), mk('t1', 'Tanzimat Fermanı')], linkTitles: titles },
      OPTS,
    )
    const html = renderHtml(d)
    expect(html).toContain('<a class="nl" href="#n-t1">→ Tanzimat Fermanı</a>')
    expect(html).toContain('(silinmiş not)')
    expect(renderMarkdown(d)).toContain('[[Tanzimat Fermanı]]')
    const only = buildDocument({ title: 'T', exportedAt: new Date(2026, 0, 1), sources: [], looseNotes: [mk('n1', 'Not', { content })], linkTitles: titles }, OPTS)
    const page = renderNotesHtml([{ note: only.sections[0].notes[0], title: 'Not' }], 'Not')
    expect(page).toContain('<em>Tanzimat Fermanı</em>')
    expect(page).not.toContain('href="#n-t1"')
  })
})

describe('export consistency', () => {
  const hl = { page: 3, rects: [], selectedText: 'v' } as never
  const notes = [
    mk('n1', 'Bölüm', { pageStart: 1 }),
    mk('n2', '1.1 Alt', { parentId: 'n1' }),
    mk('n3', 'Vurgu', { kind: 'quote', parentId: 'n2', pdfAnchor: hl }),
    mk('n4', '1.2 Diğer', { parentId: 'n1' }),
  ]
  it('numbers a highlight child below its parent and leaves the top note unnumbered', () => {
    const d = buildDocument({ title: 'K', exportedAt: new Date(2026, 0, 1), sources: [{ ...book, notes }], looseNotes: [] }, OPTS)
    expect(d.sections[0].notes.map((n) => [n.title, n.number])).toEqual([
      ['Bölüm', undefined],
      ['1.1 Alt', undefined],
      ['Vurgu', '1.1.1'],
      ['1.2 Diğer', undefined],
    ])
  })
  it('uses "Title — Author (year)" as section heading and keeps the citation separately', () => {
    const d = buildDocument({ title: 'K', exportedAt: new Date(2026, 0, 1), sources: [{ ...book, notes }], looseNotes: [] }, OPTS)
    expect(d.sections[0].heading).toBe('Kitap — A B (1964)')
    expect(d.sections[0].citation).toContain('1964')
    const noYear = buildDocument({ title: 'K', exportedAt: new Date(2026, 0, 1), sources: [{ ...book, citable: { ...book.citable, year: undefined }, notes }], looseNotes: [] }, OPTS)
    expect(noYear.sections[0].heading).toBe('Kitap — A B')
  })
  it('starts long sub-notes on a new page and keeps short ones inline', () => {
    const long = { type: 'doc', content: Array.from({ length: 9 }, (_, i) => para(text(`satır ${i}`))) }
    const input = { title: 'K', exportedAt: new Date(2026, 0, 1), sources: [{ ...book, notes: [mk('n1', 'Üst'), mk('n2', 'Uzun alt', { parentId: 'n1', content: long }), mk('n3', 'Kısa alt', { parentId: 'n1' })] }], looseNotes: [] }
    const html = renderHtml(buildDocument(input, OPTS))
    expect(html).toMatch(/<article class="note brk" id="n-n2">/)
    expect(html).toMatch(/<article class="note short" id="n-n3">/)
  })
})
