import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { AkademikNotDB } from '../../data/db'
import type { PdfInk } from '../../data/types'
import { createBackup, mergeBackup, readBackupFile, restoreBackup } from './backup'
import { decodeBackup, parseBackupText } from './format'

let n = 0
let a: AkademikNotDB
let b: AkademikNotDB
beforeEach(() => {
  n++
  a = new AkademikNotDB(`test-ink-a-${n}`)
  b = new AkademikNotDB(`test-ink-b-${n}`)
})
const ink = (file: string, page: number, updatedAt: number, x = 0.1): PdfInk => ({
  id: `${file}:${page}`,
  fileId: file,
  page,
  updatedAt,
  strokes: [{ tool: 'pen', color: 'ink', width: 0.0022, points: [x, 0.2, x + 0.1, 0.3, x + 0.2, 0.25] }],
})

describe('pdf ink in backups', () => {
  for (const format of ['zip', 'json'] as const) {
    it(`round-trips (${format})`, async () => {
      await a.pdfInk.bulkAdd([ink('f1', 1, 10), ink('f1', 4, 20)])
      const { blob, counts } = await createBackup({ includePdfs: false, format }, a)
      expect(counts.pdfInk).toBe(2)
      const data = await readBackupFile(blob)
      expect(data.counts.pdfInk).toBe(2)
      await restoreBackup(data, b)
      expect((await b.pdfInk.toArray()).sort((x, y) => x.page - y.page)).toEqual([ink('f1', 1, 10), ink('f1', 4, 20)])
    })
  }

  it('imports old backups without the table', async () => {
    await a.pdfInk.add(ink('f1', 1, 10))
    const { blob } = await createBackup({ includePdfs: false, format: 'json' }, a)
    const file = JSON.parse(await blob.text())
    delete file.data.pdfInk
    delete file.counts.pdfInk
    const data = decodeBackup(parseBackupText(JSON.stringify(file)))
    expect(data.pdfInk).toEqual([])
    await b.pdfInk.add(ink('keep', 1, 5))
    await restoreBackup(data, b)
    expect(await b.pdfInk.count()).toBe(0)
  })

  it('rejects a malformed stroke', async () => {
    await a.pdfInk.add(ink('f1', 1, 10))
    const { blob } = await createBackup({ includePdfs: false, format: 'json' }, a)
    const file = JSON.parse(await blob.text())
    file.data.pdfInk[0].strokes[0].points = ['x']
    expect(() => parseBackupText(JSON.stringify(file))).toThrow()
  })

  it('merge: newer updatedAt wins, local-only stays', async () => {
    await a.pdfInk.bulkAdd([ink('f', 1, 50, 0.5), ink('f', 2, 5, 0.5), ink('f', 3, 7)])
    const { blob } = await createBackup({ includePdfs: false, format: 'zip' }, a)
    await b.pdfInk.bulkAdd([ink('f', 1, 10, 0.1), ink('f', 2, 9, 0.1), ink('f', 9, 1)])
    const res = await mergeBackup(await readBackupFile(blob), b)
    expect(res.pdfInk).toEqual({ added: 1, updated: 1, kept: 1 })
    const all = Object.fromEntries((await b.pdfInk.toArray()).map((r) => [r.id, r.strokes[0].points[0]]))
    expect(all).toMatchObject({ 'f:1': 0.5, 'f:2': 0.1, 'f:3': 0.1, 'f:9': 0.1 })
  })
})
