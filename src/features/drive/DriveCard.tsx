import { useEffect, useState } from 'react'
import { Button, Dialog, LinkIcon, ProgressBar, useConfirm, useToast } from '../../components/ui'
import { describeReport } from '../backup/references'
import { mergeBackup, restoreBackupWithReport } from '../backup/backup'
import { disconnect, ensureToken, hasValidToken } from './auth'
import { isDriveConfigured } from './config'
import { describeDriveError, isDriveRunning, runDriveBackup } from './controller'
import { formatAgo } from './helpers'
import { useDriveState, useDriveStatus } from './state'
import { attachMissingBinaries, downloadDriveBackup, listDriveBackups, type DriveBackupEntry } from './sync'
import { formatBytes } from '../backup/storage'
import styles from './DriveCard.module.css'

type Restoring = { text: string } | null

/** "Google Drive" card for Ayarlar → Yedekleme (set up, back up now, restore, disconnect). */
export function DriveCard({ groupClassName, helpClassName, actionsClassName }: { groupClassName: string; helpClassName: string; actionsClassName: string }) {
  const toast = useToast()
  const confirm = useConfirm()
  const state = useDriveState()
  const status = useDriveStatus()
  const [now, setNow] = useState(() => Date.now())
  const [busy, setBusy] = useState(false)
  const [listOpen, setListOpen] = useState(false)
  const [entries, setEntries] = useState<DriveBackupEntry[] | null>(null)
  const [listError, setListError] = useState<string | null>(null)
  const [restoring, setRestoring] = useState<Restoring>(null)
  const [result, setResult] = useState<string | null>(null)

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(t)
  }, [])

  if (!isDriveConfigured()) {
    return (
      <div className={groupClassName} data-testid="drive-card">
        <h3>
        <span className={styles.tile} aria-hidden="true">
          <LinkIcon size={16} />
        </span>
        Google Drive
      </h3>
        <p className={helpClassName}>Drive bağlantısı henüz yapılandırılmadı</p>
      </div>
    )
  }

  const running = busy || status.kind === 'running' || isDriveRunning()

  async function onConnect() {
    setBusy(true)
    try {
      await ensureToken()
      await runDriveBackup(true)
    } catch (e) {
      toast.error(describeDriveError(e))
    } finally {
      setBusy(false)
    }
  }

  async function onBackup() {
    setBusy(true)
    try {
      if (await runDriveBackup(true)) toast.success('Drive’a yedeklendi.')
    } finally {
      setBusy(false)
    }
  }

  async function onDisconnect() {
    const ok = await confirm({
      title: 'Drive bağlantısı kesilsin mi?',
      message: 'Bu cihazın Drive erişimi iptal edilir. Drive’daki yedekler silinmez.',
      confirmLabel: 'Bağlantıyı kes',
      tone: 'danger',
    })
    if (!ok) return
    await disconnect()
    setResult(null)
    toast.info('Drive bağlantısı kesildi.')
  }

  async function onOpenRestore() {
    setBusy(true)
    setListError(null)
    setEntries(null)
    setResult(null)
    let opened = false
    try {
      const token = await ensureToken()
      setListOpen(true)
      opened = true
      setEntries(await listDriveBackups(token))
    } catch (e) {
      if (opened) setListError(describeDriveError(e))
      else toast.error(describeDriveError(e))
    } finally {
      setBusy(false)
    }
  }

  async function onRestore(entry: DriveBackupEntry, kind: 'merge' | 'replace') {
    if (kind === 'replace') {
      const ok = await confirm({
        title: 'Tüm veriler değiştirilsin mi?',
        message: 'Bu cihazdaki tüm veriler seçtiğiniz Drive yedeğindekilerle değiştirilecek. Değiştirmeden önce şu anki veriler Drive’a ayrıca yedeklenir.',
        confirmLabel: 'Verileri değiştir',
        tone: 'danger',
      })
      if (!ok) return
    }
    try {
      const token = await ensureToken()
      setRestoring({ text: 'Yedek indiriliyor…' })
      const data = await downloadDriveBackup(token, entry)
      const att = await attachMissingBinaries(token, data, (text) => setRestoring({ text }))
      setRestoring({ text: 'Kaydediliyor…' })
      let text: string
      if (kind === 'merge') {
        const r = await mergeBackup(data)
        text = `Birleştirildi: ${r.notes.added} not eklendi, ${r.notes.updated} güncellendi; ${r.sources.added} kaynak eklendi.`
      } else {
        // Safety net: the current device data goes to Drive first (the chosen backup is already
        // downloaded, so pruning old backups cannot remove it).
        setRestoring({ text: 'Bu cihazdaki veriler önce Drive’a yedekleniyor…' })
        if (!(await runDriveBackup(false))) throw new Error('Önce bu cihazın verileri yedeklenemedi; hiçbir şey değiştirilmedi.')
        setRestoring({ text: 'Kaydediliyor…' })
        const r = await restoreBackupWithReport(data)
        text = `Geri yüklendi: ${r.counts.notes} not, ${r.counts.sources} kaynak. ${describeReport(r.repairs).join(' ')}`
      }
      if (att.unavailable) text += ` ${att.unavailable} dosya Drive’da bulunamadı.`
      setResult(text)
      setListOpen(false)
      toast.success(kind === 'merge' ? 'Yedek birleştirildi.' : 'Yedek geri yüklendi.')
    } catch (e) {
      setListError(`İşlem başarısız oldu; verileriniz değiştirilmedi. ${describeDriveError(e)}`)
      toast.error('Geri yükleme başarısız oldu.')
    } finally {
      setRestoring(null)
    }
  }

  return (
    <div className={groupClassName} data-testid="drive-card">
      <h3>
        <span className={styles.tile} aria-hidden="true">
          <LinkIcon size={16} />
        </span>
        Google Drive
      </h3>
      {!state.connected ? (
        <>
          <p className={helpClassName}>
            Notlarınızı Google Drive’daki “Akademik Not Yedekleri” klasörüne yedekler. Yalnızca bu uygulamanın oluşturduğu dosyalara erişir.
          </p>
          <div className={actionsClassName}>
            <Button variant="primary" onClick={() => void onConnect()} loading={running}>
              Drive’a bağlan
            </Button>
          </div>
        </>
      ) : (
        <>
          <p className={helpClassName}>Son Drive yedeği: {state.lastBackupAt ? formatAgo(state.lastBackupAt, now) : 'yok'}</p>
          <div className={styles.row} aria-live="polite">
            {status.kind === 'running' && <p className={styles.status}>{status.text}</p>}
            {status.kind === 'ok' && <p className={styles.status}>Yedeklendi</p>}
            {status.kind === 'error' && <p className={`${styles.status} ${styles.statusError}`}>Yedekleme başarısız: {status.text}</p>}
            {status.kind === 'idle' && !hasValidToken() && (
              <p className={styles.status}>Otomatik yedek için oturum kapalı; “Şimdi yedekle”ye dokunun.</p>
            )}
            {result && <p className={styles.status}>{result}</p>}
          </div>
          <div className={actionsClassName}>
            <Button variant="primary" onClick={() => void onBackup()} loading={running} disabled={restoring !== null}>
              Şimdi yedekle
            </Button>
            <Button onClick={() => void onOpenRestore()} disabled={running || restoring !== null}>
              Drive’dan geri yükle
            </Button>
            <Button variant="ghost" onClick={() => void onDisconnect()} disabled={running || restoring !== null}>
              Bağlantıyı kes
            </Button>
          </div>
        </>
      )}

      <Dialog
        open={listOpen}
        onClose={() => restoring === null && setListOpen(false)}
        dismissable={restoring === null}
        title="Drive’dan geri yükle"
        description="Bir yedek seçin. “Birleştir” mevcut verilerinizi korur; “Tümünü değiştir” bu cihazdaki her şeyi yedekle değiştirir."
        footer={
          <Button onClick={() => setListOpen(false)} disabled={restoring !== null}>
            Kapat
          </Button>
        }
      >
        {listError && <p className={styles.statusError} role="alert">{listError}</p>}
        {entries === null && !listError && <p className={styles.status}>Yedekler listeleniyor…</p>}
        {entries?.length === 0 && <p className={styles.status}>Drive’da yedek bulunamadı.</p>}
        {restoring && (
          <div>
            <ProgressBar value={0} max={1} label="Geri yükleme ilerlemesi" />
            <p className={styles.status} aria-live="polite">{restoring.text}</p>
          </div>
        )}
        {entries && entries.length > 0 && (
          <ul className={styles.list}>
            {entries.map((en) => (
              <li key={en.id} className={styles.item}>
                <span className={styles.itemInfo}>
                  <strong>{new Date(en.at).toLocaleString('tr-TR')}</strong>
                  <span className={styles.itemMeta}>{formatBytes(en.size)}</span>
                </span>
                <span className={styles.itemActions}>
                  <Button size="sm" variant="primary" disabled={restoring !== null} onClick={() => void onRestore(en, 'merge')}>
                    Birleştir
                  </Button>
                  <Button size="sm" variant="danger" disabled={restoring !== null} onClick={() => void onRestore(en, 'replace')}>
                    Tümünü değiştir
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Dialog>
    </div>
  )
}
