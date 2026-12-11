import { useState } from 'react'
import { Button, useToast } from '../ui'
import { hardRefreshApp } from '../shell/lazyWithRetry'
import { collectDiagnostics } from './collect'
import { clearErrorLog } from './errorLog'

/** Ayarlar → Tanılama: a copyable report and recovery actions for stuck installs. */
export function DiagnosticsCard() {
  const toast = useToast()
  const [report, setReport] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function run() {
    setBusy(true)
    try {
      setReport(await collectDiagnostics())
    } finally {
      setBusy(false)
    }
  }

  async function copy() {
    if (!report) return
    try {
      await navigator.clipboard.writeText(report)
      toast.success('Rapor kopyalandı.')
    } catch {
      toast.error('Kopyalanamadı; metni elle seçip kopyalayın.')
    }
  }

  return (
    <section className="card" style={{ display: 'grid', gap: 'var(--space-3)' }}>
      <h2 style={{ margin: 0 }}>Tanılama</h2>
      <p className="muted" style={{ margin: 0 }}>
        Uygulama düzgün çalışmıyorsa raporu oluşturup kopyalayın ve geliştiriciye gönderin. Rapor not içeriği
        içermez.
      </p>
      <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
        <Button onClick={() => void run()} loading={busy}>
          Rapor oluştur
        </Button>
        <Button variant="secondary" onClick={() => void copy()} disabled={!report}>
          Kopyala
        </Button>
        <Button variant="secondary" onClick={() => void hardRefreshApp()}>
          Uygulamayı yenile (önbelleği temizle)
        </Button>
        <Button
          variant="ghost"
          onClick={() => {
            clearErrorLog()
            toast.info('Hata kaydı temizlendi.')
          }}
        >
          Hata kaydını temizle
        </Button>
      </div>
      {report && (
        <pre
          style={{
            margin: 0,
            padding: 'var(--space-3)',
            background: 'var(--color-surface-sunken)',
            borderRadius: 'var(--radius-md)',
            fontSize: 'var(--font-size-xs)',
            whiteSpace: 'pre-wrap',
            wordBreak: 'break-word',
            maxHeight: 360,
            overflow: 'auto',
          }}
        >
          {report}
        </pre>
      )}
    </section>
  )
}
