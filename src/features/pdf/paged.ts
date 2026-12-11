/** Pure logic for the "Sayfa sayfa" (one page at a time) reading mode. */

export const SWIPE_MIN_DX = 60
export const SWIPE_DIRECTION_RATIO = 1.5
export const SWIPE_MAX_MS = 600
export const EDGE_FRACTION = 0.18

/** Clamp a page number into 1..count (1 while the page count is still unknown). */
export function clampPage(page: number, count: number): number {
  if (!Number.isFinite(page)) return 1
  return Math.min(Math.max(1, Math.round(page)), Math.max(1, count))
}

export interface SwipeInput {
  dx: number
  dy: number
  /** Milliseconds between pointer down and up. */
  dt: number
  /** A text selection exists (or existed when the gesture began): never a swipe. */
  hasSelection: boolean
  /** Zoomed in beyond fit: horizontal drags pan the page instead. */
  zoomed: boolean
  /** A second finger touched down during the gesture (pinch). */
  multiTouch: boolean
}

/** 1 = next page (swipe left), -1 = previous page (swipe right), 0 = not a swipe. */
export function classifySwipe(g: SwipeInput): -1 | 0 | 1 {
  if (g.hasSelection || g.zoomed || g.multiTouch) return 0
  if (g.dt > SWIPE_MAX_MS || g.dt < 0) return 0
  const ax = Math.abs(g.dx)
  if (ax <= SWIPE_MIN_DX || ax <= SWIPE_DIRECTION_RATIO * Math.abs(g.dy)) return 0
  return g.dx < 0 ? 1 : -1
}

/** Which edge zone a tap at `x` falls in: -1 left, 1 right, 0 middle. */
export function edgeZone(x: number, left: number, width: number, fraction = EDGE_FRACTION): -1 | 0 | 1 {
  if (!(width > 0)) return 0
  const rel = (x - left) / width
  if (rel < 0 || rel > 1) return 0
  if (rel < fraction) return -1
  if (rel > 1 - fraction) return 1
  return 0
}

/** Scale that fits a page of `pw` x `ph` into `cw` x `ch` minus `pad` on every side. */
export function pagedFitScale(cw: number, ch: number, pw: number, ph: number, pad: number, min: number, max: number): number {
  if (!(pw > 0) || !(ph > 0)) return 1
  const s = Math.min((cw - pad * 2) / pw, (ch - pad * 2) / ph)
  if (!Number.isFinite(s) || s <= 0) return min
  return Math.min(max, Math.max(min, s))
}

/** Pages kept mounted in paged mode: the current one first, then its neighbours (prefetch). */
export function pagedWindow(page: number, count: number): number[] {
  const out: number[] = []
  for (const p of [page - 1, page, page + 1]) if (p >= 1 && p <= count) out.push(p)
  return out
}
