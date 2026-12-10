import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from './db'
import {
  addPdf,
  createCollection,
  createNote,
  createSource,
  deleteCollection,
  deleteNote,
  deleteSource,
  getNote,
  listAllTags,
  listCollections,
  listNotes,
  listNotesByCollection,
  listNotesBySource,
  listNotesByTag,
  updateNote,
  updateSource,
  getSource,
} from './repo'

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
})

const pdfFile = (name = 'Kitap Adı.pdf') => new File([new Uint8Array([1, 2, 3])], name, { type: 'application/pdf' })

describe('notes', () => {
  it('creates with defaults and updates', async () => {
    const n = await createNote()
    expect(n.kind).toBe('free')
    expect(n.sourceId).toBeNull()
    const before = n.updatedAt
    await new Promise((r) => setTimeout(r, 5))
    await updateNote(n.id, { title: 'Merhaba', plainText: 'x' })
    const got = await getNote(n.id)
    expect(got?.title).toBe('Merhaba')
    expect(got!.updatedAt).toBeGreaterThan(before)
    await deleteNote(n.id)
    expect(await getNote(n.id)).toBeUndefined()
  })

  it('lists newest first', async () => {
    const a = await createNote({ title: 'a' })
    await new Promise((r) => setTimeout(r, 5))
    const b = await createNote({ title: 'b' })
    expect((await listNotes()).map((n) => n.id)).toEqual([b.id, a.id])
  })

  it('lists by source ordered by page', async () => {
    const s = await createSource({ title: 'S' })
    await createNote({ sourceId: s.id, title: 'late', pageStart: 20 })
    await createNote({ sourceId: s.id, title: 'nopage' })
    await createNote({ sourceId: s.id, title: 'early', pageStart: 3 })
    await createNote({ title: 'other' })
    expect((await listNotesBySource(s.id)).map((n) => n.title)).toEqual(['early', 'late', 'nopage'])
  })

  it('lists by tag and collection', async () => {
    const c = await createCollection({ name: 'K' })
    await createNote({ title: 'a', tags: ['x', 'y'], collectionIds: [c.id] })
    await createNote({ title: 'b', tags: ['y'] })
    expect((await listNotesByTag('y')).length).toBe(2)
    expect((await listNotesByTag('x')).map((n) => n.title)).toEqual(['a'])
    expect((await listNotesByCollection(c.id)).map((n) => n.title)).toEqual(['a'])
  })
})

describe('sources', () => {
  it('deleteSource keeps notes (detached) when deleteNotes=false', async () => {
    const s = await createSource({ title: 'S' })
    const n = await createNote({ sourceId: s.id })
    await deleteSource(s.id, false)
    expect(await getSource(s.id)).toBeUndefined()
    expect((await getNote(n.id))?.sourceId).toBeNull()
  })

  it('deleteSource removes notes when deleteNotes=true', async () => {
    const s = await createSource({ title: 'S' })
    const n = await createNote({ sourceId: s.id })
    await deleteSource(s.id, true)
    expect(await getNote(n.id)).toBeUndefined()
  })

  it('addPdf creates pdf file + source; deleting removes file and page texts', async () => {
    const { source, pdfFile: pf } = await addPdf(pdfFile())
    expect(source.type).toBe('pdf')
    expect(source.title).toBe('Kitap Adı')
    expect(source.pdfFileId).toBe(pf.id)
    expect(await db.pdfFiles.count()).toBe(1)
    await db.pdfPageTexts.add({ id: `${pf.id}:1`, fileId: pf.id, page: 1, text: 'hello' })
    await deleteSource(source.id, false)
    expect(await db.pdfFiles.count()).toBe(0)
    expect(await db.pdfPageTexts.count()).toBe(0)
  })

  it('updateSource bumps updatedAt', async () => {
    const s = await createSource({ title: 'S' })
    await new Promise((r) => setTimeout(r, 5))
    await updateSource(s.id, { title: 'T' })
    const got = await getSource(s.id)
    expect(got?.title).toBe('T')
    expect(got!.updatedAt).toBeGreaterThan(s.updatedAt)
  })
})

describe('collections', () => {
  it('deleteCollection strips it from notes/sources and re-parents children', async () => {
    const parent = await createCollection({ name: 'P' })
    const mid = await createCollection({ name: 'M', parentId: parent.id })
    const child = await createCollection({ name: 'C', parentId: mid.id })
    const n = await createNote({ collectionIds: [mid.id, parent.id] })
    const s = await createSource({ title: 'S', collectionIds: [mid.id] })
    await deleteCollection(mid.id)
    expect((await listCollections()).map((c) => c.name).sort()).toEqual(['C', 'P'])
    expect((await db.collections.get(child.id))?.parentId).toBe(parent.id)
    expect((await getNote(n.id))?.collectionIds).toEqual([parent.id])
    expect((await getSource(s.id))?.collectionIds).toEqual([])
  })
})

describe('tags', () => {
  it('counts distinct tags across notes and sources', async () => {
    await createNote({ tags: ['a', 'b', 'a'] })
    await createNote({ tags: ['a'] })
    await createSource({ title: 'S', tags: ['b', 'c'] })
    expect(await listAllTags()).toEqual([
      { tag: 'a', count: 2 },
      { tag: 'b', count: 2 },
      { tag: 'c', count: 1 },
    ])
  })
})
