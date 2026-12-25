// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act, createElement as h, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { BrowserRouter, Route, Routes, useNavigate, type NavigateFunction } from 'react-router-dom'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const fake = vi.hoisted(() => ({
  numPages: 10,
  badPages: new Set<number>(),
  openError: null as Error | null,
  texts: new Map<number, string>(),
  ocr: new Set<(s: unknown, f?: unknown) => void>(),
  toasts: [] as string[],
}))

vi.mock('../features/pdf/pdfjs', () => {
  const doc = {
    get numPages() {
      return fake.numPages
    },
    getPage: async (p: number) => {
      if (fake.badPages.has(p)) throw new Error('bad page ' + p)
      return {
        getViewport: ({ scale }: { scale: number }) => ({ width: 600 * scale, height: 800 * scale }),
        getTextContent: async () => ({ items: [{ str: fake.texts.get(p) ?? 'sayfa metni burada duruyor ' + p, hasEOL: false }] }),
        cleanup() {},
      }
    },
    getMetadata: async () => ({ info: {} }),
  }
  return {
    pdfjs: {},
    openPdfBlob: async () => ({
      promise: fake.openError ? Promise.reject(fake.openError) : Promise.resolve(doc),
      destroy: async () => undefined,
    }),
  }
})
vi.mock('../features/pdf/PdfPageView', () => ({ PdfPageView: () => null }))
vi.mock('../features/pdf/ocrJob', () => {
  const idle = { fileId: null, running: false, done: 0, total: 0, error: null }
  return {
    getOcrState: () => idle,
    cancelOcr() {},
    ocrBook() {},
    ocrPage() {},
    isOcrRunning: () => false,
    subscribeOcr: (l: (s: unknown, f?: unknown) => void) => {
      fake.ocr.add(l)
      return () => fake.ocr.delete(l)
    },
  }
})
vi.mock('../components/split', () => ({
  SplitView: (p: { main: unknown }) => p.main,
  SideNotePanel: () => null,
  readLegacyPanelPx: () => null,
  readPanelFraction: () => null,
  writePanelFraction() {},
}))
vi.mock('../components/reading', () => ({ ReadingSessionControl: () => null }))
vi.mock('../components/ui', async (orig) => {
  const push = (k: string) => (m: string) => {
    fake.toasts.push(k + ': ' + m)
    return 'id'
  }
  const toast = { success: push('success'), error: push('error'), info: push('info'), dismiss() {} }
  return { ...(await orig<object>()), useToast: () => toast, usePrompt: () => async () => null, useConfirm: () => async () => true }
})

import { createSource, db } from '../data'
import { usePdfUpload } from '../components/library/usePdfUpload'
import { indexPdfText } from '../features/pdf'
import { PdfPage } from './PdfPage'

const wait = (ms: number) => act(async () => void (await new Promise((r) => setTimeout(r, ms))))
async function until(ok: () => boolean, ms = 3000) {
  const end = Date.now() + ms
  while (!ok() && Date.now() < end) await wait(20)
}

let root: Root | null = null
let host: HTMLElement | null = null
let nav: NavigateFunction

function Nav() {
  const n = useNavigate()
  useEffect(() => {
    nav = n
  })
  return null
}

async function open(entry: string) {
  host = document.createElement('div')
  document.body.append(host)
  window.history.pushState(null, '', entry)
  root = createRoot(host)
  await act(async () =>
    root!.render(
      h(
        BrowserRouter,
        null,
        h(Nav),
        h(
          Routes,
          null,
          h(Route, { path: '/pdf/:fileId', element: h(PdfPage) }),
          h(Route, { path: '*', element: h('p', null, 'other') }),
        ),
      ),
    ),
  )
  await until(() => !!host?.querySelector('[data-paged-stage]'), 2500)
}

const reader = () => host!.querySelector<HTMLElement>('[data-current-page]')!
const page = () => Number(reader()?.dataset.currentPage)
const key = (k: string) =>
  act(async () => {
    reader().dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))
  })
async function turn(k: string, n: number) {
  for (let i = 0; i < n; i++) {
    await key(k)
    await wait(25)
  }
}
const type = (el: HTMLInputElement, v: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
const click = (label: string) =>
  act(async () => {
    host!.querySelector<HTMLElement>(`[aria-label="${label}"]`)!.click()
  })

beforeAll(() => {
  ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 700 })
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 1000 })
  HTMLElement.prototype.scrollTo = (() => undefined) as never
  HTMLElement.prototype.scrollBy = (() => undefined) as never
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as never
  window.matchMedia = ((q: string) => ({
    matches: false,
    media: q,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
  })) as never
})

beforeEach(async () => {
  localStorage.clear()
  localStorage.setItem('akademik-not:pdf-spread', '0')
  fake.numPages = 10
  fake.badPages.clear()
  fake.texts.clear()
  fake.openError = null
  fake.toasts.length = 0
  await Promise.all(db.tables.map((t) => t.clear()))
})

