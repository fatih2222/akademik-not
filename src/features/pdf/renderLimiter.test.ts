import { describe, expect, it } from 'vitest'
import { RenderLimiter } from './renderLimiter'

describe('RenderLimiter', () => {
  it('caps concurrency and releases in priority order', async () => {
    const lim = new RenderLimiter(1)
    const first = await lim.acquire()
    expect(lim.activeCount).toBe(1)
    const order: string[] = []
    const far = lim.acquire({ priority: () => 100 }).then((r) => {
      order.push('far')
      return r
    })
    const near = lim.acquire({ priority: () => 1 }).then((r) => {
      order.push('near')
      return r
    })
    expect(lim.waitingCount).toBe(2)
    first?.()
    const nearRelease = await near
    expect(order).toEqual(['near'])
    nearRelease?.()
    ;(await far)?.()
    expect(order).toEqual(['near', 'far'])
    expect(lim.activeCount).toBe(0)
  })
  it('resolves cancelled waiters with null without taking a slot', async () => {
    const lim = new RenderLimiter(1)
    const first = await lim.acquire()
    let cancelled = false
    const waiting = lim.acquire({ isCancelled: () => cancelled })
    cancelled = true
    first?.()
    expect(await waiting).toBeNull()
    expect(lim.activeCount).toBe(0)
  })
  it('release is idempotent', async () => {
    const lim = new RenderLimiter(2)
    const r = await lim.acquire()
    r?.()
    r?.()
    expect(lim.activeCount).toBe(0)
  })
})
