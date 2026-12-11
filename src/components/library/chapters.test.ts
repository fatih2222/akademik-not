import { describe, expect, it } from 'vitest'
import type { Note } from '../../data'
import { groupNotesByChapter } from './chapters'

const n = (id: string, pageStart?: number) => ({ id, pageStart }) as Note
const chapters = [
  { title: 'B2', startPage: 50 },
  { title: 'B1', startPage: 10 },
]

describe('groupNotesByChapter', () => {
  it('groups by page, sorts chapters, handles intro and pageless', () => {
    const g = groupNotesByChapter([n('a', 5), n('b', 10), n('c', 49), n('d', 80), n('e')], chapters)
    expect(g.map((x) => [x.title, x.notes.map((y) => y.id)])).toEqual([
      ['Giriş', ['a']],
      ['B1', ['b', 'c']],
      ['B2', ['d']],
      ['Sayfasız', ['e']],
    ])
  })
  it('omits empty groups', () => {
    expect(groupNotesByChapter([], chapters)).toEqual([])
  })
})
