import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { AkademikNotDB } from '../../data/db'
import type { Collection, Note, PdfFile, PdfPageText, Source } from '../../data/types'
import { createBackup, mergeBackup, restoreBackup } from './backup'
import {
  BackupValidationError,
  base64ToBytes,
  bytesToBase64,
  decodeBackup,
  parseBackupText,
  validateBackup,
} from './format'

let n = 0
let db: AkademikNotDB
beforeEach(() => {
  db = new AkademikNotDB(`test-backup-${++n}`)
})

const source = (id: string, o: Partial<Source> = {}): Source => ({
  id, type: 'book', title: `S ${id}`, authors: ['A'], tags: [], collectionIds: [], createdAt: 1, updatedAt: 10, ...o,
})
const note = (id: string, o: Partial<Note> = {}): Note => ({
  id, sourceId: null, kind: 'free', title: `N ${id}`, content: { type: 'doc', content: [] }, plainText: 'x',
  tags: ['t'], collectionIds: [], createdAt: 1, updatedAt: 10, ...o,
})
const coll = (id: string, name = 'C'): Collection => ({ id, name, color: '#fff', parentId: null, createdAt: 1 })
const bytes = (len: number) => Uint8Array.from({ length: len }, (_, i) => (i * 31 + 7) % 256)
const pdf = (id: string, len = 1000): PdfFile => ({
  id, name: `${id}.pdf`, size: len, blob: new Blob([bytes(len)], { type: 'application/pdf' }), pageCount: 2, createdAt: 1,
})
const page = (fileId: string, p: number): PdfPageText => ({ id: `${fileId}:${p}`, fileId, page: p, text: `text ${p} ğüşiöç` })

async function seed() {
  await db.sources.bulkAdd([source('s1'), source('s2', { type: 'pdf', pdfFileId: 'f1' })])
  await db.notes.bulkAdd([
    note('n1', { sourceId: 's1' }),
    note('n2', { pdfAnchor: { page: 1, rects: [{ x: 0, y: 0, w: 1, h: 1 }], selectedText: 'a', color: '#ff0' } }),
  ])
  await db.collections.add(coll('c1'))
  await db.pdfFiles.add(pdf('f1', 100000))
  await db.pdfPageTexts.bulkAdd([page('f1', 1), page('f1', 2)])
}

async function snapshot(d: AkademikNotDB) {
  const files = await d.pdfFiles.toArray()
  return {
    sources: await d.sources.orderBy('id').toArray(),
    notes: await d.notes.orderBy('id').toArray(),
    collections: await d.collections.orderBy('id').toArray(),
    texts: await d.pdfPageTexts.orderBy('id').toArray(),
    files: await Promise.all(
      files.map(async (f) => ({ ...f, blob: undefined, bytes: Array.from(new Uint8Array(await f.blob.arrayBuffer())), type: f.blob.type })),
    ),
  }
}

async function exportParsed(includePdfs = true, d = db) {
  const { blob } = await createBackup({ includePdfs, format: 'json' }, d)
  const file = parseBackupText(await blob.text())
  return { file, decoded: decodeBackup(file) }
}

describe('base64', () => {
  it('round-trips all lengths and large arrays', () => {
    for (const len of [0, 1, 2, 3, 4, 5, 100, 24575, 24576, 24577, 1_000_003]) {
      const b = bytes(len)
      const out = base64ToBytes(bytesToBase64(b))
      expect(out.length).toBe(len)
      let same = true
      for (let i = 0; i < len; i++) if (out[i] !== b[i]) same = false
      expect(same).toBe(true)
    }
  })
  it('matches Buffer base64', () => {
    const b = bytes(5000)
    expect(bytesToBase64(b)).toBe(btoa(Array.from(b, (c) => String.fromCharCode(c)).join('')))
  })
})

