import { describe, expect, it } from 'vitest'
import { placeTree } from './model'
import { ancestorTitlesOf, breadcrumbOf, buildNoteTreeInfo, formatDateDmy } from './noteTree'

let seq = 0
const n = (id: string, parentId: string | null, extra: Record<string, unknown> = {}) => ({
  id,
  title: id.toUpperCase(),
  plainText: '',
  kind: 'free' as const,
  sourceId: null,
  parentId,
  position: ++seq,
  createdAt: seq,
  updatedAt: new Date(2026, 2, 5).getTime(),
  ...extra,
})

const notes = [
  n('root', null),
  n('a', 'root', { sourceId: 's1' }),
  n('b', 'a', { pageStart: 3, pageEnd: 5, kind: 'quote' }),
  n('c', 'b'),
  n('d', 'a'),
  n('e', 'root', { deletedAt: 5 }),
  n('f', 'e'),
  n('solo', null),
]

describe('buildNoteTreeInfo', () => {
  it('lists ancestors root first with source label', () => {
    const info = buildNoteTreeInfo(notes, 'b', (id) => (id === 's1' ? '(Kant, 1781)' : undefined))!
    expect(info.ancestors.map((a) => a.title)).toEqual(['ROOT', 'A'])
    expect(info.ancestors[1].source).toBe('(Kant, 1781)')
    expect(info.current.title).toBe('B')
  })
  it('numbers the whole subtree and skips trashed notes', () => {
    const info = buildNoteTreeInfo(notes, 'root')!
    expect(info.entries.map((e) => `${e.number} ${e.title}`)).toEqual(['1.1 A', '1.1.1 B', '1.1.1.1 C', '1.1.2 D'])
    expect(info.entries[1]).toMatchObject({ depth: 2, pages: 's. 3–5', kindLabel: 'Alıntı', edited: '05.03.2026' })
  })
  it('is null without parent and children', () => {
    expect(buildNoteTreeInfo(notes, 'solo')).toBeNull()
    expect(buildNoteTreeInfo(notes, 'missing')).toBeNull()
  })
  it('survives a parent cycle', () => {
    const cyc = [n('x', 'y'), n('y', 'x')]
    expect(() => buildNoteTreeInfo(cyc, 'x')).not.toThrow()
  })
})

describe('breadcrumb', () => {
  it('joins titles', () => {
    expect(breadcrumbOf([{ title: 'A' }, { title: 'B' }])).toBe('Üst not: A › B')
    expect(breadcrumbOf([])).toBeUndefined()
  })
  it('gives the path to a descendant', () => {
    const info = buildNoteTreeInfo(notes, 'a')!
    expect(ancestorTitlesOf(info, 'c').map((t) => t.title)).toEqual(['ROOT', 'A', 'B'])
    expect(ancestorTitlesOf(info, 'd').map((t) => t.title)).toEqual(['ROOT', 'A'])
  })
})

it('formats dates', () => {
  expect(formatDateDmy(new Date(2026, 0, 9).getTime())).toBe('09.01.2026')
})

describe('numbering is shared with the book export', () => {
  it('numbers a highlight child under its own parent, not as a sibling', () => {
    const tree = [
      n('top', null, { title: '1. Bölüm' }),
      n('s1', 'top', { title: '1.1 Birinci' }),
      n('h1', 's1', { kind: 'quote', pdfAnchor: { page: 2, rects: [], selectedText: 'x' } }),
      n('s2', 'top', { title: '1.2 İkinci' }),
    ]
    const info = buildNoteTreeInfo(tree, 'top')!
    expect(info.entries.map((e) => `${e.number} ${e.title}`)).toEqual(['1.1 1.1 Birinci', '1.1.1 H1', '1.2 1.2 İkinci'])
    expect(info.current.number).toBeUndefined()
    // Same numbers as the book export gives the same tree.
    const placed = placeTree(tree.map((t) => ({ ...t, content: null, tags: [] })) as never[]).map((p) => p.number)
    expect(placed).toEqual(['1', '1.1', '1.1.1', '1.2'])
  })
})
