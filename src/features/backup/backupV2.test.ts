import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { AkademikNotDB } from '../../data/db'
import type { Note, Source } from '../../data/types'
import { createBackup, mergeBackup, restoreBackup } from './backup'
import { decodeBackup, parseBackupText } from './format'

let n = 0
let a: AkademikNotDB
let b: AkademikNotDB
beforeEach(() => {
  n++
  a = new AkademikNotDB(`test-v2-a-${n}`)
  b = new AkademikNotDB(`test-v2-b-${n}`)
})

const source = (id: string, o: Partial<Source> = {}): Source => ({
  id, type: 'book', title: `S ${id}`, authors: [], tags: [], collectionIds: [], createdAt: 1, updatedAt: 10, ...o,
})
const note = (id: string, o: Partial<Note> = {}): Note => ({
  id, sourceId: null, kind: 'free', title: `N ${id}`, content: null, plainText: 'x', tags: [], collectionIds: [],
  createdAt: 1, updatedAt: 10, ...o,
})
const png = (s: string) => new Blob([s], { type: 'image/png' })

async function exportDecoded(d: AkademikNotDB, includePdfs = true) {
  const { blob } = await createBackup({ includePdfs, format: 'json' }, d)
  return decodeBackup(parseBackupText(await blob.text()))
}

describe('backup format v2', () => {
  it('writes formatVersion 2 and round-trips covers + deletions + new fields', async () => {
    await a.sources.add(source('s1', { status: 'reading', favorite: true, doi: '10.1/x', translators: ['T'], hasCover: true, deletedAt: null }))
    await a.notes.add(note('n1', { pinned: true, deletedAt: 123 }))
    await a.covers.add({ sourceId: 's1', blob: png('hello-cover'), updatedAt: 55 })
    await a.deletions.add({ id: 'notes:gone', table: 'notes', recordId: 'gone', deletedAt: 99 })
    const { blob, counts } = await createBackup({ includePdfs: true, format: 'json' }, a)
    expect(counts).toMatchObject({ covers: 1, deletions: 1 })
    const file = parseBackupText(await blob.text())
    expect(file.formatVersion).toBe(2)
    await restoreBackup(decodeBackup(file), b)
    expect(await b.sources.get('s1')).toEqual(await a.sources.get('s1'))
    expect(await b.notes.get('n1')).toEqual(await a.notes.get('n1'))
    const c = await b.covers.get('s1')
    expect(await c!.blob.text()).toBe('hello-cover')
    expect(c!.blob.type).toBe('image/png')
    expect(await b.deletions.toArray()).toEqual(await a.deletions.toArray())
  })

  it('without files keeps cover meta, restore keeps local blob', async () => {
    await a.sources.add(source('s1'))
    await a.covers.add({ sourceId: 's1', blob: png('img'), updatedAt: 5 })
    const d = await exportDecoded(a, false)
    expect(d.covers[0].blob).toBeUndefined()
    await restoreBackup(d, a)
    expect(await (await a.covers.get('s1'))!.blob.text()).toBe('img')
    await restoreBackup(d, b)
    expect(await b.covers.count()).toBe(0)
  })

  it('still imports v1 files and restore clears local tombstones/covers', async () => {
    const v1 = {
      app: 'akademik-not', formatVersion: 1, exportedAt: 1, dbVersion: 1, includesPdfs: true,
      counts: { sources: 1, notes: 1, collections: 0, pdfFiles: 0, pdfPageTexts: 0 },
      data: {
        sources: [source('s1')], notes: [note('n1', { sourceId: 's1' })], collections: [], pdfFiles: [], pdfPageTexts: [],
      },
    }
    const decoded = decodeBackup(parseBackupText(JSON.stringify(v1)))
    expect(decoded.covers).toEqual([])
    expect(decoded.deletions).toEqual([])
    await b.deletions.add({ id: 'notes:z', table: 'notes', recordId: 'z', deletedAt: 1 })
    await restoreBackup(decoded, b)
    expect(await b.sources.count()).toBe(1)
    expect(await b.notes.count()).toBe(1)
    expect(await b.deletions.count()).toBe(0)
    // v1 into merge
    const r = await mergeBackup(decoded, a)
    expect(r.sources.added).toBe(1)
  })

  it('rejects unknown future format and bad v2 fields', () => {
    const base = { app: 'akademik-not', exportedAt: 1, dbVersion: 2, data: { sources: [], notes: [], collections: [], pdfFiles: [], pdfPageTexts: [] } }
    expect(() => parseBackupText(JSON.stringify({ ...base, formatVersion: 4 }))).toThrow()
    expect(() => parseBackupText(JSON.stringify({ ...base, formatVersion: 2, data: { ...base.data, sources: [source('s', { status: 'bogus' as never })] } }))).toThrow(/status/)
    expect(() => parseBackupText(JSON.stringify({ ...base, formatVersion: 2 }))).not.toThrow()
  })
})