describe('export / restore round trip', () => {
  it('export -> clear -> restore equals original incl. pdf bytes', async () => {
    await seed()
    const before = await snapshot(db)
    const { decoded, file } = await exportParsed()
    expect(file.counts).toEqual({ sources: 2, notes: 2, collections: 1, pdfFiles: 1, pdfPageTexts: 2, covers: 0, deletions: 0, concepts: 0, readingSessions: 0, pdfInk: 0 })
    await Promise.all([db.sources.clear(), db.notes.clear(), db.collections.clear(), db.pdfFiles.clear(), db.pdfPageTexts.clear()])
    await restoreBackup(decoded, db)
    expect(await snapshot(db)).toEqual(before)
  })

  it('restore replaces existing data', async () => {
    await seed()
    const { decoded } = await exportParsed()
    await db.notes.add(note('extra'))
    await db.sources.add(source('extra'))
    await restoreBackup(decoded, db)
    expect(await db.notes.count()).toBe(2)
    expect(await db.sources.get('extra')).toBeUndefined()
  })

  it('export without PDFs omits blobs but keeps meta and page texts', async () => {
    await seed()
    const { file, decoded } = await exportParsed(false)
    expect(file.data.pdfFiles).toHaveLength(1)
    expect(file.data.pdfFiles[0].blobBase64).toBeUndefined()
    expect(file.data.pdfFiles[0].name).toBe('f1.pdf')
    expect(file.data.pdfPageTexts).toHaveLength(2)
    expect(decoded.pdfFiles[0].blob).toBeUndefined()
  })

  it('restore of pdf-less backup keeps local blob of same id, drops unknown pdf record', async () => {
    await seed()
    const { decoded } = await exportParsed(false)
    const orig = await snapshot(db)
    await restoreBackup(decoded, db)
    expect((await snapshot(db)).files).toEqual(orig.files)
    // fresh device: no blob -> pdf record not imported, source and texts still are
    const fresh = new AkademikNotDB(`test-backup-fresh-${n}`)
    await restoreBackup(decoded, fresh)
    expect(await fresh.pdfFiles.count()).toBe(0)
    expect(await fresh.sources.count()).toBe(2)
    // page texts of a PDF that could not be imported are dropped (reference repair), the source loses its pdf link
    expect(await fresh.pdfPageTexts.count()).toBe(0)
    expect((await fresh.sources.get('s2'))!.pdfFileId).toBeUndefined()
  })

  it('rolls back everything when a record fails mid-restore', async () => {
    await seed()
    const before = await snapshot(db)
    const { decoded } = await exportParsed()
    const corrupt = { ...decoded, notes: [...decoded.notes, { ...decoded.notes[0], id: undefined as unknown as string }] }
    await expect(restoreBackup(corrupt, db)).rejects.toThrow()
    expect(await snapshot(db)).toEqual(before)
  })

  it('rolls back when failure happens in the last table', async () => {
    await seed()
    const before = await snapshot(db)
    const { decoded } = await exportParsed()
    const corrupt = { ...decoded, pdfPageTexts: [...decoded.pdfPageTexts, { id: {} as unknown as string, fileId: 'f1', page: 1, text: '' }] }
    await expect(restoreBackup(corrupt, db)).rejects.toThrow()
    expect(await snapshot(db)).toEqual(before)
  })
})

