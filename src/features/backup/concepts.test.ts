import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { AkademikNotDB } from '../../data/db'
import type { Note } from '../../data/types'
import { createBackup, mergeBackup, readBackupFile, restoreBackup } from './backup'
import { decodeBackup, parseBackupText } from './format'

let n = 0
let a: AkademikNotDB
let b: AkademikNotDB
beforeEach(() => {
  n++
  a = new AkademikNotDB(`test-concepts-a-${n}`)
  b = new AkademikNotDB(`test-concepts-b-${n}`)
})

const link = (id: string) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'noteLink', attrs: { noteId: id, label: 'L' } }] }] })
const note = (id: string, o: Partial<Note> = {}): Note => ({
  id, sourceId: null, kind: 'free', title: id, content: null, plainText: '', tags: [], collectionIds: [],
  createdAt: 1, updatedAt: 10, ...o,
})

describe('concepts in backups', () => {
  for (const format of ['zip', 'json'] as const) {
    it(`round-trips concepts and note links (${format})`, async () => {
      await a.notes.bulkAdd([note('n1', { content: link('n2'), linkedNoteIds: ['n2'] }), note('n2')])
      await a.concepts.add({ tag: 'ahlak', description: 'Ne yapmalı?', updatedAt: 5 })
      const { blob, counts } = await createBackup({ includePdfs: false, format }, a)
      expect(counts.concepts).toBe(1)
      const data = await readBackupFile(blob)
      expect(data.concepts).toEqual([{ tag: 'ahlak', description: 'Ne yapmalı?', updatedAt: 5 }])
      await restoreBackup(data, b)
      expect(await b.concepts.toArray()).toEqual(data.concepts)
      expect((await b.notes.where('linkedNoteIds').equals('n2').toArray()).map((x) => x.id)).toEqual(['n1'])
    })
  }

  it('imports old backups without concepts and derives linkedNoteIds', async () => {
    await a.notes.bulkAdd([note('n1', { content: link('n2') }), note('n2')])
    const { blob } = await createBackup({ includePdfs: false, format: 'json' }, a)
    const file = JSON.parse(await blob.text())
    delete file.data.concepts
    delete file.counts.concepts
    for (const x of file.data.notes) delete x.linkedNoteIds
    const data = decodeBackup(parseBackupText(JSON.stringify(file)))
    expect(data.concepts).toEqual([])
    await b.concepts.add({ tag: 'keep', description: 'local', updatedAt: 1 })
    await restoreBackup(data, b)
    expect(await b.concepts.count()).toBe(0) // restore replaces everything
    expect((await b.notes.get('n1'))!.linkedNoteIds).toEqual(['n2'])
  })

  it('merge: newer concept wins, local-only and new ones stay', async () => {
    await a.concepts.bulkAdd([
      { tag: 'x', description: 'new', updatedAt: 50 },
      { tag: 'y', description: 'old-in-file', updatedAt: 5 },
      { tag: 'z', description: 'only-file', updatedAt: 7 },
    ])
    const { blob } = await createBackup({ includePdfs: false, format: 'zip' }, a)
    await b.concepts.bulkAdd([
      { tag: 'x', description: 'old', updatedAt: 10 },
      { tag: 'y', description: 'local-newer', updatedAt: 20 },
      { tag: 'w', description: 'only-local', updatedAt: 1 },
    ])
    const res = await mergeBackup(await readBackupFile(blob), b)
    expect(res.concepts).toEqual({ added: 1, updated: 1, kept: 1 })
    const all = Object.fromEntries((await b.concepts.toArray()).map((c) => [c.tag, c.description]))
    expect(all).toEqual({ x: 'new', y: 'local-newer', z: 'only-file', w: 'only-local' })
  })
})
