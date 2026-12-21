import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { AkademikNotDB } from '../../data/db'
import type { Collection, Note, PdfFile, PdfPageText, Source } from '../../data/types'
import { createBackup, createSnapshot, detectBackupContainer, mergeBackup, readBackupFile, restoreBackup, restoreBackupWithReport } from './backup'
import { BackupValidationError, backupFileName } from './format'
import { openZip } from './zip'

let n = 0
let db: AkademikNotDB
let other: AkademikNotDB
beforeEach(() => {
  n++
  db = new AkademikNotDB(`test-zip-a-${n}`)
  other = new AkademikNotDB(`test-zip-b-${n}`)
})

const source = (id: string, o: Partial<Source> = {}): Source => ({
  id, type: 'book', title: `Saf Aklın Eleştirisi ${id}`, authors: ['Kant'], tags: ['felsefe'], collectionIds: [], createdAt: 1, updatedAt: 10, ...o,
})
const note = (id: string, o: Partial<Note> = {}): Note => ({
  id, sourceId: null, kind: 'free', title: `Not ${id}`, content: null, plainText: 'çalışma', tags: [], collectionIds: [], createdAt: 1, updatedAt: 10, ...o,
})
const coll = (id: string, o: Partial<Collection> = {}): Collection => ({ id, name: 'Raf', color: '#fff', parentId: null, createdAt: 1, ...o })
const bytes = (len: number, seed = 7) => Uint8Array.from({ length: len }, (_, i) => (i * 31 + seed) % 256)
const pdf = (id: string, len = 1000): PdfFile => ({
  id, name: `${id}.pdf`, size: len, blob: new Blob([bytes(len)], { type: 'application/pdf' }), pageCount: 2, createdAt: 1,
})
const page = (fileId: string, p: number): PdfPageText => ({ id: `${fileId}:${p}`, fileId, page: p, text: `metin ${p} ğüşiöç` })

async function seed(d: AkademikNotDB, pdfLen = 100_000) {
  await d.collections.add(coll('c1'))
  await d.sources.bulkAdd([source('s1', { collectionIds: ['c1'], hasCover: true }), source('s2', { type: 'pdf', pdfFileId: 'f1' })])
  await d.notes.bulkAdd([note('n1', { sourceId: 's1', collectionIds: ['c1'] }), note('n2')])
  await d.pdfFiles.add(pdf('f1', pdfLen))
  await d.pdfPageTexts.bulkAdd([page('f1', 1), page('f1', 2)])
  await d.covers.add({ sourceId: 's1', blob: new Blob([bytes(300, 3)], { type: 'image/png' }), updatedAt: 5 })
  await d.deletions.add({ id: 'notes:gone', table: 'notes', recordId: 'gone', deletedAt: 99 })
}

async function dump(d: AkademikNotDB) {
  const blobBytes = async (b: Blob) => Array.from(new Uint8Array(await b.arrayBuffer()))
  return {
    sources: await d.sources.orderBy('id').toArray(),
    notes: await d.notes.orderBy('id').toArray(),
    collections: await d.collections.orderBy('id').toArray(),
    texts: await d.pdfPageTexts.orderBy('id').toArray(),
    deletions: await d.deletions.toArray(),
    files: await Promise.all((await d.pdfFiles.toArray()).map(async (f) => ({ ...f, blob: await blobBytes(f.blob), type: f.blob.type }))),
    covers: await Promise.all((await d.covers.toArray()).map(async (c) => ({ ...c, blob: await blobBytes(c.blob), type: c.blob.type }))),
  }
}

const asFile = (blob: Blob, name = 'yedek.zip') => new File([blob], name)

