import { describe, expect, it } from 'vitest'
import { childrenWithoutRow, extractSubpageRowIds } from './subpage'

const row = (noteId: string) => ({ type: 'subpage', attrs: { noteId } })

describe('extractSubpageRowIds', () => {
  it('collects row ids in order, nested, without duplicates', () => {
    const doc = {
      type: 'doc',
      content: [row('a'), { type: 'blockquote', content: [row('b')] }, row('a'), { type: 'noteLink', attrs: { noteId: 'x' } }],
    }
    expect(extractSubpageRowIds(doc)).toEqual(['a', 'b'])
  })
  it('tolerates junk', () => {
    expect(extractSubpageRowIds(null)).toEqual([])
    expect(extractSubpageRowIds({ type: 'plain', text: 'x' })).toEqual([])
    expect(extractSubpageRowIds({ type: 'doc', content: [{ type: 'subpage' }, { type: 'subpage', attrs: { noteId: 5 } }] })).toEqual([])
  })
})

describe('childrenWithoutRow', () => {
  const kids = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]
  it('keeps only children that have no row', () => {
    expect(childrenWithoutRow(kids, ['a', 'c'])).toEqual([{ id: 'b' }])
    expect(childrenWithoutRow(kids, [])).toEqual(kids)
    expect(childrenWithoutRow(kids, ['a', 'b', 'c', 'zzz'])).toEqual([])
  })
})
