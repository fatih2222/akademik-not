import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { AkademikNotDB, db } from '../../data/db'
import { createNote, createSource, discardNoteIfEmpty } from '../../data/repo'
import { purgeOldTrash } from '../../data/trash'
import { savePageInk } from '../../data/pdfInk'
import { createBackup, mergeBackup, readBackupFile } from './backup'

const DAY = 86_400_000
let seq = 0
let other: AkademikNotDB

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
  other = new AkademikNotDB(`merge-safety-${++seq}`)
})

async function makeFile(d: AkademikNotDB, includePdfs = true) {
  const r = await createBackup({ includePdfs }, d)
  return readBackupFile(new File([r.blob], 'backup.zip'))
}

async function send(from: AkademikNotDB, to: AkademikNotDB, includePdfs = true) {
  return mergeBackup(await makeFile(from, includePdfs), to)
}

describe('cross-device merge safety', () => {
  it('30-day automatic purge tombstone does not delete a note restored and edited on another device', async () => {
    const now = Date.now()
    const note = await createNote({ title: 'Tez', plainText: 'eski' })
    await db.notes.update(note.id, { createdAt: now - 40 * DAY, updatedAt: now - 35 * DAY, deletedAt: now - 35 * DAY })
    await send(db, other)
    await other.notes.update(note.id, { deletedAt: null, plainText: 'uc haftalik emek', updatedAt: now - 1 * DAY })
    await purgeOldTrash()
    await send(db, other)
    expect((await other.notes.get(note.id))?.plainText).toBe('uc haftalik emek')
  })

  it('empty note cleanup tombstone does not delete text written on another device', async () => {
    const now = Date.now()
    const note = await createNote({})
    await db.notes.update(note.id, { createdAt: now - 3 * DAY, updatedAt: now - 3 * DAY })
    await send(db, other)
    await other.notes.update(note.id, { plainText: 'B yazdi', updatedAt: now - 1 * DAY })
    await discardNoteIfEmpty(note.id)
    await send(db, other)
    expect((await other.notes.get(note.id))?.plainText).toBe('B yazdi')
  })

  it('keeps local PDF link when merging a file-less backup and reconnects when the PDF arrives later', async () => {
    const pdf = { id: 'f1', name: 'k.pdf', size: 3, blob: new Blob(['abc'], { type: 'application/pdf' }), createdAt: 1 }
    const s = await createSource({ title: 'Kitap', type: 'pdf', pdfFileId: 'f1' })
    await db.pdfFiles.add(pdf)
    await send(db, other, false)
    const b = (await other.sources.get(s.id))!
    await other.sources.update(s.id, { rating: 5, updatedAt: b.updatedAt + 1000 })
    await send(other, db, false)
    expect(await db.pdfFiles.count()).toBe(1)
    expect((await db.sources.get(s.id))?.pdfFileId).toBe('f1')

    // Later full backup connects the PDF on the other device too.
    await send(db, other, true)
    expect(await other.pdfFiles.count()).toBe(1)
    expect((await other.sources.get(s.id))?.pdfFileId).toBe('f1')
  })

  it('erased PDF ink stays erased after merging an older backup', async () => {
    await createSource({ title: 'K', type: 'pdf', pdfFileId: 'f1' })
    await db.pdfFiles.add({ id: 'f1', name: 'k', size: 1, blob: new Blob(['a']), createdAt: 1 })
    await savePageInk('f1', 3, [{ tool: 'pen', color: 'ink', width: 0.002, points: [0, 0, 1, 1] }], 1000)
    const old = await makeFile(db)
    await savePageInk('f1', 3, [])
    await mergeBackup(old, db)
    expect((await db.pdfInk.toArray()).flatMap((r) => r.strokes)).toHaveLength(0)
  })
})
