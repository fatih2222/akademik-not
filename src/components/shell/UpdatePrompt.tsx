import { useEffect, useState } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { Button, Icon, InfoIcon, useToast } from '../ui'
import { flushAllAutosaves } from '../notes/useAutosave'
import styles from './shell.module.css'

const UPDATE_CHECK_MS = 60 * 60 * 1000

/**
 * Service-worker update flow (registerType: 'prompt'). The new version is only activated when the
 * user taps "Güncelle"; pending note edits are flushed first. Nothing ever reloads by itself.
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
