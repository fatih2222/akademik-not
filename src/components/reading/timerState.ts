/** Persisted state of the single active reading session (survives navigation and reload). */
export interface TimerState {
  sourceId: string
  startedAt: number
  /** Active time already accumulated before the current run segment. */
  accumulatedMs: number
  /** Start of the current run segment; null while paused. */
  runningSince: number | null
  fromPage?: number
  /** When the app was last hidden while running (the app may be killed after that). */
  hiddenAt?: number
}

export const TIMER_KEY = 'akademik-not:readingTimer'

export function elapsedMs(t: TimerState, now = Date.now()): number {
  return t.accumulatedMs + (t.runningSince === null ? 0 : Math.max(0, now - t.runningSince))
}

export const startTimer = (sourceId: string, fromPage: number | undefined, now = Date.now()): TimerState => ({
  sourceId,
  startedAt: now,
  accumulatedMs: 0,
  runningSince: now,
  fromPage,
})

export const pauseTimer = (t: TimerState, now = Date.now()): TimerState =>
  t.runningSince === null ? t : { ...t, accumulatedMs: elapsedMs(t, now), runningSince: null }

export const resumeTimer = (t: TimerState, now = Date.now()): TimerState =>
  t.runningSince === null ? { ...t, runningSince: now } : t

export function formatClock(ms: number): string {
  const total = Math.floor(ms / 1000)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const mm = String(m).padStart(2, '0')
  const ss = String(s).padStart(2, '0')
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`
}

export function loadTimer(): TimerState | null {
  try {
    const v = JSON.parse(localStorage.getItem(TIMER_KEY) ?? 'null') as Partial<TimerState> | null
    if (!v || typeof v.sourceId !== 'string' || typeof v.startedAt !== 'number' || typeof v.accumulatedMs !== 'number') return null
    return {
      sourceId: v.sourceId,
      startedAt: v.startedAt,
      accumulatedMs: v.accumulatedMs,
      runningSince: typeof v.runningSince === 'number' ? v.runningSince : null,
      hiddenAt: typeof v.hiddenAt === 'number' ? v.hiddenAt : undefined,
      fromPage: typeof v.fromPage === 'number' ? v.fromPage : undefined,
    }
  } catch {
    return null
  }
}

export function saveTimer(t: TimerState | null): void {
  try {
    if (t) localStorage.setItem(TIMER_KEY, JSON.stringify(t))
    else localStorage.removeItem(TIMER_KEY)
  } catch {
    /* storage unavailable: the timer lasts for this page visit only */
  }
}
