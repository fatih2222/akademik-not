/**
 * Remembers (per tab session) that a physical keyboard is in use, e.g. a tablet's keyboard cover.
 * On-screen keyboards report letters as "Unidentified" and never send Tab, arrows or Ctrl/Alt
 * combinations, so those keys are taken as proof of real keys.
 */
const KEY = 'akademik-not:hw-keyboard'
const HARDWARE_ONLY = new Set(['Tab', 'Escape', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', 'Home', 'End'])

export function isHardwareKey(e: { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean }): boolean {
  if (!e.key || e.key === 'Unidentified' || e.key === 'Process') return false
  return HARDWARE_ONLY.has(e.key) || ((e.ctrlKey || e.metaKey || e.altKey) && e.key.length === 1)
}

export function hasHardwareKeyboard(): boolean {
  try {
    return sessionStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

/** Starts listening; call once at app start. */
export function watchHardwareKeyboard(): void {
  if (typeof window === 'undefined' || hasHardwareKeyboard()) return
  const onKey = (e: KeyboardEvent) => {
    if (!isHardwareKey(e)) return
    try {
      sessionStorage.setItem(KEY, '1')
    } catch {
      /* storage unavailable */
    }
    window.removeEventListener('keydown', onKey, true)
  }
  window.addEventListener('keydown', onKey, true)
}
