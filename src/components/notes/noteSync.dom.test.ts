// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act, createElement as h } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

type EdProps = { value: unknown; onChange: (v: unknown, t: string) => void; editorRef?: { current: unknown } }
const ed = vi.hoisted(() => ({
  cur: null as null | { type: (t: string, c?: unknown) => void; shown: () => unknown },
  ocrUse: null as null | ((t: string) => void),
}))

vi.mock('../../features/editor', async () => {
  const { useEffect, useRef, createElement } = await import('react')
  return {
    Backlinks: () => null,
    NoteEditor: (p: EdProps) => {
      const shown = useRef(p.value)
      useEffect(() => {
        const me = {
          type: (t: string, c?: unknown) => {
            shown.current = c ?? { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: t }] }] }
            p.onChange(shown.current, t)
          },
          shown: () => shown.current,
        }
        ed.cur = me
        if (p.editorRef) {
          p.editorRef.current = {
            setContent: (v: unknown) => (shown.current = v),
            insertPageQuote() {},
            focus() {},
            focusStart() {},
          }
        }
      })
      return createElement('div')
    },
  }
})
vi.mock('../../features/ocr', () => ({
  OcrCaptureDialog: (p: { onUse: (t: string) => void }) => {
    ed.ocrUse = p.onUse
    return null
  },
}))

import { AppProviders } from '../../app/AppProviders'
import { createNote, createSource, db, getNote, listBacklinks } from '../../data'
import { NotePage } from '../../pages/NotePage'
import { NotesPage } from '../../pages/NotesPage'
import { ReadingSessionControl } from '../reading/ReadingSessionControl'
import { SideNotePanel } from '../split/SideNotePanel'
import { recoverNoteDrafts } from './draftJournal'

const wait = (ms: number) => act(async () => void (await new Promise((r) => setTimeout(r, ms))))
let root: Root | null = null
let host: HTMLDivElement | null = null

async function mount(el: React.ReactNode, path = '/', waitEditor = false) {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  await act(async () => root!.render(h(MemoryRouter, { initialEntries: [path] }, h(AppProviders, null, el))))
  await wait(150)
  if (waitEditor) for (let i = 0; i < 30 && !ed.cur; i++) await wait(50)
}

const doc = (t: string) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: t }] }] })
const panel = (sourceId: string) =>
  h(SideNotePanel, { sourceId, request: null, onRequestDone() {}, onClose() {}, highlightsUnder: false, onHighlightsUnderChange() {} })

beforeAll(() => {
  ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
  window.matchMedia = ((q: string) => ({
    matches: false,
    media: q,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
  })) as never
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as never
  Element.prototype.scrollIntoView = () => undefined
})

beforeEach(async () => {
  localStorage.clear()
  ed.cur = null
  ed.ocrUse = null
  await Promise.all(db.tables.map((t) => t.clear()))
})

afterEach(async () => {
  vi.restoreAllMocks()
  await act(async () => root?.unmount())
  root = null
  host?.remove()
  host = null
})

describe('side panel sync and safety', () => {
  it('keeps a new note when saving fails and the panel closes so draft recovery restores it', async () => {
    const s = await createSource({ title: 'K' })
    const n = await createNote({ sourceId: s.id })
    await mount(panel(s.id), '/panel', true)
    const real = db.notes.update.bind(db.notes)
    const spy = vi.spyOn(db.notes, 'update').mockImplementation(((id: string, p: object) =>
      'plainText' in p ? Promise.reject(new DOMException('full', 'QuotaExceededError')) : real(id, p as never)) as never)
    await act(async () => ed.cur!.type('kaybolmamasi gereken yazi'))
    await wait(650)
    await act(async () => root!.render(null))
    await wait(150)
    spy.mockRestore()
    await recoverNoteDrafts()
    expect((await db.notes.get(n.id))?.plainText).toBe('kaybolmamasi gereken yazi')
  })

  it('stores linkedNoteIds for [[links]] typed in the side panel', async () => {
    const s = await createSource({ title: 'K' })
    const target = await createNote({ title: 'Hedef', plainText: 'h' })
    await createNote({ sourceId: s.id, title: 'Kaynakli', plainText: 'x', content: doc('x') })
    await mount(panel(s.id), '/panel', true)
    await act(async () =>
      ed.cur!.type('[[Hedef]]', {
        type: 'doc',
        content: [{ type: 'paragraph', content: [{ type: 'noteLink', attrs: { noteId: target.id, label: 'Hedef' } }] }],
      }),
    )
    await wait(650)
    expect(await listBacklinks(target.id)).toHaveLength(1)
  })

  it('reloads external edits made in another window', async () => {
    const s = await createSource({ title: 'K' })
    const n = await createNote({ sourceId: s.id, title: 'T', plainText: 'ilk', content: doc('ilk') })
    await mount(panel(s.id), '/panel', true)
    await db.notes.update(n.id, { content: doc('ilk + diger pencere'), plainText: 'ilk + diger pencere', updatedAt: Date.now() + 5 })
    await wait(250)
    expect(JSON.stringify(ed.cur!.shown()) + (host?.textContent ?? '')).toMatch(/diger pencere|başka bir pencerede/)
  })
})

