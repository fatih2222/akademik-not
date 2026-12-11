const DAY = 24 * 60 * 60 * 1000

export function startOfDay(ts: number): number {
  const d = new Date(ts)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

export function formatDate(ts: number, withYear = true): string {
  return new Date(ts).toLocaleDateString('tr-TR', {
    day: 'numeric',
    month: 'short',
    ...(withYear ? { year: 'numeric' } : {}),
  })
}

/** "Bugün", "Dün", otherwise a long Turkish date. */
export function dayLabel(ts: number, now = Date.now()): string {
  const diff = Math.round((startOfDay(now) - startOfDay(ts)) / DAY)
  if (diff === 0) return 'Bugün'
  if (diff === 1) return 'Dün'
  const sameYear = new Date(ts).getFullYear() === new Date(now).getFullYear()
  return new Date(ts).toLocaleDateString('tr-TR', {
    day: 'numeric',
    month: 'long',
    ...(sameYear ? {} : { year: 'numeric' }),
    weekday: diff < 7 && diff > 0 ? 'long' : undefined,
  })
}

/** Short relative label for lists: "Bugün", "Dün", "3 gün önce", otherwise a date. */
export function relativeDay(ts: number, now = Date.now()): string {
  const diff = Math.round((startOfDay(now) - startOfDay(ts)) / DAY)
  if (diff <= 0) return 'Bugün'
  if (diff === 1) return 'Dün'
  if (diff < 7) return `${diff} gün önce`
  return formatDate(ts, new Date(ts).getFullYear() !== new Date(now).getFullYear())
}

/** Whole days left before a trashed item is purged (never below 0). */
export function daysLeft(deletedAt: number, retentionMs: number, now = Date.now()): number {
  return Math.max(0, Math.ceil((deletedAt + retentionMs - now) / DAY))
}

/** Greeting by local time of day. */
export function greeting(date = new Date()): string {
  const h = date.getHours()
  if (h >= 5 && h < 12) return 'Günaydın'
  if (h >= 12 && h < 18) return 'İyi günler'
  if (h >= 18 && h < 22) return 'İyi akşamlar'
  return 'İyi geceler'
}
