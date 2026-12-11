import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { beforeEach, describe, expect, it } from 'vitest'
import { AkademikNotDB, db } from './db'
import { createNote, listBacklinks, setConceptDescription, getConcept, updateNote } from './repo'
import { trashNote } from './trash'

const link = (id: string) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'noteLink', attrs: { noteId: id, label: 'L' } }] }] })

beforeEach(async () => {
  await Promise.all([db.notes.clear(), db.deletions.clear(), db.concepts.clear()])
})

describe('note links', () => {
  it('computes linkedNoteIds on create/update and lists non-trashed backlinks', async () => {
    const target = await createNote({ title: 'T' })
    const a = await createNote({ title: 'A', content: link(target.id) })
    const b = await createNote({ title: 'B' })
    expect(a.linkedNoteIds).toEqual([target.id])
    await updateNote(b.id, { content: link(target.id), plainText: '[[L]]' })
    expect((await listBacklinks(target.id)).map((n) => n.id).sort()).toEqual([a.id, b.id].sort())
    await trashNote(b.id)
    expect((await listBacklinks(target.id)).map((n) => n.id)).toEqual([a.id])
    await updateNote(a.id, { content: null })
    expect(await listBacklinks(target.id)).toEqual([])
  })

  it('stores concept descriptions per tag', async () => {
    expect(await getConcept('ahlak')).toBeUndefined()
    await setConceptDescription('ahlak', 'tanım')
    await setConceptDescription('ahlak', 'yeni')
    expect((await getConcept('ahlak'))?.description).toBe('yeni')
  })
})

describe('schema v2 -> v3 migration', () => {
  it('fills linkedNoteIds for existing notes', async () => {
    const name = `migrate-v3-${Math.random()}`
    const old = new Dexie(name)
    old.version(2).stores({
      notes: 'id, sourceId, kind, *tags, *collectionIds, createdAt, updatedAt, deletedAt',
      sources: 'id, type, title, *authors, *tags, *collectionIds, updatedAt, status, deletedAt',
      collections: 'id, name, parentId',
      pdfFiles: 'id, name',
      pdfPageTexts: 'id, fileId, page',
      covers: 'sourceId',
      deletions: 'id, table, deletedAt',
    })
    await old.table('notes').bulkAdd([
      { id: 'n1', sourceId: null, kind: 'free', title: 'a', content: link('n2'), plainText: '', tags: [], collectionIds: [], createdAt: 1, updatedAt: 4 },
      { id: 'n2', sourceId: null, kind: 'free', title: 'b', content: null, plainText: '', tags: [], collectionIds: [], createdAt: 1, updatedAt: 5 },
    ])
    old.close()
    const next = new AkademikNotDB(name)
    expect((await next.notes.get('n1'))!.linkedNoteIds).toEqual(['n2'])
    expect((await next.notes.get('n1'))!.updatedAt).toBe(4)
    expect((await next.notes.where('linkedNoteIds').equals('n2').toArray()).map((n) => n.id)).toEqual(['n1'])
    expect(await next.concepts.count()).toBe(0)
    next.close()
  })
})
