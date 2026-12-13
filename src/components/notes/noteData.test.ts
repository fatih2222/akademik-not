import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { createNote, db, getNote } from '../../data'
import { addNotesToCollection, toNoteLike, trashNotes } from './noteData'

beforeEach(async () => {
  await Promise.all([db.notes.clear(), db.sources.clear(), db.collections.clear(), db.deletions.clear()])
})

describe('bulk note edits', () => {
  it('adds a shelf once', async () => {
    const a = await createNote()
    const b = await createNote()
    await addNotesToCollection([a.id, b.id], 'c1')
    await addNotesToCollection([a.id], 'c1')
    expect((await getNote(a.id))!.collectionIds).toEqual(['c1'])
  })

  it('adds a shelf to sub-notes at any depth only when asked', async () => {
    const a = await createNote()
    const b = await createNote({ parentId: a.id })
    const c = await createNote({ parentId: b.id })
    await addNotesToCollection([a.id], 's1')
    expect((await getNote(b.id))!.collectionIds).toEqual([])
    expect(await addNotesToCollection([a.id], 's2', { withSubnotes: true })).toBe(3)
    expect((await getNote(b.id))!.collectionIds).toEqual(['s2'])
    expect((await getNote(c.id))!.collectionIds).toEqual(['s2'])
  })

  it('trashes notes and reports which ones changed', async () => {
    const a = await createNote()
    const b = await createNote()
    const done = await trashNotes([a.id, b.id])
    expect(done.sort()).toEqual([a.id, b.id].sort())
    expect((await getNote(a.id))!.deletedAt).toBeTruthy()
    expect(await trashNotes([a.id])).toEqual([])
  })

  it('strips the editor document from list rows', async () => {
    const n = await createNote({ content: { type: 'doc' }, plainText: 'x'.repeat(2000), pdfAnchor: { page: 1, rects: [{ x: 0, y: 0, w: 1, h: 1 }], selectedText: 's', color: '#fff' } })
    const like = toNoteLike((await getNote(n.id))!)
    expect('content' in like).toBe(false)
    expect(like.plainText.length).toBe(600)
    expect(like.pdfAnchor?.rects).toEqual([])
  })
})
