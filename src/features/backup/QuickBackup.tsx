import { useEffect, useState } from 'react'
import { Button, useToast } from '../../components/ui'
import { createBackup } from './backup'
import { backupFileName } from './format'
import { useBackupReminder } from './reminder'
import { setLastExportAt } from './storage'
import { useDriveBackupNudge } from '../drive/useDriveBackupNudge'
import styles from './QuickBackup.module.css'

function download(file: File) {
  const url = URL.createObjectURL(file)
  const a = document.createElement('a')
  a.href = url
  a.download = file.name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 120_000)
}

function describeAge(daysSince: number | null): string {
  if (daysSince === null) return 'Henüz yedek yok'
  if (daysSince === 0) return 'Son yedek: bugün'
  if (daysSince === 1) return 'Son yedek: dün'
  return `Son yedek: ${daysSince} gün önce`
}

/**
 * Home-page backup line: shows how old the last backup is and backs up with one tap.
 * On tablets the share sheet opens (pick Google Drive); otherwise, or if sharing is not allowed
 * after the build, the file is downloaded. When a backup is due the line is highlighted.
 */
/** `onReady` fires once the line knows whether it shows (the home page waits for it to avoid a jump). */
export function QuickBackup({ onReady }: { onReady?: () => void } = {}) {
  const toast = useToast()
  const { due, daysSince, loaded } = useBackupReminder()
  useEffect(() => {
    if (loaded) onReady?.()
  }, [loaded, onReady])
  const [busy, setBusy] = useState(false)
  const [driveBusy, setDriveBusy] = useState(false)
  const nudge = useDriveBackupNudge()
  // Empty library and never backed up: nothing to protect yet.
  const hidden = !due && daysSince === null

  async function run() {
    setBusy(true)
    try {
      const res = await createBackup({ includePdfs: true, format: 'zip' })
      const file = new File([res.blob], backupFileName(new Date(res.exportedAt), 'zip'), { type: 'application/zip' })
      if (navigator.share && navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: file.name })
          setLastExportAt(Date.now())
          toast.success('Yedek paylaşıldı.')
          return
        } catch (e) {
          if (e instanceof DOMException && e.name === 'AbortError') {
            toast.info('Yedekleme iptal edildi.')
            return
          }
          // NotAllowedError (gesture expired during a long build) and others: fall back to download.
        }
      }
      download(file)
      setLastExportAt(Date.now())
      toast.success('Yedek indirildi. İndirilenler klasörünü Drive’a yüklemeyi unutmayın.')
    } catch (e) {
      const full = e instanceof DOMException && e.name === 'QuotaExceededError'
      toast.error(full ? 'Cihazda yer kalmadı; yedek oluşturulamadı.' : 'Yedek oluşturulamadı.')
    } finally {
      setBusy(false)
    }
  }

  if (hidden && !nudge.offer) return null
  return (
    <div className={`${styles.line} ${due ? styles.due : ''}`} role={due ? 'status' : undefined}>
      <span className={styles.text}>
        {describeAge(daysSince)}
        {due && <span className={styles.hint}> · Notlarınız yalnızca bu cihazda; bir yedek alın.</span>}
      </span>
      <span className={styles.actions}>
        {nudge.offer && (
          <Button
            size="sm"
            variant="primary"
            loading={driveBusy}
            onClick={() => {
              setDriveBusy(true)
              void nudge.run().finally(() => setDriveBusy(false))
            }}
          >
            Drive’a yedekle
          </Button>
        )}
        <Button size="sm" variant={due && !nudge.offer ? 'primary' : 'secondary'} loading={busy} onClick={() => void run()}>
          Şimdi yedekle
        </Button>
      </span>
    </div>
  )
}
