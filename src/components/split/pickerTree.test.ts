import { describe, expect, it } from 'vitest'
import type { NoteLike } from '../notes/noteListing'
import { buildPickerList, matchesQuery } from './pickerTree'

const n = (id: string, over: Partial<NoteLike> = {}): NoteLike => ({
  id,
  sourceId: 's',
  kind: 'free',
  title: id,
  plainText: '',
  tags: [],
  collectionIds: [],
  createdAt: Number(id.replace(/\D/g, '')) || 1,
  updatedAt: 1,
  ...over,
})

describe('buildPickerList', () => {
  it('nests sub-notes under their parent and keeps highlights apart, in page order', () => {
    const notes = [
      n('a1'),
      n('b2'),
      n('a1x3', { parentId: 'a1' }),
      n('a1xy4', { parentId: 'a1x3' }),
      n('h5', { kind: 'quote', pageStart: 30 }),
      n('h6', { kind: 'quote', pageStart: 4, parentId: 'a1' }),
    ]
    const list = buildPickerList(notes, (x) => x.title)
    expect(list.tree.map((r) => [r.note.id, r.depth])).toEqual([
      ['a1', 0],
      ['a1x3', 1],
      ['a1xy4', 2],
      ['b2', 0],
    ])
    expect(list.tree[2].trail).toBe('a1 › a1x3')
    expect(list.highlights.map((h) => h.id)).toEqual(['h6', 'h5'])
  })
  it('an orphaned sub-note becomes a root', () => {
    const list = buildPickerList([n('c1', { parentId: 'gone' })], (x) => x.title)
    expect(list.tree.map((r) => r.depth)).toEqual([0])
  })
})

describe('matchesQuery', () => {
  it('ignores case and Turkish dotted/dotless i', () => {
    expect(matchesQuery('Işık Hızı', 'ISIK')).toBe(true)
    expect(matchesQuery('İstanbul', 'istanbul')).toBe(true)
    expect(matchesQuery('abc', 'x')).toBe(false)
    expect(matchesQuery('abc', '  ')).toBe(true)
  })
})
