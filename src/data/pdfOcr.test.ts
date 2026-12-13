import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from './db'
import { getPageOcrWords, listOcrPages, normalizeOcrWords, pagesNeedingOcr, putIndexedTexts, savePageOcr } from './pdfOcr'

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
})

const word = { t: 'merhaba', x: 0.1, y: 0.2, w: 0.3, h: 0.05 }

describe('normalizeOcrWords', () => {
  it('turns pixel boxes into page fractions and drops empty or flat words', () => {
    const out = normalizeOcrWords(
      [
        { text: ' kitap ', x0: 100, y0: 200, x1: 300, y1: 250 },
        { text: '  ', x0: 0, y0: 0, x1: 10, y1: 10 },
        { text: 'düz', x0: 5, y0: 5, x1: 5, y1: 9 },
        { text: 'taşan', x0: 900, y0: 10, x1: 1200, y1: 50 },
      ],
      1000,
      500,
    )
    expect(out).toEqual([
      { t: 'kitap', x: 0.1, y: 0.4, w: 0.2, h: 0.1 },
      { t: 'taşan', x: 0.9, y: 0.02, w: 0.1, h: 0.08 },
    ])
  })

  it('returns nothing for an empty image', () => {
    expect(normalizeOcrWords([{ text: 'a', x0: 0, y0: 0, x1: 1, y1: 1 }], 0, 0)).toEqual([])
  })
})

describe('OCR page storage', () => {
  it('stores text with the OCR mark and word boxes', async () => {
    expect(await savePageOcr('f1', 2, ' Merhaba dünya \n', [word])).toBe(true)
    const row = await db.pdfPageTexts.get('f1:2')
    expect(row).toMatchObject({ id: 'f1:2', fileId: 'f1', page: 2, text: 'Merhaba dünya', ocr: true })
    expect(await getPageOcrWords('f1', 2)).toEqual([word])
    expect([...(await listOcrPages('f1'))]).toEqual([2])
  })

  it('never replaces a real text layer, but replaces an empty indexed row', async () => {
    await db.pdfPageTexts.bulkPut([
      { id: 'f1:1', fileId: 'f1', page: 1, text: 'Gerçek metin katmanı burada duruyor.' },
      { id: 'f1:2', fileId: 'f1', page: 2, text: '' },
    ])
    expect(await savePageOcr('f1', 1, 'tanınan', [word])).toBe(false)
    expect((await db.pdfPageTexts.get('f1:1'))?.ocr).toBeUndefined()
    expect(await savePageOcr('f1', 2, 'tanınan', [word])).toBe(true)
    expect((await db.pdfPageTexts.get('f1:2'))?.text).toBe('tanınan')
  })

  it('keeps a blank OCR result so the page is not recognised again', async () => {
    await savePageOcr('f1', 3, '', [])
    expect((await db.pdfPageTexts.get('f1:3'))?.ocr).toBe(true)
    expect(await getPageOcrWords('f1', 3)).toBeUndefined()
  })

  it('indexing never overwrites OCR rows', async () => {
    await savePageOcr('f1', 1, 'tanınan metin', [word])
    await putIndexedTexts([
      { id: 'f1:1', fileId: 'f1', page: 1, text: '' },
      { id: 'f1:2', fileId: 'f1', page: 2, text: 'ikinci sayfa' },
    ])
    expect((await db.pdfPageTexts.get('f1:1'))?.text).toBe('tanınan metin')
    expect((await db.pdfPageTexts.get('f1:2'))?.text).toBe('ikinci sayfa')
  })
})

describe('pagesNeedingOcr', () => {
  it('lists unknown and text-less pages, skipping real text and finished OCR', () => {
    const rows = new Map([
      [1, { text: 'Bu sayfada gerçek bir metin katmanı var.' }],
      [2, { text: '' }],
      [3, { text: 'tanınmış', ocr: true }],
      [4, { text: '   ' }],
    ])
    expect(pagesNeedingOcr(6, rows)).toEqual([2, 4, 5, 6])
  })
})