describe('note page sync, OCR, pin and NotesPage search', () => {
  it('"Onları yükle" stores the chosen version to IndexedDB', async () => {
    const n = await createNote({ title: 'T', plainText: 'ilk', content: doc('ilk') })
    await mount(h(Routes, null, h(Route, { path: '/notes/:id', element: h(NotePage) })), `/notes/${n.id}`, true)
    await act(async () => ed.cur!.type('benim'))
    await act(async () => void (await db.notes.update(n.id, { content: doc('onlarin'), plainText: 'onlarin', updatedAt: Date.now() + 1 })))
    // Short steps: one long act() holds back rendering, so autosave could run before the page sees the change.
    for (let i = 0; i < 16; i++) await wait(50)
    const btn = [...host!.querySelectorAll('button')].find((b) => b.textContent === 'Onları yükle')
    expect(btn).toBeTruthy()
    await act(async () => btn!.click())
    await wait(700)
    expect(JSON.stringify(ed.cur!.shown())).toContain('onlarin')
    expect((await db.notes.get(n.id))?.plainText).toBe('onlarin')
  })

  it('failed retry from a left page does not overwrite newer edits after reopening', async () => {
    const n = await createNote({ title: 'T', plainText: 'ilk', content: doc('ilk') })
    const page = h(Routes, null, h(Route, { path: '/notes/:id', element: h(NotePage) }))
    await mount(page, `/notes/${n.id}`, true)
    const spy = vi.spyOn(db.notes, 'update').mockRejectedValue(new DOMException('full', 'QuotaExceededError'))
    await act(async () => ed.cur!.type('birinci'))
    await wait(650)
    await act(async () => root!.unmount())
    host!.remove()
    await wait(50)
    spy.mockRestore()
    await mount(page, `/notes/${n.id}`, true)
    await act(async () => ed.cur!.type('ikinci, daha yeni'))
    await wait(2600)
    expect((await db.notes.get(n.id))?.plainText).toBe('ikinci, daha yeni')
  }, 15_000)

  it('appends OCR text to an unedited plain-format PDF highlight without erasing it', async () => {
    const n = await createNote({
      title: 'Vurgu',
      kind: 'quote',
      content: { type: 'plain', text: 'Eski alıntı metni' },
      plainText: 'Eski alıntı metni',
    })
    await mount(h(Routes, null, h(Route, { path: '/notes/:id', element: h(NotePage) })), `/notes/${n.id}`, true)
    await act(async () => ed.ocrUse!('Fotoğraftan gelen'))
    await wait(700)
    const after = await getNote(n.id)
    expect(JSON.stringify(after!.content)).toContain('Eski alıntı metni')
    expect(JSON.stringify(after!.content)).toContain('Fotoğraftan gelen')
  })

  it('pinning right after typing a title flushes first and does not show a conflict banner', async () => {
    const n = await createNote({ title: 'Eski', plainText: 'x', content: doc('x') })
    await mount(h(Routes, null, h(Route, { path: '/notes/:id', element: h(NotePage) })), `/notes/${n.id}`, true)
    const ta = host!.querySelector<HTMLTextAreaElement>('textarea[aria-label="Başlık"]')!
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(ta, 'Yeni başlık')
      ta.dispatchEvent(new Event('input', { bubbles: true }))
    })
    const pinBtn = host!.querySelector<HTMLButtonElement>('button[aria-label="Notu sabitle"]')!
    await act(async () => pinBtn.click())
    await wait(700)
    expect(host!.textContent).not.toContain('başka bir pencerede')
    const after = await getNote(n.id)
    expect(after!.title).toBe('Yeni başlık')
    expect(after!.pinned).toBe(true)
  })

  it('NotesPage search finds words past the 600-character excerpt limit', async () => {
    await createNote({ title: 'Uzun not', plainText: 'a '.repeat(400) + 'egemenlik' })
    await mount(h(Routes, null, h(Route, { path: '/notes', element: h(NotesPage) })), '/notes?q=egemenlik')
    await wait(250)
    expect(host!.textContent).toContain('Uzun not')
    expect(host!.textContent).not.toContain('Bu ölçütlere uyan not yok')
  })
})

describe('reading timer', () => {
  it('pauses idle time when the app was hidden and killed overnight', async () => {
    const s = await createSource({ title: 'K' })
    const now = Date.now()
    const clock = vi.spyOn(Date, 'now').mockImplementation(() => now - 14 * 3_600_000)
    await mount(h(ReadingSessionControl, { source: s }))
    await act(async () => host!.querySelector('button')!.click())
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
    await act(async () => root!.unmount())
    host!.remove()
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
    clock.mockRestore()
    await mount(h(ReadingSessionControl, { source: s }))
    expect(host!.textContent).not.toMatch(/14:00:/)
  })
})
