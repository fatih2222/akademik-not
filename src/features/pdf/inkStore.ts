/**
 * In-memory ink of the open PDF: one immutable stroke list per page, an undo stack, and debounced
 * saving (flushed on hide / unmount) so a stroke is never lost. No React, no DOM; the persistence is
 * injected (`InkIo`) so it can be tested with plain functions.
 */
import type { InkStroke } from '../../data'
import { eraseAt } from './ink'

export interface InkIo {
  load: (page: number) => Promise<InkStroke[]>
  save: (page: number, strokes: InkStroke[]) => Promise<unknown>
}

const EMPTY: InkStroke[] = []
const SAVE_DELAY = 300
const MAX_HISTORY = 200

interface HistoryEntry {
  page: number
  before: InkStroke[]
}

export class InkStore {
  private pages = new Map<number, InkStroke[]>()
  private loading = new Map<number, Promise<void>>()
  private listeners = new Map<number, Set<() => void>>()
  private anyListeners = new Set<() => void>()
  private timers = new Map<number, ReturnType<typeof setTimeout>>()
  private dirty = new Set<number>()
  private history: HistoryEntry[] = []
  private io: InkIo
  private delay: number

  constructor(io: InkIo, delay = SAVE_DELAY) {
    this.io = io
    this.delay = delay
  }

  /** Current strokes of a page (stable reference until the page changes). */
  get = (page: number): InkStroke[] => this.pages.get(page) ?? EMPTY

  isLoaded(page: number): boolean {
    return this.pages.has(page)
  }

  /** Load a page once. Never overwrites strokes added before the load finished. */
  ensure(page: number): Promise<void> {
    if (this.pages.has(page)) return Promise.resolve()
    let p = this.loading.get(page)
    if (!p) {
      p = this.io
        .load(page)
        .catch((err) => {
          console.error('PDF ink load failed', err)
          return null // stays unloaded: the next try reads it again
        })
        .then((strokes) => {
          if (strokes && !this.pages.has(page)) this.pages.set(page, strokes)
          this.loading.delete(page)
          this.emit(page)
        })
      this.loading.set(page, p)
    }
    return p
  }

  subscribe = (page: number, cb: () => void): (() => void) => {
    let set = this.listeners.get(page)
    if (!set) this.listeners.set(page, (set = new Set()))
    set.add(cb)
    return () => {
      set.delete(cb)
    }
  }

  /** Any change on any page (toolbar state). */
  subscribeAny = (cb: () => void): (() => void) => {
    this.anyListeners.add(cb)
    return () => {
      this.anyListeners.delete(cb)
    }
  }

  /** Number of undoable actions (also a cheap change counter for the toolbar). */
  undoDepth = (): number => this.history.length

  private emit(page: number) {
    this.listeners.get(page)?.forEach((cb) => cb())
    this.anyListeners.forEach((cb) => cb())
  }

  private set(page: number, strokes: InkStroke[]) {
    this.pages.set(page, strokes)
    this.dirty.add(page)
    this.schedule(page)
    this.emit(page)
  }

  private push(page: number, before: InkStroke[]) {
    this.history.push({ page, before })
    if (this.history.length > MAX_HISTORY) this.history.shift()
  }

  /** Add a finished stroke (waits for the page to load first so nothing is overwritten). */
  add(page: number, stroke: InkStroke): void {
    if (!this.pages.has(page)) {
      void this.ensure(page).then(() => {
        if (this.pages.has(page)) this.add(page, stroke)
      })
      return
    }
    const before = this.get(page)
    this.push(page, before)
    this.set(page, [...before, stroke])
  }

  /**
   * Erase strokes touched by the circle. Pass `continuing: true` for later calls of the same drag so
   * the whole drag is one undo step. Returns true when something was removed.
   */
  erase(page: number, x: number, y: number, radius: number, aspect: number, continuing = false): boolean {
    const before = this.get(page)
    const after = eraseAt(before, x, y, radius, aspect)
    if (after === before) return false
    if (!continuing) this.push(page, before)
    this.set(page, after)
    return true
  }

  /** Undo the last action (any page). Returns the page it touched, or null. */
  undo(): number | null {
    const entry = this.history.pop()
    if (!entry) return null
    this.set(entry.page, entry.before)
    return entry.page
  }

  private schedule(page: number) {
    const t = this.timers.get(page)
    if (t) clearTimeout(t)
    this.timers.set(
      page,
      setTimeout(() => {
        this.timers.delete(page)
        void this.save(page)
      }, this.delay),
    )
  }

  private async save(page: number): Promise<void> {
    if (!this.dirty.has(page)) return
    const strokes = this.get(page)
    this.dirty.delete(page)
    try {
      await this.io.save(page, strokes)
    } catch (err) {
      console.error('PDF ink save failed', err)
      this.dirty.add(page) // retried on the next change / flush
    }
  }

  /** Write every unsaved page now (page hide, unmount). */
  flush(): Promise<void> {
    const pages = [...this.dirty]
    for (const [, t] of this.timers) clearTimeout(t)
    this.timers.clear()
    return Promise.all(pages.map((p) => this.save(p))).then(() => undefined)
  }

  hasUnsaved(): boolean {
    return this.dirty.size > 0
  }
}
