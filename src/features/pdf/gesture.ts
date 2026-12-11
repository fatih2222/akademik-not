/** Pure math for pinch / double-tap / wheel zoom and floating bar placement. */

export interface Point {
  x: number
  y: number
}

export function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

export function midpoint(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
}

/** Ratio of the current finger distance to the starting one (1 for degenerate input). */
export function pinchRatio(startDist: number, curDist: number): number {
  if (!(startDist > 0) || !(curDist > 0)) return 1
  return curDist / startDist
}

/** Clamp a gesture ratio so `startScale * ratio` stays within [min, max]. */
export function clampRatio(startScale: number, ratio: number, min: number, max: number): number {
  if (!(startScale > 0)) return 1
  const target = Math.min(max, Math.max(min, startScale * ratio))
  return target / startScale
}

/** Ratio for a ctrl+wheel (trackpad pinch) event. */
export function wheelZoomRatio(deltaY: number, deltaMode = 0): number {
  const px = deltaMode === 1 ? deltaY * 16 : deltaMode === 2 ? deltaY * 400 : deltaY
  return Math.exp(-px * 0.01)
}

export interface Tap {
  t: number
  x: number
  y: number
}

export function isDoubleTap(prev: Tap | null, cur: Tap, maxDt = 320, maxDist = 32): boolean {
  if (!prev) return false
  return cur.t - prev.t <= maxDt && cur.t >= prev.t && Math.hypot(cur.x - prev.x, cur.y - prev.y) <= maxDist
}

/** Double tap toggles between fit-width and a fixed zoom (150% by default). */
export function doubleTapTarget(scale: number, fitScale: number, zoomed = 1.5): 'fit' | number {
  return Math.abs(scale - fitScale) < 0.02 ? Math.max(zoomed, fitScale * 1.25) : 'fit'
}

/**
 * Place the floating highlight bar. On touch screens the native callout sits above the selection
 * and the drag handles below it, so the bar keeps a larger distance from the selection.
 */
export function placeFloatingBar(args: {
  selTop: number
  selBottom: number
  selCenterX: number
  viewportWidth: number
  viewportHeight: number
  coarse: boolean
  barHeight?: number
  barHalfWidth?: number
}): { x: number; y: number } {
  const bar = args.barHeight ?? 52
  const half = args.barHalfWidth ?? 130
  const gapBelow = args.coarse ? 44 : 10
  const gapAbove = args.coarse ? 56 : 8
  const below = args.selBottom + gapBelow
  const fitsBelow = below + bar <= args.viewportHeight - 8
  const y = fitsBelow ? below : Math.max(8, args.selTop - bar - gapAbove)
  const x = Math.min(args.viewportWidth - half, Math.max(half, args.selCenterX))
  return { x, y }
}