afterEach(async () => {
  await act(async () => root?.unmount())
  root = null
  host?.remove()
  host = null
})

async function book(extra: object = {}) {
  await db.pdfFiles.add({ id: 'f', name: 'f.pdf', size: 1, blob: new Blob(['x']), createdAt: 1 } as never)
  return createSource({ type: 'book', title: 'Kitap', pdfFileId: 'f', ...extra } as never)
}

async function searchKant() {
  fake.texts.set(2, 'kant burada')
  fake.texts.set(9, 'kant tekrar')
  await book({ currentPage: 8 })
  await open('/pdf/f')
  await wait(150)
  await click('Ara')
  await wait(60)
  await type(host!.querySelector<HTMLInputElement>('input[type=search]')!, 'kant')
  await until(() => page() === 9)
  await wait(250)
  expect(page()).toBe(9)
}

describe('PdfPage reader behaviour', () => {
  it('back navigation returns to the last read page instead of the initial ?page=', async () => {
    const s = await book({ currentPage: 3 })
    await open('/pdf/f?page=3')
    await turn('PageDown', 5)
    await wait(600)
    await act(async () => void nav('/sources/x'))
    await wait(150)
    expect((await db.sources.get(s.id))!.currentPage).toBe(8)
    await act(async () => void nav(-1))
    await until(() => !!host?.querySelector('[data-paged-stage]'))
    expect(page()).toBe(8)
  })

  it('navigating to another ?page= of the already open book jumps there', async () => {
    await book()
    await open('/pdf/f?page=3')
    await act(async () => void nav('/pdf/f?page=7'))
    await until(() => page() === 7)
    expect(page()).toBe(7)
  })

  it('freeze guard opens page 1 ignoring saved view and matching ?page=', async () => {
    const s = await book({ currentPage: 8 })
    localStorage.setItem('akademik-not:pdf-opening:' + s.id, '8')
    localStorage.setItem('akademik-not:pdf-view:f', '{"page":8}')
    await open('/pdf/f')
    expect(fake.toasts.join()).toContain('baştan açıldı')
    expect(page()).toBe(1)

    await act(async () => root?.unmount())
    host?.remove()
    localStorage.setItem('akademik-not:pdf-opening:' + s.id, '8')
    await open('/pdf/f?page=8')
    expect(page()).toBe(1)
  })

  it('saves and resumes past an outdated source totalPages when the PDF is longer', async () => {
    await book({ totalPages: 6 })
    await open('/pdf/f')
    await turn('PageDown', 8)
    expect(page()).toBe(9)
    await wait(600)
    await act(async () => void nav('/x'))
    await wait(150)
    await act(async () => void nav('/pdf/f'))
    await until(() => !!host?.querySelector('[data-paged-stage]'))
    expect(page()).toBe(9)
  })

  it('OCR finishing another page does not move the reader when search is open', async () => {
    await searchKant()
    for (let i = 0; i < 10 && page() > 5; i++) await turn('PageUp', 1)
    expect(page()).toBe(5)
    await act(async () => {
      for (const l of fake.ocr) l({ fileId: 'f', running: true, done: 1, total: 5, error: null }, { fileId: 'f', page: 7 })
    })
    await wait(450)
    expect(page()).toBe(5)
  })

  it('reopening the search bar does not jump back to the previous match', async () => {
    await searchKant()
    await click('Aramayı kapat (Esc)')
    await wait(60)
    for (let i = 0; i < 10 && page() > 5; i++) await turn('PageUp', 1)
    expect(page()).toBe(5)
    await click('Ara')
    await wait(250)
    expect(page()).toBe(5)
  })

  it('broken first page still renders and a broken middle page does not block indexing the rest', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    fake.badPages.add(1)
    await book()
    await open('/pdf/f')
    expect(host!.textContent).not.toContain('PDF yükleniyor…')

    fake.badPages.clear()
    fake.badPages.add(3)
    await indexPdfText('f')
    errSpy.mockRestore()
    expect((await db.pdfPageTexts.toArray()).map((r) => r.page).sort((a, b) => a - b)).toEqual([1, 2, 4, 5, 6, 7, 8, 9, 10])
  })

  it('password-protected PDF upload is reported as unreadable, not ready for search', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    fake.openError = Object.assign(new Error('password'), { name: 'PasswordException' })
    let up!: (f: File[]) => Promise<void>
    function Uploader() {
      const u = usePdfUpload()
      useEffect(() => {
        up = u.upload
      })
      return null
    }
    host = document.createElement('div')
    root = createRoot(host)
    await act(async () => root!.render(h(Uploader)))
    await wait(60)
    await act(async () => {
      await up([new File(['%PDF-1.7 x'], 'kilitli.pdf', { type: 'application/pdf' })])
    })
    await wait(250)
    errSpy.mockRestore()
    expect(fake.toasts.join()).not.toContain('metin aramasına hazır')
    expect(fake.toasts.join()).toContain('parola korumalı')
  })
})
