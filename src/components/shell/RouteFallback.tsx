import { useEffect, useState } from 'react'
import { Button, Page, Skeleton, Spinner } from '../ui'
import { hardRefreshApp } from './lazyWithRetry'

const SLOW_MS = 10_000

/** Suspense fallback for lazy routes; after 10 s offers recovery instead of spinning forever. */
export function RouteFallback() {
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    const t = window.setTimeout(() => setSlow(true), SLOW_MS)
    return () => window.clearTimeout(t)
  }, [])
  return (
    <Page>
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
