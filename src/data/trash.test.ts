import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from './db'
import {
  addPdf, cleanupEmptyNotes, createCollection, createNote, createSource, deleteCollection, deleteNote, discardNoteIfEmpty,
  getNote, getSource, isNoteEmpty, listAllTags, listNotes, listNotesBySource, listRecentNotes, listSources,
} from './repo'
import {
  emptyTrash, listTrash, purgeNote, purgeOldTrash, purgeSource, restoreNote, restoreSource, trashNote, trashSource,
} from './trash'
import {
  getCover, getLibraryStats, listContinueReading, listNotesForSourceOrdered, listSourcesFiltered,
  removeCover, setCover, setReadingStatus, toggleFavorite, togglePinNote, updateReadingProgress,
} from './library'

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
})

const wait = (ms = 3) => new Promise((r) => setTimeout(r, ms))

describe('trash: notes', () => {
  it('trash hides from lists/tags, restore brings back, bumps updatedAt', async () => {
    const n = await createNote({ title: 'a', tags: ['x'] })
    await createNote({ title: 'b', tags: ['x'] })
    await wait()
    await trashNote(n.id)
    expect((await listNotes()).map((x) => x.title)).toEqual(['b'])
    expect(await listAllTags()).toEqual([{ tag: 'x', count: 1 }])
    const t = await getNote(n.id)
    expect(t?.deletedAt).toBeGreaterThan(0)
    expect(t!.updatedAt).toBeGreaterThan(n.updatedAt)
    expect((await listTrash()).notes.map((x) => x.id)).toEqual([n.id])
    await wait()
    await restoreNote(n.id)
    expect(await listNotes()).toHaveLength(2)
    expect((await getNote(n.id))!.updatedAt).toBeGreaterThan(t!.updatedAt)
    expect((await listTrash()).notes).toHaveLength(0)
  })

  it('purgeNote / deleteNote write tombstones', async () => {
    const a = await createNote({ title: 'a' })
    const b = await createNote({ title: 'b' })
    await purgeNote(a.id)
    await deleteNote(b.id)
    expect(await db.notes.count()).toBe(0)
    expect((await db.deletions.toArray()).map((d) => d.id).sort()).toEqual([`notes:${a.id}`, `notes:${b.id}`].sort())
  })
})

