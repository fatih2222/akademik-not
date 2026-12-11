import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { AkademikNotDB } from '../../data/db'
import type { ReadingSession } from '../../data/types'
import { createBackup, mergeBackup, readBackupFile, restoreBackup } from './backup'
import { decodeBackup, parseBackupText } from './format'

let n = 0
let a: AkademikNotDB
let b: AkademikNotDB
beforeEach(() => {
  n++
  a = new AkademikNotDB(`test-reading-a-${n}`)
  b = new AkademikNotDB(`test-reading-b-${n}`)
})
const rs = (id: string, endedAt: number, durationMs = 1000): ReadingSession => ({ id, sourceId: 's', startedAt: 1, endedAt, durationMs })

describe('reading sessions in backups', () => {
  for (const format of ['zip', 'json'] as const) {
    it(`round-trips (${format})`, async () => {
      await a.readingSessions.add({ ...rs('r1', 10), fromPage: 3, toPage: 9 })
      const { blob, counts } = await createBackup({ includePdfs: false, format }, a)
      expect(counts.readingSessions).toBe(1)
      const data = await readBackupFile(blob)
      await restoreBackup(data, b)
      expect(await b.readingSessions.toArray()).toEqual(data.readingSessions)
    })
  }

  it('imports old backups without the table', async () => {
    await a.readingSessions.add(rs('r1', 10))
    const { blob } = await createBackup({ includePdfs: false, format: 'json' }, a)
    const file = JSON.parse(await blob.text())
    delete file.data.readingSessions
    delete file.counts.readingSessions
    const data = decodeBackup(parseBackupText(JSON.stringify(file)))
    expect(data.readingSessions).toEqual([])
    await restoreBackup(data, b)
    expect(await b.readingSessions.count()).toBe(0)
  })

  it('merge: newer endedAt wins, others stay', async () => {
    await a.readingSessions.bulkAdd([rs('x', 50, 111), rs('y', 5, 222), rs('z', 7)])
    const { blob } = await createBackup({ includePdfs: false, format: 'zip' }, a)
    await b.readingSessions.bulkAdd([rs('x', 10, 1), rs('y', 9, 2), rs('only-local', 1, 1)])
    const res = await mergeBackup(await readBackupFile(blob), b)
    expect(res.readingSessions).toEqual({ added: 1, updated: 1, kept: 1 })
    const all = Object.fromEntries((await b.readingSessions.toArray()).map((r) => [r.id, r.durationMs]))
    expect(all).toMatchObject({ x: 111, y: 2, 'only-local': 1 })
  })
})
