import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react'
import { createBackup, mergeBackup, restoreBackup } from './backup'
import {
  BackupValidationError,
  backupFileName,
  decodeBackup,
  parseBackupText,
  type BackupCounts,
  type DecodedBackup,
} from './format'
import type { MergeResult, MergeStat } from './mergePlan'
import {
  formatBytes,
  getLastExportAt,
  readStorageStatus,
  requestPersistentStorage,
  setLastExportAt,
  type StorageStatus,
} from './storage'
import styles from './SettingsPage.module.css'

const APP_NAME = 'Akademik Not'
const APP_VERSION = '1.0.0'
const REMINDER_DAYS = 7
const DAY_MS = 24 * 60 * 60 * 1000

const LABELS: Record<keyof BackupCounts, string> = {
  sources: 'Kaynak',
  notes: 'Not',
  collections: 'Koleksiyon',
  pdfFiles: 'PDF dosyası',
  pdfPageTexts: 'PDF sayfa metni',
  covers: 'Kapak görseli',
  deletions: 'Silinme kaydı',
}
const KEYS = Object.keys(LABELS) as (keyof BackupCounts)[]

const fmtDate = (ts: number) => new Date(ts).toLocaleString('tr-TR')

type Pending = { kind: 'restore' | 'merge'; fileName: string; data: DecodedBackup }
type Notice = { type: 'ok' | 'error'; text: string } | null