describe('ZIP backup (format v3)', () => {
  it('has the documented layout and a manifest', async () => {
    await seed(db)
    const { blob, counts, format } = await createBackup({ includePdfs: true }, db)
    expect(format).toBe('zip')
    expect(await detectBackupContainer(blob)).toBe('zip')
    const zip = await openZip(blob)
    expect([...zip.entries.keys()].sort()).toEqual(
      [
        'manifest.json',
        'data/sources.json', 'data/notes.json', 'data/collections.json', 'data/pdfFiles.json',
        'data/pdfPageTexts.json', 'data/covers.json', 'data/deletions.json', 'data/concepts.json', 'data/readingSessions.json', 'data/pdfInk.json',
        'files/pdf/f1.pdf', 'files/covers/s1.png',
      ].sort(),
    )
    const m = JSON.parse(await zip.text('manifest.json'))
    expect(m).toMatchObject({ app: 'akademik-not', formatVersion: 3, includesFiles: true, counts })
    expect(JSON.stringify(JSON.parse(await zip.text('data/pdfFiles.json')))).not.toMatch(/base64/i)
    expect(backupFileName(new Date(2025, 0, 5, 9, 7))).toBe('akademik-not-yedek-2025-01-05-0907.zip')
  })

  it('round trips everything incl. 5 MB pdf, cover, tombstones and unicode', async () => {
    await seed(db, 5 * 1024 * 1024)
    const before = await dump(db)
    const { blob } = await createBackup({ includePdfs: true }, db)
    const decoded = await readBackupFile(asFile(blob))
    expect(decoded.container).toBe('zip')
    expect(decoded.formatVersion).toBe(3)
    await restoreBackup(decoded, other)
    expect(await dump(other)).toEqual(before)
  }, 30_000)

  it('export without files keeps data, no files/ entries; restore keeps local blob', async () => {
    await seed(db)
    const { blob } = await createBackup({ includePdfs: false }, db)
    const zip = await openZip(blob)
    expect([...zip.entries.keys()].some((k) => k.startsWith('files/'))).toBe(false)
    const decoded = await readBackupFile(asFile(blob))
    expect(decoded.pdfFiles[0].blob).toBeUndefined()
    const before = await dump(db)
    await restoreBackup(decoded, db)
    expect(await dump(db)).toEqual(before)
  })

  it('is rebuilt on every call (no stale cache) and reflects new edits', async () => {
    await seed(db)
    const a = await createBackup({ includePdfs: false }, db)
    await db.notes.add(note('n3'))
    const b = await createBackup({ includePdfs: false }, db)
    expect(a.counts.notes).toBe(2)
    expect(b.counts.notes).toBe(3)
  })

  it('reports per-phase progress', async () => {
    await seed(db)
    const seen: string[] = []
    await createBackup({ includePdfs: true, onProgress: (d, t, p) => seen.push(`${p}:${d}/${t}`) }, db)
    expect(seen).toContain('pdf:1/1')
    expect(seen).toContain('cover:1/1')
    expect(seen[0]).toMatch(/^prepare/)
  })

  it('restores many PDFs through bounded batches', async () => {
    const files = Array.from({ length: 30 }, (_, i) => pdf(`f${i}`, 40_000))
    await db.pdfFiles.bulkAdd(files)
    await db.sources.bulkAdd(files.map((f, i) => source(`s${i}`, { type: 'pdf', pdfFileId: f.id })))
    const { blob } = await createBackup({ includePdfs: true }, db)
    const seen: number[] = []
    const r = await restoreBackupWithReport(await readBackupFile(asFile(blob)), other, { onProgress: (d, _t, p) => p === 'pdf' && seen.push(d) })
    expect(r.counts.pdfFiles).toBe(30)
    expect(await other.pdfFiles.count()).toBe(30)
    expect(seen.length).toBeGreaterThan(1)
    expect(seen.at(-1)).toBe(30)
  })
})

