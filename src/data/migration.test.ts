import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { describe, expect, it } from 'vitest'
import { AkademikNotDB } from './db'
import { sourceCoverColor } from './cover'

describe('schema v1 -> v2 migration', () => {
  it('keeps all v1 data and fills defaults', async () => {
    const name = `migrate-${Math.random()}`
    const old = new Dexie(name)
    old.version(1).stores({
      notes: 'id, sourceId, kind, *tags, *collectionIds, createdAt, updatedAt',
      sources: 'id, type, title, *authors, *tags, *collectionIds, updatedAt',
      collections: 'id, name, parentId',
      pdfFiles: 'id, name',
      pdfPageTexts: 'id, fileId, page',
    })
    await old.table('sources').add({
      id: 's1', type: 'book', title: 'Suç ve Ceza', authors: ['Dostoyevski'], tags: ['roman'], collectionIds: ['c1'],
      year: 1866, createdAt: 5, updatedAt: 7,
    })
    await old.table('notes').add({
      id: 'n1', sourceId: 's1', kind: 'quote', title: 'T', content: { a: 1 }, plainText: 'x', tags: ['t'],
      collectionIds: [], pageStart: 3, createdAt: 5, updatedAt: 9,
    })
    await old.table('collections').add({ id: 'c1', name: 'C', color: '#fff', parentId: null, createdAt: 1 })
    old.close()

    const db = new AkademikNotDB(name)
    const s = await db.sources.get('s1')
    const n = await db.notes.get('n1')
    expect(s).toMatchObject({
      title: 'Suç ve Ceza', authors: ['Dostoyevski'], tags: ['roman'], year: 1866, createdAt: 5, updatedAt: 7,
      status: 'to-read', favorite: false, hasCover: false, deletedAt: null,
    })
    expect(s!.coverColor).toBe(sourceCoverColor({ title: 'Suç ve Ceza' }))
    expect(n).toMatchObject({ title: 'T', content: { a: 1 }, pageStart: 3, updatedAt: 9, pinned: false, deletedAt: null })
    expect(await db.collections.count()).toBe(1)
    expect(await db.covers.count()).toBe(0)
    expect(await db.deletions.count()).toBe(0)
    // indexes still work
    expect(await db.notes.where('sourceId').equals('s1').count()).toBe(1)
    expect(await db.sources.where('status').equals('to-read').count()).toBe(1)
    db.close()
  })

  it('cover color is deterministic', () => {
    expect(sourceCoverColor({ title: 'A' })).toBe(sourceCoverColor({ title: 'A' }))
    expect(sourceCoverColor({ title: 'A', coverColor: '#123456' })).toBe('#123456')
  })
})
