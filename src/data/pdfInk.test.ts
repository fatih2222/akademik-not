import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from './db'
import { deleteFileInk, deletePageInk, getPageInk, listFileInk, pdfInkId, savePageInk } from './pdfInk'
import { addPdf, deleteSource } from './repo'
import type { InkStroke } from './types'

const stroke = (x: number): InkStroke => ({ tool: 'pen', color: 'ink', width: 0.002, points: [x, 0.1, x, 0.2] })

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
})

describe('pdf ink repo', () => {
  it('saves one row per file+page and replaces it', async () => {
    await savePageInk('f', 2, [stroke(0.1)], 10)
    await savePageInk('f', 2, [stroke(0.1), stroke(0.3)], 20)
    await savePageInk('f', 3, [stroke(0.5)], 30)
    expect(pdfInkId('f', 2)).toBe('f:2')
    expect((await getPageInk('f', 2))?.strokes).toHaveLength(2)
    expect((await getPageInk('f', 2))?.updatedAt).toBe(20)
    expect(await listFileInk('f')).toHaveLength(2)
  })

  it('an empty stroke list keeps an empty row for an inked page and skips untouched pages', async () => {
    expect(await savePageInk('f', 9, [], 10)).toBeNull()
    expect(await getPageInk('f', 9)).toBeUndefined()
    await savePageInk('f', 1, [stroke(0.1)], 10)
    expect(await savePageInk('f', 1, [], 20)).toBeNull()
    expect(await getPageInk('f', 1)).toEqual({ id: 'f:1', fileId: 'f', page: 1, strokes: [], updatedAt: 20 })
  })

  it('deletes a page and a whole file', async () => {
    await savePageInk('f', 1, [stroke(0.1)])
    await savePageInk('f', 2, [stroke(0.1)])
    await savePageInk('g', 1, [stroke(0.1)])
    await deletePageInk('f', 1)
    expect(await listFileInk('f')).toHaveLength(1)
    await deleteFileInk('f')
    expect(await listFileInk('f')).toHaveLength(0)
    expect(await listFileInk('g')).toHaveLength(1)
  })

  it('goes away when the pdf source is deleted for good', async () => {
    const { source, pdfFile } = await addPdf(new File([new Uint8Array([1])], 'a.pdf', { type: 'application/pdf' }))
    await savePageInk(pdfFile.id, 1, [stroke(0.1)])
    await deleteSource(source.id, false)
    expect(await db.pdfInk.count()).toBe(0)
  })
})