describe('corrupt ZIP backups are rejected cleanly', () => {
  async function exportBytes() {
    await seed(db)
    const { blob } = await createBackup({ includePdfs: true }, db)
    return new Uint8Array(await blob.arrayBuffer())
  }

  it('garbage / wrong files', async () => {
    await expect(readBackupFile(asFile(new Blob([bytes(2000)])))).rejects.toThrow(BackupValidationError)
    await expect(readBackupFile(asFile(new Blob(['merhaba'])))).rejects.toThrow(/Şerh \(Akademik Not\) yedeği değil/)
    await expect(readBackupFile(asFile(new Blob([])))).rejects.toThrow(BackupValidationError)
  })

  it('truncated archive', async () => {
    const ok = await exportBytes()
    await expect(readBackupFile(asFile(new Blob([ok.subarray(0, Math.floor(ok.length / 2))])))).rejects.toThrow(BackupValidationError)
  })

  it('flipped byte inside a PDF is caught by CRC before any DB write', async () => {
    const ok = await exportBytes()
    const zip = await openZip(new Blob([ok]))
    const e = zip.entries.get('files/pdf/f1.pdf')!
    const bad = ok.slice()
    bad[e.offset + 30 + 'files/pdf/f1.pdf'.length + 500] ^= 0xff
    await expect(readBackupFile(asFile(new Blob([bad])))).rejects.toThrow(/CRC/)
    // skipping file verification lets it through (JSON CRCs still verified)
    await expect(readBackupFile(asFile(new Blob([bad])), { verifyFiles: false })).resolves.toBeDefined()
  })

  it('flipped byte inside a JSON table', async () => {
    const ok = await exportBytes()
    const zip = await openZip(new Blob([ok]))
    const e = zip.entries.get('data/notes.json')!
    const bad = ok.slice()
    bad[e.offset + 30 + 'data/notes.json'.length + 10] ^= 0x20
    await expect(readBackupFile(asFile(new Blob([bad])))).rejects.toThrow(BackupValidationError)
  })

  it('a missing file entry or count mismatch is reported', async () => {
    await seed(db)
    const { blob } = await createBackup({ includePdfs: true }, db)
    const bytesAll = new Uint8Array(await blob.arrayBuffer())
    const zip = await openZip(blob)
    // rename the pdf entry in both the local header and central directory (same length) -> missing path
    const patched = bytesAll.slice()
    const from = new TextEncoder().encode('files/pdf/f1.pdf')
    const to = new TextEncoder().encode('files/pdf/f2.pdf')
    for (let i = 0; i < patched.length - from.length; i++) {
      if (from.every((b, k) => patched[i + k] === b)) patched.set(to, i)
    }
    expect(zip.has('files/pdf/f1.pdf')).toBe(true)
    // the pdfFiles.json path field now also changed in neither place consistently -> JSON CRC or missing file error
    await expect(readBackupFile(asFile(new Blob([patched])))).rejects.toThrow(BackupValidationError)
  })

  it('a failed restore leaves the existing data untouched', async () => {
    await seed(db)
    const before = await dump(db)
    const { blob } = await createBackup({ includePdfs: true }, db)
    const decoded = await readBackupFile(asFile(blob))
    const broken = { ...decoded, notes: [...decoded.notes, { ...decoded.notes[0], id: undefined as unknown as string }] }
    await expect(restoreBackup(broken, db)).rejects.toThrow()
    expect(await dump(db)).toEqual(before)
  })
})

describe('legacy JSON backups', () => {
  it('v2 JSON (snapshot) is auto-detected and imported', async () => {
    await seed(db)
    const snap = await createSnapshot(db)
    expect(snap.format).toBe('json')
    expect(await detectBackupContainer(snap.blob)).toBe('json')
    const decoded = await readBackupFile(asFile(snap.blob, 'a.json'))
    expect(decoded.formatVersion).toBe(2)
    expect(decoded.container).toBe('json')
    await restoreBackup(decoded, other)
    expect(await other.notes.count()).toBe(2)
    expect(await other.sources.count()).toBe(2)
  })

  it('v2 JSON with PDFs and a v1 file (no covers/deletions) import', async () => {
    await seed(db)
    const full = await createBackup({ includePdfs: true, format: 'json' }, db)
    const dec = await readBackupFile(asFile(full.blob, 'b.json'))
    await restoreBackup(dec, other)
    expect((await other.pdfFiles.get('f1'))!.blob.size).toBe(100_000)

    const v1 = {
      app: 'akademik-not', formatVersion: 1, exportedAt: 1, dbVersion: 1, includesPdfs: false,
      counts: { sources: 1, notes: 1, collections: 0, pdfFiles: 0, pdfPageTexts: 0 },
      data: { sources: [source('a')], notes: [note('b', { sourceId: 'a' })], collections: [], pdfFiles: [], pdfPageTexts: [] },
    }
    const fresh = new AkademikNotDB(`test-zip-v1-${n}`)
    const d1 = await readBackupFile(new Blob(['\ufeff' + JSON.stringify(v1)]))
    expect(d1.formatVersion).toBe(1)
    await restoreBackup(d1, fresh)
    expect(await fresh.notes.count()).toBe(1)
  })
})

