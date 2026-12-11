import type { PointerEvent as ReactPointerEvent } from 'react'

export const HIGHLIGHT_COLORS = [
  { label: 'Sarı', color: '#fff3b0' },
  { label: 'Yeşil', color: '#c9ecc4' },
  { label: 'Mavi', color: '#c6e2f7' },
  { label: 'Pembe', color: '#f7cfe0' },
]

const isApple = typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent)
export const MOD = isApple ? '⌘' : 'Ctrl'

/** Keep the editor selection/keyboard when a toolbar control is pressed (mouse and touch). */
export const keepSelection = {
  onMouseDown: (e: { preventDefault: () => void }) => e.preventDefault(),
  onPointerDown: (e: ReactPointerEvent) => {
    if (e.pointerType !== 'mouse') e.preventDefault()
  },
}
