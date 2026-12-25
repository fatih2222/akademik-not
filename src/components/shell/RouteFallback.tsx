import { useEffect, useState } from 'react'
import { Button, Page, Skeleton, Spinner } from '../ui'
import { hardRefreshApp } from './lazyWithRetry'
import styles from './RouteFallback.module.css'

const SHOW_DELAY_MS = 150
const SLOW_MS = 10_000

/**
 * Suspense fallback for lazy routes; waits 150 ms to avoid flash, after 10 s offers recovery.
 * `quiet`: a plain surface until then, for a page that shows its own loading state (the PDF reader).
 */
export function RouteFallback({ quiet = false }: { quiet?: boolean }) {
  const [visible, setVisible] = useState(false)
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    const showTimer = window.setTimeout(() => setVisible(true), SHOW_DELAY_MS)
    const slowTimer = window.setTimeout(() => setSlow(true), SLOW_MS)
    return () => {
      window.clearTimeout(showTimer)
      window.clearTimeout(slowTimer)
    }
  }, [])
  if (quiet && !slow) return <div aria-busy="true" style={{ minHeight: '100%' }} />
  if (!visible) return null
  return (
    <Page className={styles.root}>
      <Skeleton height={32} width="45%" />
      <div style={{ height: 'var(--space-4)' }} />
      <Spinner label="Yükleniyor" />
      {slow && (
        <div role="alert" style={{ marginTop: 'var(--space-5)', display: 'grid', gap: 'var(--space-3)', maxWidth: 520 }}>
          <p>
            Sayfa beklenenden uzun sürdü. Uygulamanın eski bir sürümü önbellekte kalmış olabilir.
            Notlarınız bu işlemden etkilenmez.
          </p>
          <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
            <Button onClick={() => window.location.reload()}>Yeniden yükle</Button>
            <Button variant="secondary" onClick={() => void hardRefreshApp()}>
              Uygulamayı yenile (önbelleği temizle)
            </Button>
          </div>
        </div>
      )}
    </Page>
  )
}