describe('validation', () => {
  const good = async () => JSON.parse(await (await createBackup({ includePdfs: true, format: 'json' }, db)).blob.text())

  it('accepts a valid file', async () => {
    await seed()
    const g = await good()
    expect(() => validateBackup(g)).not.toThrow()
  })
  it('rejects non-JSON', () => {
    expect(() => parseBackupText('not json')).toThrow(/JSON/)
  })
  it('rejects wrong app / version', async () => {
    const g = await good()
    expect(() => validateBackup({ ...g, app: 'other' })).toThrow(/Akademik Not/)
    expect(() => validateBackup({ ...g, formatVersion: 99 })).toThrow(/yeni/)
    expect(() => validateBackup([])).toThrow(BackupValidationError)
    expect(() => validateBackup(null)).toThrow(BackupValidationError)
  })
  it('lists problems per record', async () => {
    await seed()
    const g = await good()
    g.data.notes[0].kind = 'bogus'
    g.data.notes[1].tags = 'x'
    delete g.data.sources[0].title
    g.data.pdfFiles[0].blobBase64 = '***'
    g.data.collections.push({ ...g.data.collections[0] })
    delete g.data.pdfPageTexts
    try {
      validateBackup(g)
      expect.unreachable()
    } catch (e) {
      const p = (e as BackupValidationError).problems.join('\n')
      expect(p).toMatch(/Not #1.*kind/)
      expect(p).toMatch(/Not #2.*tags/)
      expect(p).toMatch(/Kaynak #1.*title/)
      expect(p).toMatch(/PDF dosyası #1.*base64/)
      expect(p).toMatch(/yinelenen id/)
      expect(p).toMatch(/data\.pdfPageTexts/)
    }
  })
  it('caps the problem list', async () => {
    const g = await good()
    g.data.notes = Array.from({ length: 100 }, (_, i) => ({ id: `x${i}` }))
    try {
      validateBackup(g)
      expect.unreachable()
    } catch (e) {
      expect((e as BackupValidationError).problems.length).toBeLessThanOrEqual(16)
      expect((e as BackupValidationError).message).toMatch(/daha/)
    }
  })
})

describe('merge', () => {
  async function other(setup: (d: AkademikNotDB) => Promise<void>, includePdfs = true) {
    const d = new AkademikNotDB(`test-backup-other-${n}`)
    await setup(d)
    return (await exportParsed(includePdfs, d)).decoded
  }

  it('adds missing, keeps local-only, counts correctly', async () => {
    await db.notes.add(note('local'))
    const inc = await other(async (d) => {
      await d.notes.add(note('remote'))
      await d.collections.add(coll('c9'))
    })
    const r = await mergeBackup(inc, db)
    expect(r.notes).toEqual({ added: 1, updated: 0, kept: 0 })
    expect(r.collections.added).toBe(1)
    expect((await db.notes.toArray()).map((x) => x.id).sort()).toEqual(['local', 'remote'])
  })

  it('newer wins in both directions, equal stays', async () => {
    await db.notes.bulkAdd([
      note('a', { title: 'local-new', updatedAt: 50 }),
      note('b', { title: 'local-old', updatedAt: 5 }),
      note('c', { title: 'local-eq', updatedAt: 10 }),
    ])
    await db.sources.bulkAdd([source('sa', { title: 'local-new', updatedAt: 50 }), source('sb', { title: 'local-old', updatedAt: 5 })])
    const inc = await other(async (d) => {
      await d.notes.bulkAdd([
        note('a', { title: 'remote', updatedAt: 20 }),
        note('b', { title: 'remote-new', updatedAt: 20 }),
        note('c', { title: 'remote-eq', updatedAt: 10 }),
      ])
      await d.sources.bulkAdd([source('sa', { title: 'remote', updatedAt: 20 }), source('sb', { title: 'remote-new', updatedAt: 20 })])
    })
    const r = await mergeBackup(inc, db)
    expect(r.notes).toEqual({ added: 0, updated: 1, kept: 2 })
    expect(r.sources).toEqual({ added: 0, updated: 1, kept: 1 })
    expect((await db.notes.get('a'))?.title).toBe('local-new')
    expect((await db.notes.get('b'))?.title).toBe('remote-new')
    expect((await db.notes.get('c'))?.title).toBe('local-eq')
    expect((await db.sources.get('sb'))?.title).toBe('remote-new')
  })

  it('collections and page texts: local wins if exists', async () => {
    await db.collections.add(coll('c1', 'local'))
    await db.pdfPageTexts.add({ ...page('f', 1), text: 'local' })
    const inc = await other(async (d) => {
      await d.collections.add(coll('c1', 'remote'))
      await d.pdfPageTexts.bulkAdd([{ ...page('f', 1), text: 'remote' }, page('f', 2)])
    })
    const r = await mergeBackup(inc, db)
    expect((await db.collections.get('c1'))?.name).toBe('local')
    expect((await db.pdfPageTexts.get('f:1'))?.text).toBe('local')
    expect(r.pdfPageTexts).toEqual({ added: 1, updated: 0, kept: 1 })
  })

  it('never loses or replaces a local blob; adds missing blob', async () => {
    const localBlobBytes = Array.from(bytes(500))
    await db.pdfFiles.add(pdf('f1', 500))
    const inc = await other(async (d) => {
      await d.pdfFiles.bulkAdd([{ ...pdf('f1', 800) }, pdf('f2', 300)])
    })
    const r = await mergeBackup(inc, db)
    expect(r.pdfFiles).toEqual({ added: 1, updated: 0, kept: 1 })
    const f1 = await db.pdfFiles.get('f1')
    expect(Array.from(new Uint8Array(await f1!.blob.arrayBuffer()))).toEqual(localBlobBytes)
    const f2 = await db.pdfFiles.get('f2')
    expect(f2!.blob.size).toBe(300)
  })

  it('pdf-less backup never overwrites blobs and imports sources without blob', async () => {
    await db.pdfFiles.add(pdf('f1', 500))
    const inc = await other(async (d) => {
      await d.sources.add(source('s9', { type: 'pdf', pdfFileId: 'f9' }))
      await d.pdfFiles.bulkAdd([pdf('f1', 800), pdf('f9', 300)])
    }, false)
    const r = await mergeBackup(inc, db)
    expect((await db.pdfFiles.get('f1'))!.blob.size).toBe(500)
    expect(await db.pdfFiles.get('f9')).toBeUndefined()
    expect(await db.sources.get('s9')).toBeDefined()
    expect(r.pdfSkippedNoBlob).toBe(1)
  })

  it('dangling sourceId -> null, valid refs on either side preserved', async () => {
    await db.sources.add(source('local-src'))
    const inc = await other(async (d) => {
      await d.sources.add(source('remote-src'))
      await d.notes.bulkAdd([
        note('x1', { sourceId: 'ghost' }),
        note('x2', { sourceId: 'remote-src' }),
        note('x3', { sourceId: 'local-src' }),
      ])
    })
    const r = await mergeBackup(inc, db)
    expect(r.danglingFixed).toBe(1)
    expect((await db.notes.get('x1'))!.sourceId).toBeNull()
    expect((await db.notes.get('x2'))!.sourceId).toBe('remote-src')
    expect((await db.notes.get('x3'))!.sourceId).toBe('local-src')
  })

  it('merging the same backup twice is idempotent', async () => {
    await seed()
    const { decoded } = await exportParsed()
    const r = await mergeBackup(decoded, db)
    expect(r.notes).toEqual({ added: 0, updated: 0, kept: 2 })
    expect(r.pdfFiles).toEqual({ added: 0, updated: 0, kept: 1 })
  })

  it('merge failure rolls back', async () => {
    await db.notes.add(note('keep'))
    await db.pdfFiles.add(pdf('fx', 10))
    const inc = await other(async (d) => {
      await d.notes.add(note('new1'))
    })
    const bad = { ...inc, pdfPageTexts: [{ id: {} as unknown as string, fileId: 'fx', page: 1, text: '' }] }
    await expect(mergeBackup(bad, db)).rejects.toThrow()
    expect((await db.notes.toArray()).map((x) => x.id)).toEqual(['keep'])
  })
})

describe('dexie hooks (search index integration)', () => {
  it('bulkAdd / bulkPut inside a transaction fire creating/updating hooks; clear fire deleting', async () => {
    const creating: string[] = []
    const deleting: string[] = []
    db.notes.hook('creating', (_k, obj) => void creating.push(obj.id))
    db.notes.hook('deleting', (k) => void deleting.push(String(k)))
    await db.notes.bulkAdd([note('a'), note('b')])
    expect(creating).toEqual(['a', 'b'])
    await db.notes.clear()
    expect(deleting.sort()).toEqual(['a', 'b'])
  })
})
