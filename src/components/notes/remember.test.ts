import { describe, expect, it } from 'vitest'
import type { NoteLike } from './noteListing'
import { pickRemembered } from './remember'

const now = new Date('2026-06-10T10:00:00')
const mk = (id: string, kind: NoteLike['kind'], ageDays: number): NoteLike =>
  ({ id, kind, plainText: 'x', createdAt: now.getTime() - ageDays * 86_400_000 }) as NoteLike

describe('pickRemembered', () => {
  it('hides with fewer than 3 notes', () => {
    expect(pickRemembered([mk('a', 'quote', 9), mk('b', 'quote', 9)], now)).toBeNull()
  })
  it('prefers old quotes and is deterministic', () => {
    const ns = [mk('a', 'thought', 9), mk('b', 'quote', 9), mk('c', 'quote', 1), mk('d', 'quote', 20)]
    const p = pickRemembered(ns, now)
    expect(['b', 'd']).toContain(p?.id)
    expect(pickRemembered(ns, now)?.id).toBe(p?.id)
    expect(pickRemembered(ns, now, 1)?.id).not.toBe(p?.id)
  })
})
