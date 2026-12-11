// Reading sessions (v4): repo functions, pure stats helpers and hooks.
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { db } from './db'
import type { ReadingSession } from './types'

const newId = () => crypto.randomUUID()

export interface NewReadingSession {
  sourceId: string
  startedAt: number
  endedAt: number
  durationMs: number
  fromPage?: number
  toPage?: number
}

export async function addReadingSession(input: NewReadingSession): Promise<ReadingSession> {
  const s: ReadingSession = { id: newId(), ...input, durationMs: Math.max(0, Math.round(input.durationMs)) }
  await db.readingSessions.add(s)
  return s
}

export async function deleteReadingSession(id: string): Promise<void> {
  await db.readingSessions.delete(id)
}

export function listSessionsForSource(sourceId: string): Promise<ReadingSession[]> {
  return db.readingSessions
    .where('sourceId')
    .equals(sourceId)
    .toArray()
    .then((l) => l.sort((a, b) => b.startedAt - a.startedAt))
}

/* ----------------------------- pure stats helpers ----------------------------- */

export interface DayStat {
  /** Local date, YYYY-MM-DD. */
  date: string
  ms: number
  pages: number
}

export interface ReadingStats {
  todayMs: number
  weekMs: number
  streakDays: number
  last7Days: DayStat[]
  booksFinishedThisYear: number
}

export function dayKey(ts: number): string {
  const d = new Date(ts)
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${m}-${day}`
}

/** Local noon of the day `offset` days before `now` (noon avoids DST edge cases). */
function dayBefore(now: number, offset: number): number {
  const d = new Date(now)
  d.setHours(12, 0, 0, 0)
  d.setDate(d.getDate() - offset)
  return d.getTime()
}

export function sessionPages(s: Pick<ReadingSession, 'fromPage' | 'toPage'>): number {
  return s.fromPage !== undefined && s.toPage !== undefined ? Math.max(0, s.toPage - s.fromPage) : 0
}

/**
 * @param progressTimestamps times at which a page progress was recorded (counts for the streak)
 * @param finishedAts finishedAt of finished books
 */
export function computeReadingStats(
  sessions: ReadingSession[],
  progressTimestamps: number[],
  finishedAts: number[],
  now = Date.now(),
): ReadingStats {
  const byDay = new Map<string, DayStat>()
  const active = new Set<string>()
  for (const s of sessions) {
    const k = dayKey(s.startedAt)
    const cur = byDay.get(k) ?? { date: k, ms: 0, pages: 0 }
    cur.ms += s.durationMs
    cur.pages += sessionPages(s)
    byDay.set(k, cur)
    active.add(k)
  }
  for (const t of progressTimestamps) active.add(dayKey(t))

  const last7Days: DayStat[] = []
  for (let i = 6; i >= 0; i--) {
    const k = dayKey(dayBefore(now, i))
    last7Days.push(byDay.get(k) ?? { date: k, ms: 0, pages: 0 })
  }

  // Streak: consecutive active days ending today (or yesterday, so an unread morning keeps it).
  let streak = 0
  let i = active.has(dayKey(now)) ? 0 : 1
  while (active.has(dayKey(dayBefore(now, i)))) {
    streak++
    i++
  }

  const year = new Date(now).getFullYear()
  return {
    todayMs: last7Days[6].ms,
    weekMs: last7Days.reduce((a, d) => a + d.ms, 0),
    streakDays: streak,
    last7Days,
    booksFinishedThisYear: finishedAts.filter((t) => new Date(t).getFullYear() === year).length,
  }
}

export function formatDuration(ms: number): string {
  const min = Math.round(ms / 60000)
  if (min < 60) return `${min} dk`
  const h = Math.floor(min / 60)
  const m = min % 60
  return m ? `${h} sa ${m} dk` : `${h} sa`
}

/* ---------------------------------- hooks ---------------------------------- */

export const useSessionsForSource = (sourceId: string | undefined) =>
  useLiveQuery(() => (sourceId ? listSessionsForSource(sourceId) : []), [sourceId])

export async function getReadingStats(now = Date.now()): Promise<ReadingStats> {
  const since = dayBefore(now, 60) // streaks beyond ~2 months are cut off, which keeps the query cheap
  const [sessions, sources] = await Promise.all([
    db.readingSessions.where('startedAt').aboveOrEqual(since).toArray(),
    db.sources.filter((s) => !s.deletedAt).toArray(),
  ])
  const progress = sources.filter((s) => s.progressAt !== undefined && s.progressAt >= since).map((s) => s.progressAt as number)
  const finished = sources.filter((s) => s.status === 'finished' && s.finishedAt).map((s) => s.finishedAt as number)
  return computeReadingStats(sessions, progress, finished, now)
}

/** Milliseconds until the next local midnight. */
export function msUntilNextMidnight(now = Date.now()): number {
  const d = new Date(now)
  d.setHours(24, 0, 0, 0)
  return d.getTime() - now
}

/** Re-computes the stats when the day rolls over, so "today" never goes stale. */
export const useReadingStats = () => {
  const [day, setDay] = useState(() => dayKey(Date.now()))
  useEffect(() => {
    const t = setTimeout(() => setDay(dayKey(Date.now() + 1000)), msUntilNextMidnight() + 500)
    return () => clearTimeout(t)
  }, [day])
  return useLiveQuery(() => getReadingStats(), [day])
}