describe('trash: sources', () => {
  it('trashSource withNotes trashes notes together; restore brings both back', async () => {
    const s = await createSource({ title: 'S' })
    const n1 = await createNote({ sourceId: s.id, title: 'one' })
    const n2 = await createNote({ sourceId: s.id, title: 'two' })
    await trashNote(n2.id) // trashed earlier, separately
    await wait()
    await trashSource(s.id, { withNotes: true })
    expect(await listSources()).toHaveLength(0)
    expect(await listNotesBySource(s.id)).toHaveLength(0)
    expect((await getSource(s.id))?.deletedAt).toBeGreaterThan(0)
    await wait()
    await restoreSource(s.id)
    expect(await listSources()).toHaveLength(1)
    expect((await listNotesBySource(s.id)).map((n) => n.id)).toEqual([n1.id])
    expect((await getNote(n2.id))?.deletedAt).toBeTruthy() // separately trashed note stays trashed
  })

  it('trashSource without notes detaches them; restore relinks', async () => {
    const s = await createSource({ title: 'S' })
    const n = await createNote({ sourceId: s.id })
    await trashSource(s.id, { withNotes: false })
    expect((await getNote(n.id))!.sourceId).toBeNull()
    expect(await listNotes()).toHaveLength(1)
    await restoreSource(s.id)
    expect((await getNote(n.id))!.sourceId).toBe(s.id)
  })

  it('restoring a note whose source is still trashed detaches it', async () => {
    const s = await createSource({ title: 'S' })
    const n = await createNote({ sourceId: s.id })
    await trashSource(s.id, { withNotes: true })
    await restoreNote(n.id)
    expect((await getNote(n.id))!.sourceId).toBeNull()
    await restoreSource(s.id)
    expect((await getNote(n.id))!.sourceId).toBe(s.id)
  })

  it('purgeSource removes pdf, texts, cover, trashed notes; detaches others; tombstones', async () => {
    const { source, pdfFile } = await addPdf(new File([new Uint8Array([1])], 'a.pdf'))
    await db.pdfPageTexts.add({ id: `${pdfFile.id}:1`, fileId: pdfFile.id, page: 1, text: 't' })
    await setCover(source.id, new Blob(['img'], { type: 'image/png' }))
    const withSrc = await createNote({ sourceId: source.id })
    const other = await createNote({ sourceId: source.id })
    await trashNote(other.id) // separately trashed -> survives, detached
    await trashSource(source.id, { withNotes: true })
    await purgeSource(source.id)
    expect(await db.sources.count()).toBe(0)
    expect(await db.pdfFiles.count()).toBe(0)
    expect(await db.pdfPageTexts.count()).toBe(0)
    expect(await db.covers.count()).toBe(0)
    expect(await getNote(withSrc.id)).toBeUndefined()
    expect((await getNote(other.id))!.sourceId).toBeNull()
    const ids = (await db.deletions.toArray()).map((d) => d.id)
    expect(ids).toContain(`sources:${source.id}`)
    expect(ids).toContain(`notes:${withSrc.id}`)
  })

  it('emptyTrash purges everything trashed, keeps the rest', async () => {
    const s1 = await createSource({ title: 'S1' })
    const keep = await createNote({ title: 'keep' })
    const n1 = await createNote({ sourceId: s1.id })
    const n2 = await createNote({})
    await trashSource(s1.id, { withNotes: true })
    await trashNote(n2.id)
    expect(await emptyTrash()).toEqual({ notes: 2, sources: 1 })
    expect(await db.notes.toArray().then((a) => a.map((n) => n.id))).toEqual([keep.id])
    expect(await db.sources.count()).toBe(0)
    expect(await db.deletions.count()).toBe(3)
    expect(await getNote(n1.id)).toBeUndefined()
  })

  it('purgeOldTrash only purges items older than 30 days', async () => {
    const day = 24 * 60 * 60 * 1000
    const oldN = await createNote({ title: 'old' })
    const newN = await createNote({ title: 'new' })
    const oldS = await createSource({ title: 'oldS' })
    await trashNote(oldN.id)
    await trashNote(newN.id)
    await trashSource(oldS.id, { withNotes: false })
    const now = Date.now()
    await db.notes.update(oldN.id, { deletedAt: now - 31 * day })
    await db.sources.update(oldS.id, { deletedAt: now - 40 * day })
    await db.notes.update(newN.id, { deletedAt: now - 29 * day })
    expect(await purgeOldTrash(now)).toEqual({ notes: 1, sources: 1 })
    expect(await getNote(oldN.id)).toBeUndefined()
    expect(await getNote(newN.id)).toBeDefined()
    expect(await getSource(oldS.id)).toBeUndefined()
  })

  it('deleteCollection writes a tombstone', async () => {
    const c = await createCollection({ name: 'C' })
    await deleteCollection(c.id)
    expect((await db.deletions.toArray()).map((d) => d.id)).toEqual([`collections:${c.id}`])
  })
})

describe('empty notes', () => {
  it('isNoteEmpty', async () => {
    const e = await createNote({ plainText: '  \n ' })
    expect(isNoteEmpty(e)).toBe(true)
    expect(isNoteEmpty({ ...e, title: 'x' })).toBe(false)
    expect(isNoteEmpty({ ...e, tags: ['a'] })).toBe(false)
    expect(isNoteEmpty({ ...e, plainText: 'a' })).toBe(false)
    expect(isNoteEmpty({ ...e, pdfAnchor: { page: 1, rects: [], selectedText: '', color: '#fff' } })).toBe(false)
  })

  it('discardNoteIfEmpty deletes only empty notes (with tombstone)', async () => {
    const e = await createNote({})
    const f = await createNote({ title: 'x' })
    expect(await discardNoteIfEmpty(e.id)).toBe(true)
    expect(await discardNoteIfEmpty(f.id)).toBe(false)
    expect(await getNote(e.id)).toBeUndefined()
    expect(await db.deletions.get(`notes:${e.id}`)).toBeDefined()
  })

  it('discardNoteIfEmpty trashes (not purges) an old note the user emptied', async () => {
    const n = await createNote({})
    await db.notes.update(n.id, { createdAt: Date.now() - 86_400_000 })
    expect(await discardNoteIfEmpty(n.id)).toBe(true)
    const after = await getNote(n.id)
    expect(after?.deletedAt).toBeGreaterThan(0)
    expect(await db.deletions.get(`notes:${n.id}`)).toBeUndefined()
  })

  it('cleanupEmptyNotes respects age', async () => {
    const old = await createNote({})
    const fresh = await createNote({})
    const keep = await createNote({ title: 'k' })
    const now = Date.now()
    await db.notes.update(old.id, { updatedAt: now - 10_000 })
    expect(await cleanupEmptyNotes(5_000, now)).toBe(1)
    expect(await getNote(old.id)).toBeUndefined()
    expect(await getNote(fresh.id)).toBeDefined()
    expect(await getNote(keep.id)).toBeDefined()
  })
})

