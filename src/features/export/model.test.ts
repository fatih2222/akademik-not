import { describe, expect, it } from 'vitest'
import { contentToBlocks, buildDocument, exportFileName, noteBlocks, sortNotes, type NoteLike } from './model'
import { renderMarkdown } from './markdown'

const doc = (content: unknown) => ({ type: 'doc', content })
const p = (...content: unknown[]) => ({ type: 'paragraph', content })
const t = (text: string, ...marks: string[]) => ({ type: 'text', text, marks: marks.map((type) => ({ type })) })
const opts = { includePages: true }

describe('contentToBlocks', () => {
  it('maps paragraphs and marks to runs', () => {
    const blocks = contentToBlocks(doc([p(t('Bir '), t('kalın', 'bold'), t(' ve '), t('eğik', 'italic', 'underline'))]), opts)
    expect(blocks).toEqual([
      {
        type: 'paragraph',
        runs: [
          { text: 'Bir ' },
          { text: 'kalın', bold: true },
          { text: ' ve ' },
          { text: 'eğik', italic: true, underline: true },
        ],
      },
    ])
  })

  it('shifts heading levels under the note heading and clamps to 6', () => {
    const blocks = contentToBlocks(
      doc([
        { type: 'heading', attrs: { level: 1 }, content: [t('Başlık')] },
        { type: 'heading', attrs: { level: 6 }, content: [t('Küçük')] },
      ]),
      opts,
    )
    expect(blocks.map((b) => (b.type === 'heading' ? b.level : null))).toEqual([3, 6])
  })

  it('maps bullet and ordered lists, keeping the start number', () => {
    const blocks = contentToBlocks(
      doc([
        { type: 'bulletList', content: [{ type: 'listItem', content: [p(t('a'))] }] },
        {
          type: 'orderedList',
          attrs: { start: 4 },
          content: [{ type: 'listItem', content: [p(t('b'))] }, { type: 'listItem', content: [p(t('c'))] }],
        },
      ]),
      opts,
    )
    expect(blocks).toEqual([
      { type: 'list', ordered: false, start: 1, items: [[{ type: 'paragraph', runs: [{ text: 'a' }] }]] },
      {
        type: 'list',
        ordered: true,
        start: 4,
        items: [
          [{ type: 'paragraph', runs: [{ text: 'b' }] }],
          [{ type: 'paragraph', runs: [{ text: 'c' }] }],
        ],
      },
    ])
  })

  it('maps blockquote and pageQuote with "(s. N)" when pages are included', () => {
    const quote = { type: 'pageQuote', attrs: { page: 42 }, content: [t('Alıntı')] }
    const withPage = contentToBlocks(doc([quote]), { includePages: true })
    expect(withPage).toEqual([
      { type: 'quote', blocks: [{ type: 'paragraph', runs: [{ text: 'Alıntı' }, { text: ' (s. 42)' }] }] },
    ])
    const noPage = contentToBlocks(doc([quote]), { includePages: false })
    expect(noPage).toEqual([{ type: 'quote', blocks: [{ type: 'paragraph', runs: [{ text: 'Alıntı' }] }] }])
  })

  it('maps a plain blockquote containing paragraphs', () => {
    const blocks = contentToBlocks(doc([{ type: 'blockquote', content: [p(t('x'))] }]), opts)
    expect(blocks).toEqual([{ type: 'quote', blocks: [{ type: 'paragraph', runs: [{ text: 'x' }] }] }])
  })

  it('keeps the text of unknown nodes', () => {
    const blocks = contentToBlocks(doc([{ type: 'mysteryBlock', content: [t('gizemli metin')] }]), opts)
    expect(blocks).toEqual([{ type: 'paragraph', runs: [{ text: 'gizemli metin' }] }])
  })

  it('drops empty paragraphs and horizontal rules', () => {
    expect(contentToBlocks(doc([p(), { type: 'horizontalRule' }]), opts)).toEqual([])
  })

  it('reads legacy plain content and returns [] for malformed input', () => {
    expect(contentToBlocks({ type: 'plain', text: 'bir\n\niki' }, opts)).toEqual([
      { type: 'paragraph', runs: [{ text: 'bir' }] },
      { type: 'paragraph', runs: [{ text: 'iki' }] },
    ])
    expect(contentToBlocks(null, opts)).toEqual([])
    expect(contentToBlocks('metin', opts)).toEqual([])
  })
})

describe('noteBlocks', () => {
  it('falls back to plain text when the content has nothing usable', () => {
    expect(noteBlocks(doc([p()]), 'yedek metin', opts)).toEqual([
      { type: 'paragraph', runs: [{ text: 'yedek metin' }] },
    ])
  })
})

