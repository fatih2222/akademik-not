import { useSyncExternalStore } from 'react'

/** wide: permanent sidebar; mid (768-1100px): icon rail; narrow (<768px): off-canvas drawer. */
export type ViewportMode = 'wide' | 'mid' | 'narrow'

const WIDE = '(min-width: 1101px)'
const MID = '(min-width: 768px)'

function read(): ViewportMode {
  if (typeof window === 'undefined' || !window.matchMedia) return 'wide'
  if (window.matchMedia(WIDE).matches) return 'wide'
  return window.matchMedia(MID).matches ? 'mid' : 'narrow'
}

function subscribe(cb: () => void) {
  const lists = [window.matchMedia(WIDE), window.matchMedia(MID)]
  lists.forEach((l) => l.addEventListener('change', cb))
  return () => lists.forEach((l) => l.removeEventListener('change', cb))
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
