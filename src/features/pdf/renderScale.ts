/** Canvas sharpness vs memory: pure helpers. */

/** Max canvas pixels per page. Kept well under the per-canvas limits: on Android tablets the GPU
 * memory is shared with the system, and several zoomed pages at 16M each could freeze the device. */
export const MAX_CANVAS_PIXELS = 8_000_000
/** Beyond 2x the extra sharpness is invisible but memory grows quadratically (dpr 2.5 tablets). */
export const MAX_PIXEL_RATIO = 2

/** Backing-store pixels per CSS pixel for a page whose CSS size is `cssW` x `cssH`. */
export function renderPixelScale(dpr: number, cssW: number, cssH: number): number {
  const ratio = Math.min(MAX_PIXEL_RATIO, Number.isFinite(dpr) && dpr > 0 ? dpr : 1)
  const area = cssW * cssH
  if (!(area > 0)) return ratio
  return Math.min(ratio, Math.sqrt(MAX_CANVAS_PIXELS / area))
}
