import type { Source } from './types'

function hash(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/** Deterministic muted color from a title (used when a source has no cover image). */
export function coverColorForTitle(title: string): string {
  const h = hash(title.trim().toLowerCase()) % 360
  return `hsl(${h} 38% 36%)`
}

/** The source's stored cover color, or one generated from its title. */
export function sourceCoverColor(source: Pick<Source, 'title' | 'coverColor'>): string {
  return source.coverColor || coverColorForTitle(source.title)
}
