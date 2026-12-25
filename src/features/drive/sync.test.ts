import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { AkademikNotDB, db } from '../../data/db'
import { createCollection, createNote, createSource, setConceptDescription, updateCollection } from '../../data/repo'
import { setCover } from '../../data/library'
import { mergeBackup, readBackupFile } from '../backup/backup'
import type { DriveClient } from './driveApi'
import type { DriveFile } from './helpers'
import { attachMissingBinaries, backupToDrive, dataSignature } from './sync'

let seq = 0
let other: AkademikNotDB

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
  other = new AkademikNotDB(`drive-sync-${++seq}`)
})

describe('Drive sync', () => {
  it('dataSignature detects edited concept descriptions and renamed shelves', async () => {
    await createNote({ title: 'n' })
    const c = await createCollection({ name: 'Raf' })
    await setConceptDescription('etik', 'ilk')
    const a = await dataSignature(db)
    await setConceptDescription('etik', 'uzun bir tanim')
    const b = await dataSignature(db)
    await updateCollection(c.id, { name: 'Yeni ad' })
    const d = await dataSignature(db)
    expect(a).not.toBe(b)
    expect(b).not.toBe(d)
  })

  it('changed cover reaches the other device and is not removed from Drive by it', async () => {
    const drive = new Map<string, { f: DriveFile; parent: string; blob: Blob }>()
    let k = 0
    const client = {
      ensureFolders: async () => ({ rootId: 'r', filesId: 'f' }),
      listChildren: async (p: string) => [...drive.values()].filter((x) => x.parent === p).map((x) => x.f),
      upload: async (m: { name: string; parents?: string[]; appProperties?: Record<string, string> }, blob: Blob) => {
        const id = `d${++k}`
        drive.set(id, { f: { id, name: m.name, appProperties: m.appProperties }, parent: m.parents![0], blob })
        return id
      },
      remove: async (id: string) => void drive.delete(id),
      download: async (id: string) => drive.get(id)!.blob,
    } as unknown as DriveClient

    const pull = async (to: AkademikNotDB) => {
      const zips = [...drive.values()].filter((x) => x.parent === 'r')
      const data = await readBackupFile(zips.at(-1)!.blob)
      await attachMissingBinaries('t', data, undefined, to, client)
      await mergeBackup(data, to)
    }

    const s = await createSource({ title: 'K' })
    await setCover(s.id, new Blob(['eski'], { type: 'image/png' }))
    await backupToDrive('t', undefined, db, client)
    await pull(other)
    await new Promise((r) => setTimeout(r, 5))
    await setCover(s.id, new Blob(['yeni'], { type: 'image/png' }))
    await backupToDrive('t', undefined, db, client)
    await pull(other)
    const onB = await (await other.covers.get(s.id))!.blob.text()
    await backupToDrive('t', undefined, other, client)
    const covers = await Promise.all([...drive.values()].filter((x) => x.f.appProperties?.kind === 'cover').map((x) => x.blob.text()))
    expect({ onB, covers }).toEqual({ onB: 'yeni', covers: ['yeni'] })
  })
})
