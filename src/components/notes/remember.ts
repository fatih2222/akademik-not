import type { NoteLike } from './noteListing'

const DAY = 86_400_000

function hash(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return h >>> 0
}

/**
 * "Bugün hatırla": a note older than 3 days (quotes preferred), deterministic per calendar day.
 * `skip` steps to the next candidate. Null when fewer than 3 notes exist.
 */
export function pickRemembered(notes: readonly NoteLike[], now: Date, skip = 0): NoteLike | null {
  if (notes.length < 3) return null
  const old = notes.filter((n) => now.getTime() - n.createdAt > 3 * DAY && n.plainText.trim())
  const quotes = old.filter((n) => n.kind === 'quote')
  const pool = (quotes.length ? quotes : old).slice().sort((a, b) => a.id.localeCompare(b.id))
  if (!pool.length) return null
  const day = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}`
  return pool[(hash(day) + skip) % pool.length]
}