describe('buildDocument and markdown', () => {
  const base: NoteLike = {
    title: '',
    kind: 'quote',
    content: null,
    plainText: '',
    pageStart: undefined,
    pageEnd: undefined,
    createdAt: Date.UTC(2026, 2, 1),
    tags: ['felsefe'],
  }
  const notes: NoteLike[] = [
    { ...base, title: 'Son', pageStart: 30, content: doc([p(t('otuz'))]), plainText: 'otuz' },
    {
      ...base,
      title: 'İlk',
      kind: 'thought',
      pageStart: 12,
      pageEnd: 14,
      content: doc([{ type: 'pageQuote', attrs: { page: 12 }, content: [t('Kant')] }]),
      plainText: 'Kant',
    },
  ]
  const exported = buildDocument(
    {
      title: 'Saf Aklın Eleştirisi',
      exportedAt: new Date(2026, 11, 11),
      looseNotes: [],
      sources: [
        {
          id: 's1',
          title: 'Saf Aklın Eleştirisi',
          citable: { type: 'book', title: 'Saf Aklın Eleştirisi', authors: ['Immanuel Kant'], year: 1781 },
          notes,
        },
      ],
    },
    { style: 'apa', grouping: 'source', includePages: true, includeTags: true },
  )

  it('orders notes by page and formats page ranges', () => {
    const titles = exported.sections[0].notes.map((n) => n.title)
    expect(titles).toEqual(['İlk', 'Son'])
    expect(exported.sections[0].notes[0].pages).toBe('s. 12–14')
    expect(exported.sections[0].notes[1].pages).toBe('s. 30')
  })

  it('drops pages and tags when those options are off', () => {
    const plain = buildDocument(
      {
        title: 'X',
        exportedAt: new Date(2026, 0, 1),
        looseNotes: [],
        sources: [{ id: 's', title: 'X', citable: { type: 'book', title: 'X', authors: [] }, notes }],
      },
      { style: 'apa', grouping: 'source', includePages: false, includeTags: false },
    )
    expect(plain.sections[0].notes[0].pages).toBeUndefined()
    expect(plain.sections[0].notes[0].tags).toEqual([])
  })

  it('renders Markdown with blockquote, page range and bibliography', () => {
    const md = renderMarkdown(exported)
    expect(md).toContain('# Saf Aklın Eleştirisi')
    expect(md).toContain('### Düşünce: İlk')
    expect(md).toContain('_s. 12–14 · Etiketler: felsefe_')
    expect(md).toContain('> Kant (s. 12)')
    expect(md).toContain('## Kaynakça')
    expect(md).toContain('Kant')
  })

  it('sorts the bibliography and groups by month when asked', () => {
    const byDate = buildDocument(
      {
        title: 'Raf',
        exportedAt: new Date(2026, 11, 11),
        looseNotes: [],
        sources: [
          { id: 'a', title: 'B', citable: { type: 'book', title: 'B', authors: ['Zeta Yazar'] }, notes: [notes[0]] },
          { id: 'b', title: 'A', citable: { type: 'book', title: 'A', authors: ['Alfa Yazar'] }, notes: [notes[1]] },
        ],
      },
      { style: 'apa', grouping: 'date', includePages: true, includeTags: false },
    )
    expect(byDate.sections).toHaveLength(1)
    expect(byDate.sections[0].notes.map((n) => n.sourceTitle)).toEqual(['B', 'A'])
    expect(byDate.bibliography[0]).toContain('Yazar, A.')
  })
})

describe('sortNotes', () => {
  it('puts pageless notes last, then by creation time', () => {
    const a = { ...base(), pageStart: undefined, createdAt: 1 }
    const b = { ...base(), pageStart: 5, createdAt: 9 }
    const c = { ...base(), pageStart: 5, createdAt: 2 }
    expect(sortNotes([a, b, c]).map((n) => n.createdAt)).toEqual([2, 9, 1])
  })
})

function base(): NoteLike {
  return { title: '', kind: 'free', content: null, plainText: '', createdAt: 0, tags: [] }
}

describe('exportFileName', () => {
  it('keeps Turkish letters and replaces unsafe characters', () => {
    expect(exportFileName('Ş/ü: "Not" <1>?', 'docx')).toBe('Ş ü Not 1.docx')
    expect(exportFileName('Saf Aklın Eleştirisi', 'md')).toBe('Saf Aklın Eleştirisi.md')
  })

  it('falls back when nothing usable is left', () => {
    expect(exportFileName('///', 'md')).toBe('akademik-not.md')
  })
})
