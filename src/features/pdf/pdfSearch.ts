import { foldTurkish } from './fold'

/** Normalises a user query: trims and collapses whitespace, then folds. Empty string = no query. */
export function foldQuery(query: string): string {
  return foldTurkish(query.trim().replace(/\s+/g, ' '))
}

/**
 * Start offsets (in the ORIGINAL text) of all non-overlapping occurrences of `query`,
 * Turkish/diacritic-insensitive. `foldedText` may be passed when it is already folded (cache).
 */
export function findMatches(text: string, query: string, foldedText?: string): number[] {
  const q = foldQuery(query)
  if (!q) return []
  const hay = foldedText ?? foldTurkish(text)
  const out: number[] = []
  let from = 0
  for (;;) {
    const i = hay.indexOf(q, from)
    if (i < 0) break
    out.push(i)
    from = i + q.length
  }
  return out
}

/** Length of a match in the original text (folding preserves length). */
export function matchLength(query: string): number {
  return foldQuery(query).length
}

export interface PageMatch {
  page: number
  /** Index of the match inside its page (0-based). */
  index: number
}

/** Flatten per-page match counts into an ordered list of (page, index) pairs. */
export function flattenMatches(counts: ReadonlyMap<number, number> | ReadonlyArray<[number, number]>): PageMatch[] {
  const entries = Array.from(counts instanceof Map ? counts.entries() : counts).sort((a, b) => a[0] - b[0])
  const out: PageMatch[] = []
  for (const [page, n] of entries) for (let index = 0; index < n; index++) out.push({ page, index })
  return out
}

/** Cyclic step through `total` matches. */
export function stepIndex(current: number, total: number, dir: 1 | -1): number {
  if (total <= 0) return -1
  if (current < 0) return dir > 0 ? 0 : total - 1
  return (current + dir + total) % total
}

/** Index of the first match located at or after `page` (0 when none is after it). */
export function firstMatchFromPage(matches: readonly PageMatch[], page: number): number {
  const i = matches.findIndex((m) => m.page >= page)
  return i < 0 ? 0 : i
}
