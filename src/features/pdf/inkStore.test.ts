import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { InkStroke } from '../../data'
import { InkStore } from './inkStore'

const stroke = (x: number): InkStroke => ({ tool: 'pen', color: 'ink', width: 0.002, points: [x, 0.1, x + 0.1, 0.1] })

function makeStore(initial: Record<number, InkStroke[]> = {}) {
  const saved = new Map<number, InkStroke[]>()
  const save = vi.fn(async (page: number, s: InkStroke[]) => void saved.set(page, s))
  const store = new InkStore({ load: async (p) => initial[p] ?? [], save }, 300)
  return { store, saved, save }
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('InkStore', () => {
  it('loads a page once and adds strokes after the load', async () => {
    const { store } = makeStore({ 1: [stroke(0.1)] })
    store.add(1, stroke(0.5)) // before the load finished
    await vi.advanceTimersByTimeAsync(0)
    expect(store.get(1).map((s) => s.points[0])).toEqual([0.1, 0.5])
  })

  it('debounces saves and flushes on demand without losing strokes', async () => {
    const { store, saved, save } = makeStore()
    await store.ensure(2)
    store.add(2, stroke(0.1))
    store.add(2, stroke(0.2))
    expect(save).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(300)
    expect(save).toHaveBeenCalledTimes(1)
    expect(saved.get(2)).toHaveLength(2)
    store.add(2, stroke(0.3))
    await store.flush()
    expect(saved.get(2)).toHaveLength(3)
    expect(store.hasUnsaved()).toBe(false)
  })

  it('undo restores the previous state of the last touched page', async () => {
    const { store } = makeStore()
    await store.ensure(1)
    await store.ensure(2)
    store.add(1, stroke(0.1))
    store.add(2, stroke(0.2))
    expect(store.undoDepth()).toBe(2)
    expect(store.undo()).toBe(2)
    expect(store.get(2)).toHaveLength(0)
    expect(store.get(1)).toHaveLength(1)
    expect(store.undo()).toBe(1)
    expect(store.undo()).toBeNull()
  })

  it('one erase drag is one undo step', async () => {
    const { store } = makeStore({ 1: [stroke(0.1), stroke(0.5)] })
    await store.ensure(1)
    expect(store.erase(1, 0.15, 0.1, 0.01, 1)).toBe(true)
    expect(store.erase(1, 0.55, 0.1, 0.01, 1, true)).toBe(true)
    expect(store.erase(1, 0.9, 0.9, 0.01, 1, true)).toBe(false)
    expect(store.get(1)).toHaveLength(0)
    expect(store.undoDepth()).toBe(1)
    store.undo()
    expect(store.get(1)).toHaveLength(2)
  })

  it('notifies page subscribers with a new array reference', async () => {
    const { store } = makeStore()
    await store.ensure(1)
    const cb = vi.fn()
    const off = store.subscribe(1, cb)
    const before = store.get(1)
    store.add(1, stroke(0.1))
    expect(cb).toHaveBeenCalled()
    expect(store.get(1)).not.toBe(before)
    off()
  })

  it('does not overwrite existing ink if reading the page failed', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    let stored = [stroke(0.1), stroke(0.2)]
    const store = new InkStore(
      {
        load: () => Promise.reject(new Error('UnknownError')),
        save: async (_p, next) => void (stored = next),
      },
      10,
    )
    await store.ensure(1)
    store.add(1, stroke(0.3))
    await vi.advanceTimersByTimeAsync(50)
    errSpy.mockRestore()
    expect(stored).toHaveLength(2)
  })
})
