/**
 * Palm rejection: while a pen pointer is down (and for a moment after) touch pointers on the reader
 * are ignored, so a resting palm neither pinches, scrolls nor turns pages.
 */
let penDown = 0
let lastPenEnd = 0
const GRACE_MS = 250

export function penPressed(): void {
  penDown++
}

export function penReleased(): void {
  penDown = Math.max(0, penDown - 1)
  lastPenEnd = performance.now()
}

/** True while a pen is touching the screen or touched it a moment ago. */
export function penActive(): boolean {
  return penDown > 0 || performance.now() - lastPenEnd < GRACE_MS
}
