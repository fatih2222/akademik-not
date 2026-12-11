/** Shared IntersectionObservers: one per (scroll root, margin) instead of one per page. */

type Callback = (visible: boolean) => void

interface Entry {
  io: IntersectionObserver
  callbacks: Map<Element, Callback>
}

const NULL_ROOT = {}
const registry = new WeakMap<object, Map<string, Entry>>()

export function observeVisibility(
  el: Element,
  root: Element | null,
  rootMargin: string,
  callback: Callback,
): () => void {
  const key = root ?? NULL_ROOT
  let byMargin = registry.get(key)
  if (!byMargin) {
    byMargin = new Map()
    registry.set(key, byMargin)
  }
  let entry = byMargin.get(rootMargin)
  if (!entry) {
    const callbacks = new Map<Element, Callback>()
    const io = new IntersectionObserver(
      (entries) => {
        // Entries are in chronological order: the last one per element wins.
        const last = new Map<Element, boolean>()
        for (const e of entries) last.set(e.target, e.isIntersecting)
        for (const [target, visible] of last) callbacks.get(target)?.(visible)
      },
      { root, rootMargin },
    )
    entry = { io, callbacks }
    byMargin.set(rootMargin, entry)
  }
  const current = entry
  current.callbacks.set(el, callback)
  current.io.observe(el)
  return () => {
    current.io.unobserve(el)
    current.callbacks.delete(el)
    if (current.callbacks.size === 0) {
      current.io.disconnect()
      byMargin.delete(rootMargin)
    }
  }
}
