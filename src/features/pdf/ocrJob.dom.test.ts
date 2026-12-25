// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const gate = vi.hoisted(() => ({ hold: null as Promise<void> | null }))
vi.mock('../ocr/pageOcr', () => ({
  closePageOcr() {},
  recognizePageCanvas: async () => {
    if (gate.hold) await gate.hold
    return { text: 'taninan metin', words: [] }
  },
}))
vi.mock('../ocr/imageUtils', () => ({ preprocess: () => document.createElement('canvas') }))

import { db } from '../../data'
import { cancelOcr, getOcrState, ocrBook, ocrPage } from './ocrJob'

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
HTMLCanvasElement.prototype.getContext = (() => ({})) as never

const mkDoc = (n: number, bad = 0) =>
  ({
    numPages: n,
    getPage: async (p: number) => {
      if (p === bad) throw new Error('bad page')
      return {
        getViewport: () => ({ width: 10, height: 10 }),
        render: () => ({ promise: Promise.resolve() }),
        getTextContent: async () => ({ items: [] }),
        cleanup() {},
      }
    },
  }) as never

const ocrPages = async (f: string) =>
  (await db.pdfPageTexts.where('fileId').equals(f).toArray())
    .filter((r) => r.ocr)
    .map((r) => r.page)
    .sort((a, b) => a - b)

beforeEach(async () => {
  gate.hold = null
  cancelOcr()
  await Promise.all(db.tables.map((t) => t.clear()))
})

describe('ocrJob resilience', () => {
  it('skips an unreadable page and keeps recognising the rest of the book', async () => {
    await ocrBook('b', mkDoc(5, 3))
    await wait(900)
    expect(await ocrPages('b')).toEqual([1, 2, 4, 5])
  })

  it('starts OCR on another book once a cancelled job finishes its current page', async () => {
    let release!: () => void
    gate.hold = new Promise<void>((r) => {
      release = r
    })
    ocrPage('a', mkDoc(1), 1)
    await wait(60)
    cancelOcr()
    ocrPage('c', mkDoc(1), 1)
    release()
    await wait(500)
    expect(getOcrState().running).toBe(false)
    expect(await ocrPages('c')).toEqual([1])
  })
})