describe('merge with tombstones', () => {
  it('incoming record deleted locally (newer tombstone) is not re-added; older tombstone loses', async () => {
    await b.sources.bulkAdd([source('s1', { updatedAt: 10 }), source('s2', { updatedAt: 10 })])
    await b.notes.bulkAdd([note('n1', { updatedAt: 10 }), note('n2', { updatedAt: 10 })])
    const incoming = await exportDecoded(b)
    // local device (a) deleted s1/n1 later, and s2/n2 before the edit
    await a.deletions.bulkAdd([
      { id: 'sources:s1', table: 'sources', recordId: 's1', deletedAt: 20 },
      { id: 'notes:n1', table: 'notes', recordId: 'n1', deletedAt: 20 },
      { id: 'sources:s2', table: 'sources', recordId: 's2', deletedAt: 5 },
      { id: 'notes:n2', table: 'notes', recordId: 'n2', deletedAt: 5 },
    ])
    const r = await mergeBackup(incoming, a)
    expect((await a.sources.toArray()).map((s) => s.id)).toEqual(['s2'])
    expect((await a.notes.toArray()).map((s) => s.id)).toEqual(['n2'])
    expect(r.skippedDeleted).toBe(2)
  })

  it('local record with newer incoming tombstone is deleted (with pdf, cover, detaches notes); unions tombstones', async () => {
    await a.sources.bulkAdd([source('s1', { updatedAt: 10, pdfFileId: 'f1', type: 'pdf' }), source('s2')])
    await a.notes.bulkAdd([note('n1', { updatedAt: 10 }), note('n2', { updatedAt: 50 }), note('n3', { sourceId: 's1' })])
    await a.pdfFiles.add({ id: 'f1', name: 'f', size: 1, blob: new Blob(['p']), createdAt: 1 })
    await a.pdfPageTexts.add({ id: 'f1:1', fileId: 'f1', page: 1, text: 't' })
    await a.covers.add({ sourceId: 's1', blob: png('c'), updatedAt: 1 })
    await a.collections.add({ id: 'c1', name: 'C', color: '#fff', parentId: null, createdAt: 1 })
    await a.notes.update('n1', { collectionIds: ['c1'] })
    await b.deletions.bulkAdd([
      { id: 'sources:s1', table: 'sources', recordId: 's1', deletedAt: 30 },
      { id: 'notes:n1', table: 'notes', recordId: 'n1', deletedAt: 30 },
      { id: 'notes:n2', table: 'notes', recordId: 'n2', deletedAt: 30 }, // local n2 edited later (50): survives
      { id: 'collections:c1', table: 'collections', recordId: 'c1', deletedAt: 30 },
    ])
    const r = await mergeBackup(await exportDecoded(b), a)
    expect((await a.sources.toArray()).map((s) => s.id)).toEqual(['s2'])
    expect((await a.notes.toArray()).map((x) => x.id).sort()).toEqual(['n2', 'n3'])
    expect((await a.notes.get('n3'))!.sourceId).toBeNull()
    expect(await a.pdfFiles.count()).toBe(0)
    expect(await a.pdfPageTexts.count()).toBe(0)
    expect(await a.covers.count()).toBe(0)
    expect(await a.collections.count()).toBe(0)
    expect(await a.deletions.count()).toBe(4)
    expect(r.removedLocally).toEqual({ sources: 1, notes: 1, collections: 1 })
    // merging again changes nothing
    const r2 = await mergeBackup(await exportDecoded(b), a)
    expect(r2.removedLocally).toEqual({ sources: 0, notes: 0, collections: 0 })
    expect(r2.deletions.added + r2.deletions.updated).toBe(0)
  })

  it('trashed state propagates by updatedAt; covers newer wins', async () => {
    await a.sources.add(source('s1', { updatedAt: 10 }))
    await a.notes.add(note('n1', { updatedAt: 10 }))
    await a.covers.add({ sourceId: 's1', blob: png('old'), updatedAt: 10 })
    await b.sources.add(source('s1', { updatedAt: 10 }))
    await b.notes.add(note('n1', { updatedAt: 20, deletedAt: 20 }))
    await b.covers.add({ sourceId: 's1', blob: png('new'), updatedAt: 20 })
    await mergeBackup(await exportDecoded(b), a)
    expect((await a.notes.get('n1'))!.deletedAt).toBe(20)
    expect(await (await a.covers.get('s1'))!.blob.text()).toBe('new')
  })
})
