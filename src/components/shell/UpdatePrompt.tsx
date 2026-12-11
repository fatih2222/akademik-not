import { useEffect } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { flushAllAutosaves } from '../notes/useAutosave'

const UPDATE_CHECK_MS = 60 * 60 * 1000

/**
 * Silent service-worker updates (like the "Dal" app): after a deploy, the next time the app is
 * opened the new version installs and is applied by itself. Pending note edits are flushed first,
 * and it never reloads while the user is typing; then it waits until the field loses focus or the
 * app goes to the background. Renders nothing.
 */
export function UpdatePrompt() {
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, registration) {
      // Look for a new version now and then (installed PWAs can stay open for days).
      if (registration) setInterval(() => void registration.update().catch(() => undefined), UPDATE_CHECK_MS)
    },
    onRegisterError(error) {
      console.warn('Service worker kaydedilemedi:', error)
    },
  })

  useEffect(() => {
    if (!needRefresh) return
    let done = false
    const isTyping = () =>
      !!(document.activeElement as HTMLElement | null)?.closest?.(
        '.ProseMirror, input, textarea, [contenteditable="true"]',
      )
    const apply = async () => {
      if (done || isTyping()) return
      done = true
      await flushAllAutosaves().catch(() => false)
      await updateServiceWorker(true)
    }
    const onFocusOut = () => void apply()
    const onHidden = () => {
      if (document.visibilityState === 'hidden') void apply()
    }
    void apply()
    document.addEventListener('focusout', onFocusOut)
    document.addEventListener('visibilitychange', onHidden)
    return () => {
      document.removeEventListener('focusout', onFocusOut)
      document.removeEventListener('visibilitychange', onHidden)
    }
  }, [needRefresh, updateServiceWorker])

  return null
}
