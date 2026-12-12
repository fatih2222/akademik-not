/** Pure logic for the two-page spread (Apple Books style) in paged mode. */

export const SPREAD_MIN_WIDTH = 700
/**
 * Two pages side by side must stay at least this large relative to one page fitted alone, or the
 * spread is not worth it (e.g. a landscape tablet with the note panel open shows one page).
 */
export const SPREAD_MIN_SCALE_RATIO = 0.85
/** Gap between the two pages of a spread, in CSS px. */
export const SPREAD_GAP = 2

export interface Dims {
  w: number
  h: number
}

/** Spread needs a wide area (e.g. a tablet held sideways) where two portrait pages stay large. */
export function canSpread(containerWidth: number, containerHeight: number, page: Dims | undefined): boolean {
  if (!(containerWidth >= SPREAD_MIN_WIDTH) || !(containerHeight > 0)) return false
  if (!page || !(page.w > 0) || !(page.h > 0) || page.h < page.w) return false
  const single = Math.min(containerWidth / page.w, containerHeight / page.h)
  const spread = Math.min(containerWidth / (page.w * 2 + SPREAD_GAP), containerHeight / page.h)
  return spread >= single * SPREAD_MIN_SCALE_RATIO
}

/** First (left) page of the spread that contains `page`. With `coverAlone`, page 1 is a spread of its own. */
export function spreadStart(page: number, count: number, coverAlone = true): number {
  const p = Math.min(Math.max(1, Math.round(page) || 1), Math.max(1, count))
  if (coverAlone) return p <= 1 ? 1 : p % 2 === 0 ? p : p - 1
  return p % 2 === 1 ? p : p - 1
}

/** Pages shown by the spread starting at `start` (one or two numbers). */
export function spreadPages(start: number, count: number, coverAlone = true): number[] {
  if (start < 1 || start > count) return []
  if (coverAlone && start === 1) return [1]
  return start + 1 <= count ? [start, start + 1] : [start]
}

/** Start page of the spread reached by turning `dir` from the spread containing `page`; same page at the ends. */
export function turnSpread(page: number, dir: -1 | 1, count: number, coverAlone = true): number {
  const start = spreadStart(page, count, coverAlone)
  if (dir > 0) {
    const pages = spreadPages(start, count, coverAlone)
    const next = (pages[pages.length - 1] ?? start) + 1
    return next > count ? start : next
  }
  return start <= 1 ? 1 : spreadStart(start - 1, count, coverAlone)
}

/** Pages kept mounted: the current spread plus the previous and next spread (prefetch). */
export function spreadWindow(start: number, count: number, coverAlone = true): number[] {
  const out: number[] = []
  const prev = start > 1 ? spreadStart(start - 1, count, coverAlone) : 0
  const cur = spreadPages(start, count, coverAlone)
  const nextStart = (cur[cur.length - 1] ?? start) + 1
  const lists = [prev ? spreadPages(prev, count, coverAlone) : [], cur, nextStart <= count ? spreadPages(nextStart, count, coverAlone) : []]
  for (const l of lists) out.push(...l)
  return out
}

/**
 * Page size the fit scale is computed for: a spread is always sized as two pages side by side
 * (so the lone cover keeps the same scale and sits centred).
 */
export function spreadFitDims(pages: Dims[]): Dims {
  const w = Math.max(0, ...pages.map((p) => p.w))
  const h = Math.max(0, ...pages.map((p) => p.h))
  return { w: w * 2 + SPREAD_GAP, h }
}

/** Label for the page badge: "4–5 / 20" for a spread, "4 / 20" otherwise. */
export function spreadLabel(pages: number[], count: number): string {
  if (pages.length === 0) return `– / ${count}`
  const first = pages[0]
  const last = pages[pages.length - 1]
  return first === last ? `${first} / ${count}` : `${first}–${last} / ${count}`
}
