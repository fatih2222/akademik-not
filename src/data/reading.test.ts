import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { computeReadingStats, dayKey, formatDuration, addReadingSession, deleteReadingSession, listSessionsForSource } from './reading'
import type { ReadingSession } from './types'

const NOW = new Date(2026, 5, 15, 14, 0).getTime()
const at = (daysAgo: number, h = 10) => new Date(2026, 5, 15 - daysAgo, h).getTime()
const sess = (daysAgo: number, min: number, from?: number, to?: number): ReadingSession => ({
  id: `${daysAgo}-${min}`, sourceId: 's', startedAt: at(daysAgo), endedAt: at(daysAgo) + min * 60000,
  durationMs: min * 60000, fromPage: from, toPage: to,
})

describe('computeReadingStats', () => {
  it('sums today/week and pages per day', () => {
    const st = computeReadingStats([sess(0, 20, 1, 11), sess(0, 10), sess(3, 30), sess(9, 99)], [], [], NOW)
    expect(st.todayMs).toBe(30 * 60000)
    expect(st.weekMs).toBe(60 * 60000)
    expect(st.last7Days).toHaveLength(7)
    expect(st.last7Days[6]).toMatchObject({ date: dayKey(NOW), pages: 10 })
  })
  it('counts streak through yesterday and via page progress', () => {
    expect(computeReadingStats([sess(1, 5), sess(2, 5)], [at(3)], [], NOW).streakDays).toBe(3)
    expect(computeReadingStats([sess(0, 5), sess(2, 5)], [], [], NOW).streakDays).toBe(1)
    expect(computeReadingStats([], [], [], NOW).streakDays).toBe(0)
    expect(computeReadingStats([sess(2, 5)], [], [], NOW).streakDays).toBe(0)
  })
  it('counts books finished this year', () => {
    const st = computeReadingStats([], [], [at(1), new Date(2025, 11, 31).getTime()], NOW)
    expect(st.booksFinishedThisYear).toBe(1)
  })
  it('formats durations', () => {
    expect(formatDuration(25 * 60000)).toBe('25 dk')
    expect(formatDuration(125 * 60000)).toBe('2 sa 5 dk')
  })
})

describe('session repo', () => {
  it('adds, lists newest first and deletes', async () => {
    const a = await addReadingSession({ sourceId: 'x', startedAt: 1, endedAt: 2, durationMs: 1000 })
    await addReadingSession({ sourceId: 'x', startedAt: 5, endedAt: 6, durationMs: 1000 })
    expect((await listSessionsForSource('x')).map((s) => s.startedAt)).toEqual([5, 1])
    await deleteReadingSession(a.id)
    expect(await listSessionsForSource('x')).toHaveLength(1)
  })
})

describe('reading stats sources', () => {
  it('editing a book (updatedAt bump) does not count as a reading day', async () => {
    const { db } = await import('./db')
    const { createSource, updateSource } = await import('./repo')
    const { getReadingStats } = await import('./reading')
    const { updateReadingProgress } = await import('./library')
    await Promise.all(db.tables.map((t) => t.clear()))
    const s = await createSource({ title: 'B', currentPage: 40 })
    await updateSource(s.id, { title: 'B2' })
    expect((await getReadingStats()).streakDays).toBe(0)
    await updateReadingProgress(s.id, 50)
    expect((await getReadingStats()).streakDays).toBe(1)
  })
})

describe('msUntilNextMidnight', () => {
  it('returns the time to the next local midnight', async () => {
    const { msUntilNextMidnight } = await import('./reading')
    expect(msUntilNextMidnight(new Date(2026, 5, 15, 23, 59, 0).getTime())).toBe(60_000)
    expect(msUntilNextMidnight(new Date(2026, 5, 15, 0, 0, 0).getTime())).toBe(24 * 3600_000)
  })
})