function triggerDownload(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

function describeError(e: unknown): string {
  if (e instanceof BackupValidationError) return e.message
  if (e instanceof Error) return `Beklenmeyen hata: ${e.message}`
  return 'Beklenmeyen bir hata oluştu.'
}

function statLine(label: string, s: MergeStat) {
  return `${label}: ${s.added} eklendi, ${s.updated} güncellendi, ${s.kept} aynı kaldı`
}

function mergeSummary(r: MergeResult): string {
  const lines = [
    statLine('Kaynak', r.sources),
    statLine('Not', r.notes),
    statLine('Koleksiyon', r.collections),
    statLine('PDF dosyası', r.pdfFiles),
    statLine('PDF sayfa metni', r.pdfPageTexts),
    statLine('Kapak görseli', r.covers),
  ]
  const removed = r.removedLocally.sources + r.removedLocally.notes + r.removedLocally.collections
  if (removed) lines.push(`Diğer cihazda kalıcı olarak silinmiş ${removed} kayıt bu cihazdan da silindi.`)
  if (r.skippedDeleted) lines.push(`Bu cihazda silinmiş olan ${r.skippedDeleted} kayıt geri eklenmedi.`)
  if (r.danglingFixed) lines.push(`${r.danglingFixed} notun kaynağı bulunamadığı için kaynaksız bırakıldı.`)
  if (r.pdfSkippedNoBlob)
    lines.push(`${r.pdfSkippedNoBlob} PDF dosyası yedekte yoktu (PDF'siz yedek); bu cihazda da olmadığı için içe aktarılamadı.`)
  return lines.join('\n')
}

export function SettingsPage() {
  const [includePdfs, setIncludePdfs] = useState(true)
  const [busy, setBusy] = useState<string | null>(null)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [notice, setNotice] = useState<Notice>(null)
  const [pending, setPending] = useState<Pending | null>(null)
  const [lastExport, setLastExport] = useState<number | null>(() => getLastExportAt())
  const [storage, setStorage] = useState<StorageStatus | null>(null)
  const restoreInput = useRef<HTMLInputElement>(null)
  const mergeInput = useRef<HTMLInputElement>(null)
  const cache = useRef<{ file: File; includePdfs: boolean; at: number } | null>(null)

  const refreshStorage = useCallback(async () => setStorage(await readStorageStatus()), [])
  useEffect(() => {
    let cancelled = false
    void readStorageStatus().then((st) => {
      if (!cancelled) setStorage(st)
    })
    return () => {
      cancelled = true
    }
  }, [])

  const [nowTs] = useState(() => Date.now())
  const stale = lastExport === null || nowTs - lastExport > REMINDER_DAYS * DAY_MS

  async function build(): Promise<File> {
    const c = cache.current
    if (c && c.includePdfs === includePdfs && Date.now() - c.at < 2 * 60_000) return c.file
    setProgress({ done: 0, total: 1 })
    const res = await createBackup({
      includePdfs,
      onProgress: (done, total) => setProgress({ done, total }),
    })
    const file = new File([res.blob], backupFileName(new Date(res.exportedAt)), { type: 'application/json' })
    cache.current = { file, includePdfs, at: Date.now() }
    return file
  }

  function markExported() {
    const now = Date.now()
    setLastExportAt(now)
    setLastExport(now)
  }

  async function onExport() {
    setBusy('export')
    setNotice(null)
    try {
      const file = await build()
      triggerDownload(file, file.name)
      markExported()
      setNotice({ type: 'ok', text: `Yedek hazır: ${file.name} (${formatBytes(file.size)}). İndirilenler klasörünüzü kontrol edin.` })
    } catch (e) {
      setNotice({ type: 'error', text: describeError(e) })
    } finally {
      setBusy(null)
      setProgress(null)
    }
  }

  async function onShare() {
    setBusy('share')
    setNotice(null)
    try {
      const file = await build()
      if (!navigator.canShare?.({ files: [file] }) || !navigator.share) {
        setNotice({ type: 'error', text: 'Bu cihaz/tarayıcı dosya paylaşımını desteklemiyor. "Yedekle" ile indirin.' })
        return
      }
      await navigator.share({ files: [file], title: file.name })
      markExported()
      setNotice({ type: 'ok', text: `Paylaşıldı: ${file.name} (${formatBytes(file.size)}).` })
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') {
        setNotice({ type: 'ok', text: 'Paylaşım iptal edildi.' })
      } else if (e instanceof DOMException && e.name === 'NotAllowedError') {
        setNotice({ type: 'error', text: 'Paylaşım izni alınamadı. Dosya hazır, "Paylaş" düğmesine tekrar basın.' })
      } else setNotice({ type: 'error', text: describeError(e) })
    } finally {
      setBusy(null)
      setProgress(null)
    }
  }

  async function onPick(e: ChangeEvent<HTMLInputElement>, kind: 'restore' | 'merge') {
    const input = e.target
    const file = input.files?.[0]
    input.value = ''
    if (!file) return
    setBusy('read')
    setNotice(null)
    try {
      const data = decodeBackup(parseBackupText(await file.text()))
      setPending({ kind, fileName: file.name, data })
    } catch (err) {
      setNotice({ type: 'error', text: describeError(err) })
    } finally {
      setBusy(null)
    }
  }

  async function onConfirm() {
    if (!pending) return
    const p = pending
    setPending(null)
    setBusy(p.kind)
    try {
      if (p.kind === 'restore') {
        const c = await restoreBackup(p.data)
        setNotice({
          type: 'ok',
          text: `Geri yüklendi: ${KEYS.map((k) => `${c[k]} ${LABELS[k].toLowerCase()}`).join(', ')}.`,
        })
      } else {
        const r = await mergeBackup(p.data)
        setNotice({ type: 'ok', text: `Birleştirildi.\n${mergeSummary(r)}` })
      }
      cache.current = null
      void refreshStorage()
    } catch (err) {
      setNotice({
        type: 'error',
        text: `İşlem başarısız oldu; mevcut verileriniz değiştirilmedi.\n${describeError(err)}`,
      })
    } finally {
      setBusy(null)
    }
  }

  async function onPersist() {
    await requestPersistentStorage()
    await refreshStorage()
  }

  const disabled = busy !== null
  const noBlobs = pending ? pending.data.pdfFiles.some((f) => !f.blob) : false

  return (
    <div className="page">
      <div className="page-header">
        <h1>Ayarlar</h1>
      </div>

      <section className={`card ${styles.section}`}>
        <h2>Yedekleme</h2>
        {stale && (
          <div className={styles.reminder} role="status">
            {lastExport === null
              ? 'Henüz hiç yedek almadınız. Verileriniz yalnızca bu cihazdaki tarayıcıda duruyor; düzenli yedek almanız önerilir.'
              : `Son yedeğinizin üzerinden ${Math.floor((nowTs - lastExport) / DAY_MS)} gün geçti. Yeni bir yedek almak ister misiniz?`}
          </div>
        )}
        <p className="muted" style={{ marginTop: 0 }}>
          Son yedek: {lastExport ? fmtDate(lastExport) : 'yok'}
        </p>

        <div className={styles.group}>
          <h3 style={{ margin: '0 0 var(--space-2)' }}>Yedekle</h3>
          <label className={styles.check}>
            <input type="checkbox" checked={includePdfs} onChange={(e) => setIncludePdfs(e.target.checked)} disabled={disabled} />
            PDF ve kapak dosyalarını dahil et
          </label>
          <p className={styles.help}>
            "PDF'ler hariç" yedek çok daha küçüktür; notlar, kaynaklar ve PDF sayfa metinleri yine dahildir ancak PDF dosyalarının kendisi
            yoktur. Böyle bir yedeği başka cihaza yüklerseniz, o cihazda PDF zaten yoksa ilgili kaynaklar görünür ama PDF açılırken
            "PDF bulunamadı" hatası alırsınız.
          </p>
          <div className={styles.actions}>
            <button type="button" className="btn btn-primary" onClick={onExport} disabled={disabled}>
              {busy === 'export' ? 'Hazırlanıyor…' : 'Yedekle'}
            </button>
            <button type="button" className="btn" onClick={onShare} disabled={disabled}>
              {busy === 'share' ? 'Hazırlanıyor…' : 'Paylaş'}
            </button>
          </div>
          {progress && (
            <progress className={styles.progress} value={progress.done} max={progress.total} aria-label="Yedekleme ilerlemesi" />
          )}
        </div>

        <div className={styles.group}>
          <h3 style={{ margin: '0 0 var(--space-2)' }}>Geri yükle</h3>
          <p className={styles.help}>
            Bir yedek dosyasını seçin. Bu cihazdaki <strong>tüm veriler yedekteki verilerle değiştirilir</strong>. Hata olursa hiçbir şey
            değişmez.
          </p>
          <div className={styles.actions}>
            <button type="button" className="btn btn-danger" onClick={() => restoreInput.current?.click()} disabled={disabled}>
              Geri yükle…
            </button>
          </div>
          <input
            ref={restoreInput}
            className={styles.hidden}
            type="file"
            accept=".json,application/json"
            aria-label="Geri yüklenecek yedek dosyası"
            onChange={(e) => void onPick(e, 'restore')}
          />
        </div>

        <div className={styles.group}>
          <h3 style={{ margin: '0 0 var(--space-2)' }}>Başka cihazdan birleştir</h3>
          <p className={styles.help}>
            Diğer cihazdan aldığınız yedeği bu cihazdakilerle birleştirir. Her iki tarafta da olan kayıtlarda en son düzenlenen sürüm
            korunur. Çöp kutusundan kalıcı olarak silinen kayıtlar diğer cihazdan da silinir.
          </p>
          <div className={styles.actions}>
            <button type="button" className="btn" onClick={() => mergeInput.current?.click()} disabled={disabled}>
              Birleştir…
            </button>
          </div>
          <input
            ref={mergeInput}
            className={styles.hidden}
            type="file"
            accept=".json,application/json"
            aria-label="Birleştirilecek yedek dosyası"
            onChange={(e) => void onPick(e, 'merge')}
          />
        </div>

        {busy && busy !== 'export' && busy !== 'share' && <p className="muted">İşleniyor…</p>}
        {notice && (
          <div className={notice.type === 'error' ? styles.error : styles.ok} role={notice.type === 'error' ? 'alert' : 'status'}>
            {notice.text}
          </div>
        )}

        <div className={styles.help}>
          <strong>Tablet ile bilgisayar arasında not taşıma</strong>
          <ul>
            <li>Kaynak cihazda "Yedekle" (tablette "Paylaş" ile doğrudan Drive'a da gönderebilirsiniz) ve dosyayı Google Drive'a koyun.</li>
            <li>Diğer cihazda dosyayı Drive'dan indirin ve "Başka cihazdan birleştir" ile seçin.</li>
            <li>Bir cihazı tamamen diğerinin kopyası yapmak istiyorsanız "Geri yükle" kullanın.</li>
          </ul>
          <strong>Silinen kayıtlar:</strong> Kalıcı olarak silinen not/kaynak/koleksiyonların izi tutulur; birleştirirken geri gelmez,
          diğer cihazda da silinir. Not: Bu sürümden önce sildiğiniz kayıtların izi yoktur; bunlar eski bir yedekte varsa birleştirmede
          geri gelebilir. Çöp kutusundaki kayıtlar silinmiş sayılmaz, çöp durumu da cihazlar arasında taşınır.
        </div>
      </section>

      <section className={`card ${styles.section}`}>
        <h2>Depolama</h2>
        {storage === null ? (
          <p className="muted">Yükleniyor…</p>
        ) : !storage.supported ? (
          <p className="muted">Bu tarayıcı depolama durumunu bildirmiyor.</p>
        ) : (
          <>
            <p style={{ marginTop: 0 }}>
              Kalıcı depolama:{' '}
              <strong>{storage.persisted === null ? 'bilinmiyor' : storage.persisted ? 'Evet' : 'Hayır'}</strong>
            </p>
            <p>
              Kullanım:{' '}
              {storage.usage !== null && storage.quota !== null
                ? `${(storage.usage / (1024 * 1024)).toFixed(1)} MB / ${(storage.quota / (1024 * 1024)).toFixed(0)} MB`
                : 'bilinmiyor'}
            </p>
            <p className={styles.help}>
              Kalıcı depolama verilirse tarayıcı, yer azaldığında verilerinizi kendiliğinden silmez. Yine de düzenli yedek alın.
            </p>
            <button type="button" className="btn" onClick={() => void onPersist()} disabled={storage.persisted === true}>
              Kalıcı depolama iste
            </button>
          </>
        )}
      </section>

      <section className={`card ${styles.section}`}>
        <h2>Hakkında</h2>
        <p style={{ margin: 0 }}>
          {APP_NAME} · sürüm {APP_VERSION}
        </p>
        <p className={styles.help}>Notlarınız yalnızca bu cihazın tarayıcı deposunda tutulur; hesap veya sunucu yoktur.</p>
      </section>

      {pending && (
        <div className={styles.overlay} role="presentation">
          <div className={styles.dialog} role="alertdialog" aria-modal="true" aria-labelledby="backup-dialog-title">
            <h3 id="backup-dialog-title">{pending.kind === 'restore' ? 'Geri yüklensin mi?' : 'Birleştirilsin mi?'}</h3>
            <p style={{ margin: 0 }}>
              <strong>{pending.fileName}</strong>
              <br />
              <span className="muted">Yedek tarihi: {fmtDate(pending.data.exportedAt)}</span>
            </p>
            <table className={styles.table}>
              <tbody>
                {KEYS.map((k) => (
                  <tr key={k}>
                    <th>{LABELS[k]}</th>
                    <td>{pending.data.counts[k]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {noBlobs && (
              <p className={styles.help}>
                Bu yedek PDF dosyalarının bir kısmını içermiyor. Bu cihazda olmayan PDF'ler açılamaz ("PDF bulunamadı").
              </p>
            )}
            {pending.kind === 'restore' ? (
              <p className={styles.warn}>
                Dikkat: Bu cihazdaki mevcut TÜM veriler (notlar, kaynaklar, koleksiyonlar, PDF'ler) silinip yedektekilerle DEĞİŞTİRİLECEK.
                Bu işlem geri alınamaz.
              </p>
            ) : (
              <p className={styles.help}>Mevcut verileriniz silinmez; yalnızca eksik olanlar eklenir, daha yeni sürümler güncellenir.</p>
            )}
            <div className={styles.dialogActions}>
              <button type="button" className="btn" onClick={() => setPending(null)} autoFocus>
                Vazgeç
              </button>
              <button type="button" className={pending.kind === 'restore' ? 'btn btn-danger' : 'btn btn-primary'} onClick={() => void onConfirm()}>
                {pending.kind === 'restore' ? 'Verileri değiştir' : 'Birleştir'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
