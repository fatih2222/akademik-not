/**
 * Landscape reader: the width of the note panel is the reader's choice once they resize it. It is
 * stored as a FRACTION of the split container, so it adapts to whatever space the app gets.
 */

/** Panel share of the container: 20% to 65% (so the reading area never drops under 35%). */
export const PANEL_MIN_FRACTION = 0.2
export const PANEL_MAX_FRACTION = 0.65
/** The one-row toolbar of the panel needs about this much; a 20% panel on a small window is raised to it. */
export const PANEL_MIN_PX = 240
export const PANEL_FRACTION_KEY = 'akademik-not:reader-panel-fraction'
/** Old key: a pixel width. Migrated once into a fraction, then removed. */
export const LEGACY_PANEL_WIDTH_KEY = 'akademik-not:reader-panel-width'

/** Smallest allowed fraction for a container (20%, but never below `PANEL_MIN_PX`, never above the maximum). */
export function minPanelFraction(containerWidth: number): number {
  if (!(containerWidth > 0)) return PANEL_MIN_FRACTION
  return Math.min(PANEL_MAX_FRACTION, Math.max(PANEL_MIN_FRACTION, PANEL_MIN_PX / containerWidth))
}

export function clampPanelFraction(fraction: number, containerWidth = 0): number {
  if (!Number.isFinite(fraction)) return minPanelFraction(containerWidth)
  return Math.min(PANEL_MAX_FRACTION, Math.max(minPanelFraction(containerWidth), fraction))
}

export function fractionFromWidth(width: number, containerWidth: number): number {
  if (!(containerWidth > 0)) return PANEL_MIN_FRACTION
  return clampPanelFraction(width / containerWidth, containerWidth)
}

/** Keyboard step: 16px (64px with Shift) of the current container; the panel grows to the left. */
export function stepPanelFraction(current: number, direction: 'wider' | 'narrower', big: boolean, containerWidth: number): number {
  if (!(containerWidth > 0)) return clampPanelFraction(current, containerWidth)
  const step = (big ? 64 : 16) / containerWidth
  return clampPanelFraction(current + (direction === 'wider' ? step : -step), containerWidth)
}

export function readPanelFraction(): number | null {
  try {
    const raw = localStorage.getItem(PANEL_FRACTION_KEY)
    if (raw == null) return null
    const n = Number(raw)
    return Number.isFinite(n) && n >= 0.1 && n <= 0.9 ? clampPanelFraction(n) : null
  } catch {
    return null
  }
}

export function writePanelFraction(fraction: number | null): void {
  try {
    localStorage.removeItem(LEGACY_PANEL_WIDTH_KEY)
    if (fraction == null) localStorage.removeItem(PANEL_FRACTION_KEY)
    else localStorage.setItem(PANEL_FRACTION_KEY, fraction.toFixed(4))
  } catch {
    /* ignore */
  }
}

/** An old pixel width that has not been converted yet (only when no fraction is stored). */
export function readLegacyPanelPx(): number | null {
  try {
    if (localStorage.getItem(PANEL_FRACTION_KEY) != null) return null
    const n = Number(localStorage.getItem(LEGACY_PANEL_WIDTH_KEY))
    return Number.isFinite(n) && n >= 100 ? Math.round(n) : null
  } catch {
    return null
  }
}
