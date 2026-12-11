import { describe, expect, it } from 'vitest'
import { buildNoteForest, countDescendants } from './noteForest'
import type { NoteLike } from './noteListing'

const n = (id: string, parentId: string | null = null, position?: number) =>
  ({ id, parentId, position, createdAt: 0, updatedAt: 0, sourceId: null, kind: 'free', title: id, plainText: '', tags: [], collectionIds: [] }) as unknown as NoteLike

describe('note forest', () => {
  it('nests sub-notes under parents in position order; keeps list order for roots', () => {
    const f = buildNoteForest([n('b'), n('a'), n('a2', 'a', 2), n('a1', 'a', 1), n('a1x', 'a1')])
    expect(f.roots.map((x) => x.id)).toEqual(['b', 'a'])
    expect(f.children.get('a')?.map((x) => x.id)).toEqual(['a1', 'a2'])
    expect(f.children.get('a1')?.map((x) => x.id)).toEqual(['a1x'])
    expect(countDescendants(f, 'a')).toBe(3)
  })

  it('a note whose parent is not listed becomes a root; cycles do not hide notes', () => {
    const f = buildNoteForest([n('orphan', 'missing'), n('x', 'y'), n('y', 'x')])
    expect(f.roots.map((x) => x.id)).toEqual(['orphan', 'x', 'y'])
  })
})
