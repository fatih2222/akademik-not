import { useSyncExternalStore } from 'react'

/** wide: permanent sidebar; mid: icon rail; narrow: off-canvas drawer. Decided by the room left for content. */
export type ViewportMode = 'wide' | 'mid' | 'narrow'

/** Same formula as --sidebar-width in global.css: clamp(220px, 22vw, 280px). */
export function sidebarWidthFor(viewportWidth: number): number {
  return Math.min(280, Math.max(220, viewportWidth * 0.22))
}

/** The full sidebar is used only while the content next to it keeps at least this much room. */
const MIN_CONTENT = 620
/** Below this the icon rail would squeeze the content too: use the drawer. */
const MIN_RAIL_VIEWPORT = 768

export function modeForWidth(width: number): ViewportMode {
  if (width - sidebarWidthFor(width) >= MIN_CONTENT) return 'wide'
  return width >= MIN_RAIL_VIEWPORT ? 'mid' : 'narrow'
}

function read(): ViewportMode {
  if (typeof window === 'undefined') return 'wide'
  return modeForWidth(window.innerWidth)
}

function subscribe(cb: () => void) {
  window.addEventListener('resize', cb)
  window.addEventListener('orientationchange', cb)
  return () => {
    window.removeEventListener('resize', cb)
    window.removeEventListener('orientationchange', cb)
  }
}

export function useViewportMode(): ViewportMode {
  return useSyncExternalStore(subscribe, read, () => 'wide')
}

/** True when the viewport is portrait and narrower than a desktop (used by the split view). */
export function usePortrait(): boolean {
  return useSyncExternalStore(
    (cb) => {
      const l = window.matchMedia('(orientation: portrait), (max-width: 767.98px)')
      l.addEventListener('change', cb)
      return () => l.removeEventListener('change', cb)
    },
    () => window.matchMedia('(orientation: portrait), (max-width: 767.98px)').matches,
    () => false,
  )
}