describe('library helpers', () => {
  it('reading status & progress', async () => {
    const s = await createSource({ title: 'S', totalPages: 100 })
    expect(s.status).toBe('to-read')
    await updateReadingProgress(s.id, 10)
    let r = (await getSource(s.id))!
    expect(r).toMatchObject({ status: 'reading', currentPage: 10 })
    expect(r.startedAt).toBeGreaterThan(0)
    await setReadingStatus(s.id, 'finished')
    r = (await getSource(s.id))!
    expect(r).toMatchObject({ status: 'finished', currentPage: 100 })
    expect(r.finishedAt).toBeGreaterThan(0)
    await setReadingStatus(s.id, 'reading')
    expect((await getSource(s.id))!.finishedAt).toBeUndefined()
    await setReadingStatus(s.id, 'to-read')
    expect((await getSource(s.id))!.startedAt).toBeUndefined()
  })

  it('favorite / pin toggles', async () => {
    const s = await createSource({ title: 'S' })
    const n = await createNote({})
    await toggleFavorite(s.id)
    await togglePinNote(n.id)
    expect((await getSource(s.id))!.favorite).toBe(true)
    expect((await getNote(n.id))!.pinned).toBe(true)
    await toggleFavorite(s.id)
    expect((await getSource(s.id))!.favorite).toBe(false)
  })

  it('covers', async () => {
    const s = await createSource({ title: 'S' })
    await setCover(s.id, new Blob(['abc'], { type: 'image/png' }))
    expect((await getSource(s.id))!.hasCover).toBe(true)
    expect((await getCover(s.id))!.blob.size).toBe(3)
    await removeCover(s.id)
    expect((await getSource(s.id))!.hasCover).toBe(false)
    expect(await getCover(s.id)).toBeUndefined()
  })

  it('listSourcesFiltered filters and sorts', async () => {
    const a = await createSource({ title: 'Çiçek', authors: ['Zeynep'], year: 2000, status: 'reading', favorite: true })
    const b = await createSource({ title: 'Ada', authors: ['Ali'], year: 2010, tags: ['t'], collectionIds: ['c'] })
    const c = await createSource({ title: 'Bina', authors: [] })
    const gone = await createSource({ title: 'Gone' })
    await trashSource(gone.id, { withNotes: false })
    const ids = async (o = {}) => (await listSourcesFiltered(o)).map((s) => s.title)
    expect(await ids({ sort: 'title' })).toEqual(['Ada', 'Bina', 'Çiçek'])
    expect(await ids({ sort: 'author' })).toEqual(['Ada', 'Çiçek', 'Bina'])
    expect(await ids({ sort: 'year' })).toEqual(['Ada', 'Çiçek', 'Bina'])
    expect(await ids({ sort: 'added' })).toHaveLength(3)
    expect(await ids({ status: 'reading' })).toEqual(['Çiçek'])
    expect(await ids({ status: 'to-read', sort: 'title' })).toEqual(['Ada', 'Bina'])
    expect(await ids({ favorite: true })).toEqual(['Çiçek'])
    expect(await ids({ tag: 't' })).toEqual(['Ada'])
    expect(await ids({ collectionId: 'c' })).toEqual(['Ada'])
    expect(a.id && b.id && c.id).toBeTruthy()
  })

  it('continue reading, recent notes, ordered notes, stats', async () => {
    const r1 = await createSource({ title: 'R1', status: 'reading', currentPage: 5 })
    await wait()
    const r2 = await createSource({ title: 'R2', status: 'reading', currentPage: 7 })
    await createSource({ title: 'F', status: 'finished', totalPages: 200 })
    expect((await listContinueReading()).map((s) => s.id)).toEqual([r2.id, r1.id])
    const n1 = await createNote({ sourceId: r1.id, pageStart: 9 })
    await wait()
    const n2 = await createNote({ sourceId: r1.id, pageStart: 2 })
    const n3 = await createNote({ sourceId: r1.id })
    await wait()
    const n4 = await createNote({ sourceId: r1.id, pageStart: 50 })
    await togglePinNote(n4.id)
    expect((await listNotesForSourceOrdered(r1.id)).map((n) => n.id)).toEqual([n2.id, n1.id, n4.id, n3.id])
    expect((await listNotesForSourceOrdered(r1.id, { pinnedFirst: true })).map((n) => n.id)[0]).toBe(n4.id)
    { const rn = await listRecentNotes(2); expect(rn).toHaveLength(2); expect(rn[0].id).toBe(n4.id) }
    const stats = await getLibraryStats()
    expect(stats.byStatus).toEqual({ 'to-read': 0, reading: 2, finished: 1, abandoned: 0 })
    expect(stats.notesTotal).toBe(4)
    expect(stats.notesThisWeek).toBe(4)
    expect(stats.pagesRead).toBe(5 + 7 + 200)
  })
})
