import { useEffect, useState } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { Button, Icon, InfoIcon, useToast } from '../ui'
import { flushAllAutosaves } from '../notes/useAutosave'
import styles from './shell.module.css'

const UPDATE_CHECK_MS = 60 * 60 * 1000

/**
 * Service-worker update flow. A waiting new version is applied automatically (pending note edits
 * are flushed first), but never while the user is typing: then it waits until the field loses
 * focus or the app goes to the background. The banner stays as a manual fallback.
 *
 * Why automatic: with a manual-only prompt an installed PWA on Android kept running a stale
 * version whose pages hung on "Yükleniyor…".
 */
export function UpdatePrompt() {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [dismissed, setDismissed] = useState(false)
  const {
    needRefresh: [needRefresh],
    offlineReady: [offlineReady, setOfflineReady],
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

  // One-time, quiet confirmation after the first precache.
  useEffect(() => {
    if (!offlineReady) return
    setOfflineReady(false)
    toast.info('Uygulama çevrim dışı kullanıma hazır.')
  }, [offlineReady, setOfflineReady, toast])

  // Apply a waiting update by itself, deferring while the user is typing.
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
      try {
        await flushAllAutosaves()
      } catch {
        /* the banner remains as a manual fallback */
      }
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

  if (!needRefresh || dismissed) return null

  async function update() {
    setBusy(true)
    try {
      await flushAllAutosaves()
      await updateServiceWorker(true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className={styles.update} role="status" aria-live="polite">
      <Icon icon={InfoIcon} size={20} className={styles.updateIcon} />
      <span className={styles.updateText}>Yeni sürüm hazır</span>
      <Button variant="primary" size="sm" loading={busy} onClick={update}>
        Güncelle
      </Button>
      <Button variant="ghost" size="sm" onClick={() => setDismissed(true)}>
        Sonra
      </Button>
    </div>
  )
}
