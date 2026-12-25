// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act, createElement as h } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { AppProviders } from '../../app/AppProviders'
import { createNote, db } from '../../data'
import { SearchPage } from './SearchPage'
import { SearchIndex, getSearchIndex } from './searchIndex'

const wait = (ms: number) => act(async () => void (await new Promise((r) => setTimeout(r, ms))))

let root: Root | null = null
let host: HTMLDivElement | null = null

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
  HTMLElement.prototype.scrollIntoView = () => undefined
})

beforeEach(async () => {
  localStorage.clear()
  await Promise.all(db.tables.map((t) => t.clear()))
})

afterEach(async () => {
  await act(async () => root?.unmount())
  root = null
  host?.remove()
  host = null
})

describe('search behaviour', () => {
  it("searching Kur'an matches Kur’an without matching every word starting with kur", async () => {
    await createNote({ title: 'Kur’an tefsiri', plainText: 'Kur’an' })
    await createNote({ title: 'Kurum sosyolojisi', plainText: 'kurumlar' })
    const ix = new SearchIndex()
    await ix.start()
    expect(ix.search({ query: "Kur'an" }).hits.map((x) => x.title)).toEqual(['Kur’an tefsiri'])
    ix.destroy()
  })

  it('pressing Enter immediately after typing opens the matching note instead of a stale browse row', async () => {
    const kant = await createNote({ title: 'Kant', plainText: 'kant' })
    await new Promise((r) => setTimeout(r, 15))
    await createNote({ title: 'Alakasız', plainText: 'market' })
    await getSearchIndex().start()
    await getSearchIndex().reconcile()

    let path = ''
    const Loc = () => {
      path = useLocation().pathname
      return null
    }
    host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    await act(async () =>
      root!.render(
        h(
          MemoryRouter,
          { initialEntries: ['/search'] },
          h(
            AppProviders,
            null,
            h(Loc),
            h(Routes, null, h(Route, { path: '/search', element: h(SearchPage) }), h(Route, { path: '*', element: null })),
          ),
        ),
      ),
    )
    await wait(300)

    const el = host.querySelector<HTMLInputElement>('input[type=search]')!
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, 'kant')
      el.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await wait(50)
    await act(async () => {
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    })
    await wait(100)
    expect(path).toBe(`/notes/${kant.id}`)
  })
})
