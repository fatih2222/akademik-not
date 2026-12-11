import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from './db'
import { createNote, createSource, getNote } from './repo'
import { buildPageTree, createPage, descendantIds, listAncestors, listSubpages, moveNote } from './pages'
import { emptyTrash, purgeNote, restoreNote, trashNote, trashNotesWithSubpages } from './trash'

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
})

describe('page tree', () => {
  it('trashing a page with its selected sub-page (child listed first) restores both with one undo', async () => {
    const a = await createNote({ title: 'A' })
    const b = await createNote({ title: 'B', parentId: a.id })
    const done = await trashNotesWithSubpages([b.id, a.id])
    expect(done).toEqual([a.id])
    expect((await getNote(b.id))?.trashedWithParentId).toBe(a.id)
    await restoreNote(a.id)
    const back = await getNote(b.id)
    expect(back?.deletedAt).toBeFalsy()
    expect(back?.parentId).toBe(a.id)
  })

  it('a new sub-page inherits its parent\'s book; a top-level page and a trashed book do not', async () => {
    const src = await createSource({ type: 'book', title: 'Kitap' })
    const parent = await createNote({ title: 'Bölüm 1', sourceId: src.id })
    const sub = await createPage(parent.id)
    expect(sub.inheritedSourceId).toBe(src.id)
    expect((await getNote(sub.note.id))?.sourceId).toBe(src.id)
    expect((await getNote(sub.note.id))?.parentId).toBe(parent.id)
    expect((await createPage(null)).inheritedSourceId).toBeNull()
    await db.sources.update(src.id, { deletedAt: Date.now() })
    expect((await createPage(parent.id)).inheritedSourceId).toBeNull()
  })

  it('builds roots and children; book notes stay out of the top level', async () => {
    const a = await createNote({ title: 'A' })
    const b = await createNote({ title: 'B', parentId: a.id })
    const src = await createSource({ type: 'book', title: 'Kitap' })
    const quote = await createNote({ title: 'Alıntı', sourceId: src.id })
    const placed = await createNote({ title: 'Yerleşmiş alıntı', sourceId: src.id, parentId: a.id })
    const tree = buildPageTree(await db.notes.toArray())
    expect(tree.roots.map((n) => n.id)).toEqual([a.id])
    expect(tree.children.get(a.id)?.map((n) => n.id)).toEqual([b.id, placed.id])
    expect(tree.byId.get(quote.id)).toBeDefined()
    expect(descendantIds(tree, a.id)).toEqual(new Set([a.id, b.id, placed.id]))
  })

  it('moveNote nests, un-nests and refuses cycles', async () => {
    const a = await createNote({ title: 'A' })
    const b = await createNote({ title: 'B' })
    await moveNote(b.id, a.id)
    expect((await getNote(b.id))?.parentId).toBe(a.id)
    await expect(moveNote(a.id, b.id)).rejects.toThrow('cycle')
    await expect(moveNote(a.id, a.id)).rejects.toThrow('cycle')
    expect((await listAncestors(b.id)).map((n) => n.id)).toEqual([a.id])
    expect((await listSubpages(a.id)).map((n) => n.id)).toEqual([b.id])
    await moveNote(b.id, null)
    expect((await getNote(b.id))?.parentId).toBeNull()
  })

  it('trashing a page trashes its sub-pages; restoring brings them back', async () => {
    const a = await createNote({ title: 'A' })
    const b = await createNote({ title: 'B', parentId: a.id })
    const c = await createNote({ title: 'C', parentId: b.id })
    await trashNote(a.id)
    expect((await getNote(c.id))?.deletedAt).toBeGreaterThan(0)
    expect((await getNote(c.id))?.trashedWithParentId).toBe(a.id)
    await restoreNote(a.id)
    expect((await getNote(b.id))?.deletedAt).toBeNull()
    expect((await getNote(c.id))?.deletedAt).toBeNull()
  })

  it('restoring a sub-page alone moves it to the top level', async () => {
    const a = await createNote({ title: 'A' })
    const b = await createNote({ title: 'B', parentId: a.id })
    await trashNote(a.id)
    await restoreNote(b.id)
    const nb = await getNote(b.id)
    expect(nb?.deletedAt).toBeNull()
    expect(nb?.parentId).toBeNull()
  })

  it('purging a page purges sub-pages trashed with it and frees living children', async () => {
    const a = await createNote({ title: 'A' })
    const b = await createNote({ title: 'B', parentId: a.id })
    const c = await createNote({ title: 'C', parentId: b.id })
    await trashNote(a.id)
    await purgeNote(a.id)
    expect(await getNote(b.id)).toBeUndefined()
    expect(await getNote(c.id)).toBeUndefined()
    const d = await createNote({ title: 'D' })
    const e = await createNote({ title: 'E', parentId: d.id })
    await db.notes.update(d.id, { deletedAt: Date.now() }) // trashed alone (e.g. old data)
    await emptyTrash()
    expect((await getNote(e.id))?.parentId).toBeNull()
  })
})

describe('empty pages that hold sub-pages', () => {
  it('discardNoteIfEmpty / cleanupEmptyNotes keep an empty page that has living sub-pages', async () => {
    const { db } = await import('./db')
    const { createNote, discardNoteIfEmpty, cleanupEmptyNotes, getNote } = await import('./repo')
    await Promise.all(db.tables.map((t) => t.clear()))
    const parent = await createNote({})
    await createNote({ title: 'child', parentId: parent.id })
    expect(await discardNoteIfEmpty(parent.id)).toBe(false)
    expect(await cleanupEmptyNotes(0, Date.now() + 1000)).toBe(0)
    expect(await getNote(parent.id)).toBeDefined()
  })
})
