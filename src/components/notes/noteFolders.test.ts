import { describe, expect, it } from 'vitest'
import { folderFromParams, folderParam, inFolder, summarizeFolders, visibleSelection } from './noteFolders'
import type { NoteLike } from './noteListing'

const note = (id: string, sourceId: string | null, updatedAt: number, pinned = false) =>
  ({ id, sourceId, updatedAt, createdAt: 0, pinned, kind: 'quote', title: '', plainText: '', tags: [], collectionIds: [] }) as unknown as NoteLike

describe('note folders', () => {
  const known = new Set(['a', 'b'])
  const notes = [note('1', 'a', 10), note('2', 'b', 30, true), note('3', 'a', 20), note('4', null, 5), note('5', 'gone', 1)]

  it('counts folders and orders books by their latest note', () => {
    const s = summarizeFolders(notes, known)
    expect(s.all).toBe(5)
    expect(s.pinned).toBe(1)
    expect(s.none).toBe(2) // no source + unknown (trashed) source
    expect(s.books).toEqual([
      { sourceId: 'b', count: 1, lastUpdated: 30 },
      { sourceId: 'a', count: 2, lastUpdated: 20 },
    ])
  })

  it('round-trips folders through the URL and reads the old kaynak param', () => {
    for (const f of ['all', 'pinned', 'none', { sourceId: 'a' }] as const) {
      const p = new URLSearchParams()
      const v = folderParam(f)
      if (v) p.set('klasor', v)
      expect(folderFromParams(p)).toEqual(f)
    }
    expect(folderFromParams(new URLSearchParams('kaynak=none'))).toBe('none')
    expect(folderFromParams(new URLSearchParams('kaynak=a'))).toEqual({ sourceId: 'a' })
  })

  it('filters notes by folder', () => {
    expect(notes.filter((n) => inFolder(n, { sourceId: 'a' }, known)).map((n) => n.id)).toEqual(['1', '3'])
    expect(notes.filter((n) => inFolder(n, 'none', known)).map((n) => n.id)).toEqual(['4', '5'])
  })
})

describe('visibleSelection', () => {
  it('drops selected ids that are no longer listed', () => {
    const visible = [{ id: 'a' }, { id: 'b' }]
    expect(visibleSelection(visible, new Set(['b', 'gone', 'a']))).toEqual(['a', 'b'])
    expect(visibleSelection([], new Set(['a']))).toEqual([])
  })
})
