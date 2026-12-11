import { useEffect } from 'react'

interface WakeLockSentinelLike {
  release: () => Promise<void>
}

/**
 * Keeps the screen awake while `active` and the page is visible (Screen Wake Lock API).
 * Silently does nothing where unsupported or refused.
 */
export function useWakeLock(active: boolean) {
  useEffect(() => {
    const api = (navigator as unknown as { wakeLock?: { request: (t: 'screen') => Promise<WakeLockSentinelLike> } }).wakeLock
    if (!active || !api) return
    let sentinel: WakeLockSentinelLike | null = null
    let disposed = false
    const acquire = async () => {
      if (disposed || sentinel || document.visibilityState !== 'visible') return
      try {
        const s = await api.request('screen')
        if (disposed) {
          void s.release().catch(() => undefined)
          return
        }
        sentinel = s
        ;(s as unknown as EventTarget).addEventListener?.('release', () => {
          if (sentinel === s) sentinel = null
        })
      } catch {
        /* refused (battery saver, permissions policy): ignore */
      }
    }
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void acquire()
      else if (sentinel) {
        const s = sentinel
        sentinel = null
        void s.release().catch(() => undefined)
      }
    }
    void acquire()
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      disposed = true
      document.removeEventListener('visibilitychange', onVisibility)
      if (sentinel) void sentinel.release().catch(() => undefined)
      sentinel = null
    }
  }, [active])
}