describe('merge with a ZIP backup', () => {
  it('adds missing records, PDFs and covers; idempotent on repeat', async () => {
    await seed(other)
    await db.notes.add(note('local'))
    const { blob } = await createBackup({ includePdfs: true }, other)
    const decoded = await readBackupFile(asFile(blob))
    const r = await mergeBackup(decoded, db)
    expect(r.notes.added).toBe(2)
    expect(r.pdfFiles.added).toBe(1)
    expect(r.covers.added).toBe(1)
    expect((await db.pdfFiles.get('f1'))!.blob.size).toBe(100_000)
    expect(await db.notes.count()).toBe(3)
    const again = await mergeBackup(await readBackupFile(asFile(blob)), db)
    expect(again.notes).toEqual({ added: 0, updated: 0, kept: 2 })
    expect(again.pdfFiles.added).toBe(0)
  })
})

describe('reference repair', () => {
  it('restore repairs dangling notes, sources, collections, page texts and covers and reports counts', async () => {
    await seed(db)
    const { blob } = await createBackup({ includePdfs: true }, db)
    const d = await readBackupFile(asFile(blob))
    const dirty = {
      ...d,
      notes: [...d.notes, note('n9', { sourceId: 'ghost', collectionIds: ['c1', 'cx'] })],
      sources: [...d.sources, source('s9', { type: 'pdf', pdfFileId: 'nofile', collectionIds: ['cx'] })],
      collections: [...d.collections, coll('c2', { parentId: 'nope' })],
      pdfPageTexts: [...d.pdfPageTexts, page('nofile', 1)],
      covers: [...d.covers, { sourceId: 'ghost', updatedAt: 1, blob: new Blob(['x']) }],
    }
    const r = await restoreBackupWithReport(dirty, other)
    expect(r.repairs).toEqual({
      notesSourceCleared: 1,
      sourcesPdfCleared: 1,
      collectionRefsStripped: 2,
      collectionParentsCleared: 1,
      pageTextsDropped: 1,
      coversDropped: 1,
    })
    expect((await other.notes.get('n9'))!.sourceId).toBeNull()
    expect((await other.notes.get('n9'))!.collectionIds).toEqual(['c1'])
    expect((await other.sources.get('s9'))!.pdfFileId).toBeUndefined()
    expect((await other.sources.get('s9'))!.collectionIds).toEqual([])
    expect((await other.collections.get('c2'))!.parentId).toBeNull()
    expect(await other.pdfPageTexts.count()).toBe(2)
    expect(await other.covers.count()).toBe(1)
  })

  it('a clean backup needs no repairs', async () => {
    await seed(db)
    const { blob } = await createBackup({ includePdfs: true }, db)
    const r = await restoreBackupWithReport(await readBackupFile(asFile(blob)), other)
    expect(Object.values(r.repairs).every((v) => v === 0)).toBe(true)
  })

  it('merge repairs incoming records against local + incoming ids', async () => {
    await db.collections.add(coll('local-c'))
    await db.sources.add(source('local-s'))
    await other.sources.add(source('rs', { collectionIds: ['local-c', 'gone-c'], type: 'pdf', pdfFileId: 'missing-pdf' }))
    await other.notes.add(note('rn', { sourceId: 'local-s', collectionIds: ['local-c', 'gone-c'] }))
    const { blob } = await createBackup({ includePdfs: true }, other)
    const r = await mergeBackup(await readBackupFile(asFile(blob)), db)
    expect((await db.sources.get('rs'))!.collectionIds).toEqual(['local-c'])
    expect((await db.sources.get('rs'))!.pdfFileId).toBeUndefined()
    expect((await db.notes.get('rn'))!.sourceId).toBe('local-s')
    expect((await db.notes.get('rn'))!.collectionIds).toEqual(['local-c'])
    expect(r.repairs).toMatchObject({ sourcesPdfCleared: 1, collectionRefsStripped: 2 })
  })
})
