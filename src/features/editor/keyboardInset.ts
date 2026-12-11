import { useSyncExternalStore } from 'react'

/** Smallest overlay (px) that counts as an on-screen keyboard (ignores browser bars sliding in/out). */
export const KEYBOARD_MIN = 140

/**
 * Height (px) of the area at the bottom of the layout viewport covered by the on-screen keyboard.
 * Android Chrome overlays the keyboard instead of resizing the layout viewport, so the difference
 * between the layout and visual viewport is the keyboard. 0 on desktop.
 */
export function readKeyboardInset(): number {
  const vv = typeof window !== 'undefined' ? window.visualViewport : null
  if (!vv) return 0
  const inset = Math.round(window.innerHeight - vv.height - vv.offsetTop)
  return inset >= KEYBOARD_MIN ? inset : 0
}

let current = 0
let raf = 0
const listeners = new Set<() => void>()
let attached = false

function update() {
  raf = 0
  const next = readKeyboardInset()
  if (next === current) return
  current = next
  listeners.forEach((l) => l())
}

function schedule() {
  if (!raf) raf = requestAnimationFrame(update)
}

function subscribe(l: () => void) {
  listeners.add(l)
  if (!attached && window.visualViewport) {
    attached = true
    window.visualViewport.addEventListener('resize', schedule, { passive: true })
    window.visualViewport.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule, { passive: true })
    current = readKeyboardInset()
  }
  return () => {
    listeners.delete(l)
  }
}

/** Live keyboard inset in px (0 when no on-screen keyboard is open). */
export function useKeyboardInset(): number {
  return useSyncExternalStore(
    subscribe,
    () => current,
    () => 0,
  )
}

/** Bottom edge (layout-viewport px) of the part of the screen that is actually visible. */
export function visibleBottom(): number {
  const vv = typeof window !== 'undefined' ? window.visualViewport : null
  return vv ? vv.offsetTop + vv.height : window.innerHeight
}

export function findScrollParent(el: Element | null): HTMLElement | null {
  let node: Element | null = el
  while (node && node !== document.body) {
    const style = getComputedStyle(node)
    if (/(auto|scroll)/.test(style.overflowY) && node.scrollHeight > node.clientHeight) return node as HTMLElement
    node = node.parentElement
  }
  return (document.scrollingElement as HTMLElement | null) ?? null
}

/** Scroll so that a caret box ending at `caretBottom` stays `reserve` px above the keyboard. */
export function scrollCaretAboveKeyboard(origin: Element | null, caretBottom: number, reserve: number): void {
  const overflow = caretBottom - (visibleBottom() - reserve)
  if (overflow <= 0) return
  const parent = findScrollParent(origin)
  if (parent) parent.scrollTop += overflow
}
