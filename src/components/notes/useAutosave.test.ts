import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAutosave, type SaveStatus } from './useAutosave'

type Patch = { title?: string; text?: string }

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('createAutosave', () => {
  it('debounces and merges patches into one write', async () => {
    const write = vi.fn<(p: Patch) => Promise<void>>().mockResolvedValue(undefined)
    const a = createAutosave<Patch>({ write, delayMs: 500 })
    a.schedule({ title: 'a' })
    await vi.advanceTimersByTimeAsync(300)
    a.schedule({ text: 'b' })
    await vi.advanceTimersByTimeAsync(300)
    expect(write).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(300)
    expect(write).toHaveBeenCalledTimes(1)
    expect(write).toHaveBeenCalledWith({ title: 'a', text: 'b' })
    expect(a.status()).toBe('saved')
    expect(a.hasPending()).toBe(false)
  })

  it('flush writes immediately and cancels the timer', async () => {
    const write = vi.fn<(p: Patch) => Promise<void>>().mockResolvedValue(undefined)
    const a = createAutosave<Patch>({ write })
    a.schedule({ title: 'x' })
    await expect(a.flush()).resolves.toBe(true)
    expect(write).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(2000)
    expect(write).toHaveBeenCalledTimes(1)
  })

  it('flush with nothing pending is a no-op', async () => {
    const write = vi.fn<(p: Patch) => Promise<void>>().mockResolvedValue(undefined)
    const a = createAutosave<Patch>({ write })
    await expect(a.flush()).resolves.toBe(true)
    expect(write).not.toHaveBeenCalled()
  })

  it('keeps the patch when a write fails and retries with backoff', async () => {
    const statuses: SaveStatus[] = []
    const write = vi
      .fn<(p: Patch) => Promise<void>>()
      .mockRejectedValueOnce(new Error('quota'))
      .mockRejectedValueOnce(new Error('quota'))
      .mockResolvedValue(undefined)
    const a = createAutosave<Patch>({ write, retryMs: 1000, onStatus: (s) => statuses.push(s) })
    a.schedule({ title: 'keep me' })
    await vi.advanceTimersByTimeAsync(500)
    expect(a.status()).toBe('error')
    expect(a.hasPending()).toBe(true)

    await vi.advanceTimersByTimeAsync(1000) // retry #1 fails -> next wait 2000
    expect(write).toHaveBeenCalledTimes(2)
    expect(a.status()).toBe('error')
    await vi.advanceTimersByTimeAsync(1999)
    expect(write).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(1)
    expect(write).toHaveBeenCalledTimes(3)
    expect(write).toHaveBeenLastCalledWith({ title: 'keep me' })
    expect(a.status()).toBe('saved')
    expect(a.hasPending()).toBe(false)
    expect(statuses).toContain('error')
  })

  it('newer edits win over a failed patch', async () => {
    const write = vi
      .fn<(p: Patch) => Promise<void>>()
      .mockRejectedValueOnce(new Error('x'))
      .mockResolvedValue(undefined)
    const a = createAutosave<Patch>({ write })
    a.schedule({ title: 'old', text: 'keep' })
    await vi.advanceTimersByTimeAsync(500)
    a.schedule({ title: 'new' })
    await expect(a.flush()).resolves.toBe(true)
    expect(write).toHaveBeenLastCalledWith({ title: 'new', text: 'keep' })
  })

  it('does not retry fatal errors but keeps the edit', async () => {
    const write = vi.fn<(p: Patch) => Promise<void>>().mockRejectedValue(new Error('gone'))
    const a = createAutosave<Patch>({ write, isFatal: () => true })
    a.schedule({ title: 'x' })
    await vi.advanceTimersByTimeAsync(60000)
    expect(write).toHaveBeenCalledTimes(1)
    expect(a.hasPending()).toBe(true)
    expect(a.status()).toBe('error')
  })

  it('edits made during a write are written afterwards, never overlapping', async () => {
    let release: () => void = () => {}
    let active = 0
    let maxActive = 0
    const write = vi.fn(async (_p: Patch) => {
      active += 1
      maxActive = Math.max(maxActive, active)
      await new Promise<void>((r) => {
        release = r
      })
      active -= 1
    })
    const a = createAutosave<Patch>({ write })
    a.schedule({ title: '1' })
    const first = a.flush()
    await vi.advanceTimersByTimeAsync(0)
    a.schedule({ title: '2' })
    expect(a.status()).toBe('saving')
    const second = a.flush()
    release()
    await first
    await vi.advanceTimersByTimeAsync(0)
    release()
    await expect(second).resolves.toBe(true)
    expect(write).toHaveBeenCalledTimes(2)
    expect(write).toHaveBeenLastCalledWith({ title: '2' })
    expect(maxActive).toBe(1)
    expect(a.status()).toBe('saved')
  })

  it('stop() clears timers but keeps the pending edit', async () => {
    const write = vi.fn<(p: Patch) => Promise<void>>().mockResolvedValue(undefined)
    const a = createAutosave<Patch>({ write })
    a.schedule({ title: 'x' })
    a.stop()
    await vi.advanceTimersByTimeAsync(5000)
    expect(write).not.toHaveBeenCalled()
    expect(a.hasPending()).toBe(true)
    await a.flush()
    expect(write).toHaveBeenCalledTimes(1)
  })
})
