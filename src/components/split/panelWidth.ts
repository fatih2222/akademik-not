/** Landscape reader: the width of the note panel is the reader's choice once they resize it. */

export const PANEL_MIN = 240
/** The reading area never gets narrower than this (a two-page spread must stay readable). */
export const MAIN_MIN = 480
export const PANEL_WIDTH_KEY = 'akademik-not:reader-panel-width'

/** Largest panel width that still leaves `MAIN_MIN` for the reading area. */
export function maxPanelWidth(containerWidth: number): number {
  return Math.max(PANEL_MIN, Math.floor(containerWidth - MAIN_MIN))
}

export function clampPanelWidth(width: number, containerWidth: number): number {
  if (!Number.isFinite(width)) return PANEL_MIN
  return Math.round(Math.min(maxPanelWidth(containerWidth), Math.max(PANEL_MIN, width)))
}

/** Keyboard step: the panel grows towards the left, so "wider" is the left arrow. */
export function stepPanelWidth(current: number, direction: 'wider' | 'narrower', big: boolean, containerWidth: number): number {
  const step = big ? 64 : 16
  return clampPanelWidth(current + (direction === 'wider' ? step : -step), containerWidth)
}

export function readPanelWidth(): number | null {
  try {
    const n = Number(localStorage.getItem(PANEL_WIDTH_KEY))
    return Number.isFinite(n) && n >= PANEL_MIN ? Math.round(n) : null
  } catch {
    return null
  }
}

export function writePanelWidth(width: number | null): void {
  try {
    if (width == null) localStorage.removeItem(PANEL_WIDTH_KEY)
    else localStorage.setItem(PANEL_WIDTH_KEY, String(Math.round(width)))
  } catch {
    /* ignore */
  }
}
