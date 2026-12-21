import { useCallback, useEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react'
import { DiagnosticsCard } from '../../components/diagnostics/DiagnosticsCard'
import { logError } from '../../components/diagnostics/errorLog'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  Button,
  Checkbox,
  ChevronRightIcon,
  ClockIcon,
  Dialog,
  DownloadIcon,
  Field,
  FileTextIcon,
  Input,
  LibraryIcon,
  MonitorIcon,
  Page,
  PageHeader,
  ProgressBar,
  Select,
  Switch,
  UploadIcon,
  useToast,
} from '../../components/ui'
import { useYearlyGoal } from '../../components/reading/goal'
import { useMarkdownImport } from '../../components/compose'
import { ScaleSwitcher, THEME_LABELS, THEME_OPTIONS, usePreferences, type ThemePreference } from '../../components/preferences'
import { createSnapshot, createBackup, mergeBackup, readBackupFile, restoreBackupWithReport } from './backup'
import { BackupValidationError, backupFileName, type BackupCounts, type DecodedBackup } from './format'
import type { MergeResult, MergeStat } from './mergePlan'
import { describeReport, type ReferenceReport } from './references'
import {
  DEFAULT_REMINDER_DAYS,
  REMINDER_OPTIONS,
  getReminderDays,
  setReminderDays,
  useBackupReminder,
  type ReminderDays,
} from './reminder'
import { DriveCard, useDriveState } from '../drive'
import { dbFingerprint, readDataStats, type DataStats } from './stats'
import {
  formatBytes,
  getLastExportAt,
  readStorageStatus,
  requestPersistentStorage,
  setLastExportAt,
  type StorageStatus,
} from './storage'
import type { BackupPhase } from './zipBackup'
import styles from './SettingsPage.module.css'

const APP_NAME = 'Akademik Not'
const APP_VERSION = '1.0.0'

const LABELS: Record<keyof BackupCounts, string> = {
  sources: 'Kaynak',
  notes: 'Not',
  collections: 'Raf',
  pdfFiles: 'PDF dosyası',
  pdfPageTexts: 'PDF sayfa metni',
  covers: 'Kapak görseli',
  deletions: 'Silinme kaydı',
  concepts: 'Kavram tanımı',
  readingSessions: 'Okuma oturumu',
  pdfInk: 'PDF kalem çizimi',
}
const KEYS = Object.keys(LABELS) as (keyof BackupCounts)[]

const REMINDER_LABELS: Record<ReminderDays, string> = {
  0: 'Kapalı',
  3: '3 günde bir',
  7: '7 günde bir',
  14: '14 günde bir',
}

const SECTIONS = [
  { id: 'yedek', label: 'Yedekleme' },
  { id: 'gorunum', label: 'Görünüm' },
  { id: 'okuma', label: 'Okuma' },
  { id: 'depolama', label: 'Depolama' },
  { id: 'hakkinda', label: 'Hakkında' },
  { id: 'tanilama', label: 'Tanılama' },
] as const
type SectionId = (typeof SECTIONS)[number]['id']

/** iPadOS-style tinted icon tile used as the leading glyph of a settings group. */
function Tile({ tone, children }: { tone: 'primary' | 'success' | 'info' | 'danger' | 'accent'; children: ReactNode }) {
  return (
    <span className={styles.tile} data-tone={tone} aria-hidden="true">
      {children}
    </span>
  )
}

/** A tiny sketch of the app (sidebar, title, a note card) drawn in the surrounding data-theme palette. */
function MiniUi() {
  return (
    <>
      <span className={styles.miniSide}>
        <i className={styles.miniPill} />
        <i className={styles.miniNav} />
        <i className={styles.miniNav} />
      </span>
      <span className={styles.miniMain}>
        <i className={styles.miniTitle} />
        <span className={styles.miniCard}>
          <i className={styles.miniLine} />
          <i className={styles.miniLineShort} />
        </span>
      </span>
    </>
  )
}

/** Theme picker as visual swatches; each preview resolves its own palette through data-theme. */
function ThemeSwatches() {
  const { theme, setTheme } = usePreferences()
  return (
    <div className={styles.swatches} role="radiogroup" aria-label="Tema">
      {THEME_OPTIONS.map((t: ThemePreference) => (
        <button
          key={t}
          type="button"
          role="radio"
          aria-checked={theme === t}
          className={styles.swatch}
          onClick={() => setTheme(t)}
        >
          <span className={styles.preview}>
            {t === 'system' ? (
              <>
                <span className={styles.half} data-theme="light"><MiniUi /></span>
                <span className={styles.half} data-theme="dark"><MiniUi /></span>
              </>
            ) : (
              <span className={styles.full} data-theme={t}><MiniUi /></span>
            )}
          </span>
          <span className={styles.swatchLabel}>{THEME_LABELS[t]}</span>
        </button>
      ))}
    </div>
  )
}

const fmtDate = (ts: number) => new Date(ts).toLocaleString('tr-TR')
const fmtTime = (ts: number) => new Date(ts).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })

type Mode = 'export' | 'share' | 'read' | 'restore' | 'merge'
type Pending = { kind: 'restore' | 'merge'; fileName: string; data: DecodedBackup }
type Notice = { type: 'ok' | 'error'; text: string } | null
type Progress = { done: number; total: number; phase: BackupPhase | undefined }
type Ready = { file: File; builtAt: number; token: string }

function triggerDownload(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 120_000)
}

function describeError(e: unknown): string {
  if (e instanceof BackupValidationError) return e.message
  if (e instanceof DOMException && e.name === 'QuotaExceededError') return 'Depolama alanı yetersiz.'
  logError(e instanceof Error ? `${e.name}: ${e.message}` : String(e))
  return 'Beklenmeyen bir sorun oldu. Ayarlar → Tanılama raporunda ayrıntısı var.'
}

function phaseText(p: Progress, mode: Mode | null): string {
  const writing = mode === 'restore' || mode === 'merge' ? 'kaydediliyor' : 'yazılıyor'
  const n = p.total > 0 ? ` ${p.done}/${p.total}` : ''
  switch (p.phase) {
    case 'prepare':
      return 'Veriler okunuyor…'
    case 'pdf':
      return `PDF'ler ${writing}${n}`
    case 'cover':
      return `Kapaklar ${writing}${n}`
    case 'verify':
      return `Dosyalar doğrulanıyor${n}`
    case 'finish':
      return 'Tamamlanıyor…'
    default:
      return mode === 'read' ? 'Yedek okunuyor…' : `Veriler hazırlanıyor${n}`
  }
}

function statLine(label: string, s: MergeStat) {
  return `${label}: ${s.added} eklendi, ${s.updated} güncellendi, ${s.kept} aynı kaldı`
}

function mergeSummary(r: MergeResult): string {
  const lines = [
    statLine('Kaynak', r.sources),
    statLine('Not', r.notes),
    statLine('Raf', r.collections),
    statLine('PDF dosyası', r.pdfFiles),
    statLine('PDF sayfa metni', r.pdfPageTexts),
    statLine('Kapak görseli', r.covers),
    ...(r.readingSessions ? [statLine('Okuma oturumu', r.readingSessions)] : []),
    ...(r.pdfInk && (r.pdfInk.added || r.pdfInk.updated) ? [statLine('PDF kalem çizimi', r.pdfInk)] : []),
  ]
  const removed = r.removedLocally.sources + r.removedLocally.notes + r.removedLocally.collections
  if (removed) lines.push(`Diğer cihazda kalıcı olarak silinmiş ${removed} kayıt bu cihazdan da silindi.`)
  if (r.skippedDeleted) lines.push(`Bu cihazda silinmiş olan ${r.skippedDeleted} kayıt geri eklenmedi.`)
  if (r.danglingFixed) lines.push(`${r.danglingFixed} notun kaynağı bulunamadığı için kaynaksız bırakıldı.`)
  if (r.pdfSkippedNoBlob)
    lines.push(`${r.pdfSkippedNoBlob} PDF dosyası yedekte yoktu (PDF'siz yedek); bu cihazda da olmadığı için içe aktarılamadı.`)
  if (r.repairs) lines.push(...describeReport(r.repairs))
  return lines.join('\n')
}

function repairText(r: ReferenceReport): string {
  const lines = describeReport(r)
  return lines.length ? `\nOnarılan bağlantılar:\n${lines.join('\n')}` : ''
}

export function SettingsPage() {
  const [active, setActive] = useState<SectionId>('yedek')
  const [yearlyGoal, setYearlyGoal] = useYearlyGoal()
  const toast = useToast()
  const [includeFiles, setIncludeFiles] = useState(true)
  const [mode, setMode] = useState<Mode | null>(null)
  const [progress, setProgress] = useState<Progress | null>(null)
  const [notice, setNotice] = useState<Notice>(null)
  const [pending, setPending] = useState<Pending | null>(null)
  const [snapshotFirst, setSnapshotFirst] = useState(true)
  const [ready, setReady] = useState<Ready | null>(null)
  const [lastExport, setLastExport] = useState<number | null>(() => getLastExportAt())
  const [reminderDays, setReminderDaysState] = useState<ReminderDays>(() => getReminderDays())
  const [storage, setStorage] = useState<StorageStatus | null>(null)
  const [stats, setStats] = useState<DataStats | null>(null)
  const mdImport = useMarkdownImport()
  const restoreInput = useRef<HTMLInputElement>(null)
  const mergeInput = useRef<HTMLInputElement>(null)
  const reminder = useBackupReminder()
  const driveLast = useDriveState().lastBackupAt
  const lastAny = Math.max(lastExport ?? 0, driveLast ?? 0) || null
  const fingerprint = useLiveQuery(() => dbFingerprint(), [])

  const refreshInfo = useCallback(async () => {
    setStorage(await readStorageStatus())
    setStats(await readDataStats())
  }, [])
  useEffect(() => {
    let cancelled = false
    void Promise.all([readStorageStatus(), readDataStats()]).then(([st, ds]) => {
      if (cancelled) return
      setStorage(st)
      setStats(ds)
    })
    return () => {
      cancelled = true
    }
  }, [])

  const onProgress = useCallback((done: number, total: number, phase?: BackupPhase) => setProgress({ done, total, phase }), [])

  /** Always builds a fresh file from the current data (no cache). */
  async function build(): Promise<Ready> {
    const token = await dbFingerprint()
    setProgress({ done: 0, total: 1, phase: 'prepare' })
    const res = await createBackup({ includePdfs: includeFiles, format: 'zip', onProgress })
    const file = new File([res.blob], backupFileName(new Date(res.exportedAt), 'zip'), { type: 'application/zip' })
    return { file, builtAt: Date.now(), token }
  }

  /** The "last backup" time is recorded only once the download/share has actually started. */
  function markExported() {
    const now = Date.now()
    setLastExportAt(now)
    setLastExport(now)
  }

  function startDownload(file: File) {
    triggerDownload(file, file.name)
    markExported()
    toast.success(`Yedek indirildi: ${file.name} (${formatBytes(file.size)})`)
  }

  async function onExport() {
    setMode('export')
    setNotice(null)
    setReady(null)
    try {
      const r = await build()
      startDownload(r.file)
      setNotice({ type: 'ok', text: `Yedek hazır: ${r.file.name} (${formatBytes(r.file.size)}). İndirilenler klasörünüzü kontrol edin.` })
    } catch (e) {
      setNotice({ type: 'error', text: describeError(e) })
      toast.error('Yedek oluşturulamadı.')
    } finally {
      setMode(null)
      setProgress(null)
    }
  }

  async function shareFile(file: File): Promise<'shared' | 'cancelled' | 'blocked' | 'unsupported'> {
    if (!navigator.share || !navigator.canShare?.({ files: [file] })) return 'unsupported'
    try {
      await navigator.share({ files: [file], title: file.name })
      markExported()
      return 'shared'
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled'
      if (e instanceof DOMException && e.name === 'NotAllowedError') return 'blocked'
      throw e
    }
  }

  async function onShare() {
    setMode('share')
    setNotice(null)
    setReady(null)
    let built: Ready | null = null
    try {
      built = await build()
      const res = await shareFile(built.file)
      if (res === 'shared') toast.success(`Paylaşıldı: ${built.file.name} (${formatBytes(built.file.size)})`)
      else if (res === 'cancelled') toast.info('Paylaşım iptal edildi.')
      else {
        // Safari drops the user gesture after a long build; keep the file and let the user tap again.
        setReady(built)
        toast.info(
          res === 'blocked'
            ? 'Dosya hazır. Paylaşmak için "Paylaş" düğmesine yeniden dokunun.'
            : 'Bu cihaz dosya paylaşımını desteklemiyor; dosyayı indirebilirsiniz.',
        )
      }
    } catch (e) {
      setNotice({ type: 'error', text: describeError(e) })
      toast.error('Paylaşım başarısız oldu.')
      if (built) setReady(built)
    } finally {
      setMode(null)
      setProgress(null)
    }
  }

  async function onShareReady() {
    if (!ready) return
    try {
      const res = await shareFile(ready.file)
      if (res === 'shared') {
        toast.success(`Paylaşıldı: ${ready.file.name}`)
        setReady(null)
      } else if (res === 'unsupported') toast.error('Bu cihaz dosya paylaşımını desteklemiyor. "İndir" düğmesini kullanın.')
      else if (res === 'blocked') toast.error('Paylaşım izni alınamadı. Lütfen "İndir" düğmesini deneyin.')
    } catch (e) {
      toast.error(describeError(e))
    }
  }

  async function onRebuildReady() {
    setReady(null)
    await onShare()
  }

  async function onPick(e: ChangeEvent<HTMLInputElement>, kind: 'restore' | 'merge') {
    const input = e.target
    const file = input.files?.[0]
    input.value = ''
    if (!file) return
    setMode('read')
    setNotice(null)
    setProgress({ done: 0, total: 0, phase: undefined })
    try {
      const data = await readBackupFile(file, { onProgress })
      setSnapshotFirst(true)
      setPending({ kind, fileName: file.name, data })
    } catch (err) {
      setNotice({ type: 'error', text: describeError(err) })
      toast.error('Yedek dosyası okunamadı.')
    } finally {
      setMode(null)
      setProgress(null)
    }
  }

  async function onConfirm() {
    if (!pending) return
    const p = pending
    setPending(null)
    setMode(p.kind)
    setNotice(null)
    setProgress({ done: 0, total: 0, phase: 'prepare' })
    try {
      if (p.kind === 'restore') {
        if (snapshotFirst) {
          const snap = await createSnapshot()
          triggerDownload(snap.blob, backupFileName(new Date(snap.exportedAt), 'json', 'akademik-not-geri-yukleme-oncesi'))
        }
        const r = await restoreBackupWithReport(p.data, undefined, { onProgress })
        setNotice({
          type: 'ok',
          text:
            `Geri yüklendi: ${KEYS.map((k) => `${r.counts[k]} ${LABELS[k].toLowerCase()}`).join(', ')}.` +
            repairText(r.repairs) +
            (snapshotFirst ? '\nÖnceki verilerinizin PDF içermeyen kopyası indirildi.' : ''),
        })
        toast.success('Yedek geri yüklendi.')
      } else {
        const r = await mergeBackup(p.data, undefined, { onProgress })
        setNotice({ type: 'ok', text: `Birleştirildi.\n${mergeSummary(r)}` })
        toast.success('Yedek birleştirildi.')
      }
      setReady(null)
      void refreshInfo()
    } catch (err) {
      setNotice({
        type: 'error',
        text: `İşlem başarısız oldu; mevcut verileriniz değiştirilmedi.\n${describeError(err)}`,
      })
      toast.error('İşlem başarısız oldu; verileriniz değişmedi.')
    } finally {
      setMode(null)
      setProgress(null)
    }
  }

  async function onPersist() {
    await requestPersistentStorage()
    await refreshInfo()
  }

  function onReminderChange(value: string) {
    const days = Number(value) as ReminderDays
    setReminderDays(days)
    setReminderDaysState(days)
  }

  const busy = mode !== null
  const noBlobs = pending ? pending.data.pdfFiles.some((f) => !f.blob) : false
  const outdated = ready !== null && fingerprint !== undefined && fingerprint !== ready.token
  const usage = storage?.usage ?? null
  const restBytes = stats && usage !== null ? Math.max(0, usage - stats.pdfBytes - stats.coverBytes) : null
  const meterTotal = stats ? stats.pdfBytes + stats.coverBytes + (restBytes ?? 0) : 0

  return (
    <Page width="wide">
      <PageHeader title="Ayarlar" subtitle="Sürüm 1.0" />
      <div className={styles.layout}>
      <nav className={styles.nav} aria-label="Ayar bölümleri">
        {SECTIONS.map((sec) => (
          <button
            key={sec.id}
            type="button"
            className={styles.navItem}
            aria-current={active === sec.id ? 'true' : undefined}
            onClick={() => setActive(sec.id)}
          >
            <span>{sec.label}</span>
            <ChevronRightIcon size={16} aria-hidden="true" />
          </button>
        ))}
      </nav>
      <div className={styles.stack}>
        <section className={styles.card} data-active={active === 'yedek'}>
          <h2>Yedekleme</h2>
          {reminder.due && (
            <div className={styles.banner} role="status">
              {reminder.daysSince === null
                ? 'Henüz hiç yedek almadınız. Verileriniz yalnızca bu cihazdaki tarayıcıda duruyor; düzenli yedek almanız önerilir.'
                : `Son yedeğinizin üzerinden ${reminder.daysSince} gün geçti. Yeni bir yedek almak ister misiniz?`}
            </div>
          )}
          <p className={styles.help}>Son yedek: {lastAny ? fmtDate(lastAny) : 'yok'}</p>

          <DriveCard groupClassName={styles.group} helpClassName={styles.help} actionsClassName={styles.actions} />

          <div className={styles.group}>
            <h3>
              <Tile tone="primary">
                <DownloadIcon size={16} />
              </Tile>
              Yedekle
            </h3>
            <Switch
              label="PDF ve kapak dosyalarını dahil et"
              checked={includeFiles}
              onChange={setIncludeFiles}
              disabled={busy}
              description="Kapalıysa yedek çok daha küçük olur; notlar, kaynaklar ve PDF sayfa metinleri yine dahildir ancak PDF dosyalarının kendisi olmaz. Böyle bir yedeği PDF'lerin bulunmadığı bir cihaza yüklerseniz ilgili kaynakların PDF bağlantısı kaldırılır."
            />
            <p className={styles.help}>Yedek, tek bir .zip dosyasıdır; büyük kitaplıklarda da bellek şişirmeden okunur ve yazılır.</p>
            <div className={styles.actions}>
              <Button variant="primary" icon={<DownloadIcon size={18} />} onClick={() => void onExport()} loading={mode === 'export'} disabled={busy}>
                Yedekle
              </Button>
              <Button onClick={() => void onShare()} loading={mode === 'share'} disabled={busy}>
                Paylaş
              </Button>
            </div>
            {ready && (
              <div className={styles.ready} role="status">
                <span className={styles.readyName}>{ready.file.name}</span>
                <span className={styles.help}>
                  {formatBytes(ready.file.size)} · {fmtTime(ready.builtAt)} saatinde hazırlandı
                </span>
                {outdated && (
                  <span className={styles.warnText}>Bu dosya hazırlandıktan sonra verileriniz değişti. Güncel yedek için "Yeniden hazırla" düğmesini kullanın.</span>
                )}
                <div className={styles.actions}>
                  <Button variant="primary" onClick={() => void onShareReady()} disabled={busy}>
                    Paylaş
                  </Button>
                  <Button onClick={() => startDownload(ready.file)} disabled={busy}>
                    İndir
                  </Button>
                  <Button variant="ghost" onClick={() => void onRebuildReady()} disabled={busy}>
                    Yeniden hazırla
                  </Button>
                </div>
              </div>
            )}
            {progress && (
              <div className={styles.progress}>
                <ProgressBar value={progress.done} max={Math.max(progress.total, 1)} label="İşlem ilerlemesi" />
                <span className={styles.progressText} aria-live="polite">
                  {phaseText(progress, mode)}
                </span>
              </div>
            )}
          </div>

          <div className={styles.group}>
            <h3>
              <Tile tone="danger">
                <UploadIcon size={16} />
              </Tile>
              Geri yükle
            </h3>
            <p className={styles.help}>
              Bir yedek dosyası (.zip veya eski .json) seçin. Bu cihazdaki <strong>tüm veriler yedekteki verilerle değiştirilir</strong>. Hata olursa hiçbir şey
              değişmez.
            </p>
            <div className={styles.actions}>
              <Button variant="secondary" icon={<UploadIcon size={18} />} onClick={() => restoreInput.current?.click()} disabled={busy}>
                Geri yükle…
              </Button>
            </div>
            <input
              ref={restoreInput}
              className={styles.hidden}
              type="file"
              accept=".zip,.json,application/zip,application/json"
              aria-label="Geri yüklenecek yedek dosyası"
              onChange={(e) => void onPick(e, 'restore')}
            />
          </div>

          <div className={styles.group}>
            <h3>
              <Tile tone="info">
                <LibraryIcon size={16} />
              </Tile>
              Başka cihazdan birleştir
            </h3>
            <p className={styles.help}>
              Diğer cihazdan aldığınız yedeği bu cihazdakilerle birleştirir. Her iki tarafta da olan kayıtlarda en son düzenlenen sürüm
              korunur. Çöp kutusundan kalıcı olarak silinen kayıtlar diğer cihazdan da silinir.
            </p>
            <div className={styles.actions}>
              <Button onClick={() => mergeInput.current?.click()} disabled={busy}>
                Birleştir…
              </Button>
            </div>
            <input
              ref={mergeInput}
              className={styles.hidden}
              type="file"
              accept=".zip,.json,application/zip,application/json"
              aria-label="Birleştirilecek yedek dosyası"
              onChange={(e) => void onPick(e, 'merge')}
            />
          </div>

          <div className={styles.group}>
            <h3>
              <Tile tone="info">
                <FileTextIcon size={16} />
              </Tile>
              Markdown içe aktar
            </h3>
            <p className={styles.help}>
              Obsidian, Notion veya başka bir uygulamadan dışa aktardığınız .md dosyalarını not olarak ekler. Birden çok dosya
              seçebilirsiniz; notlar Genel notlar'a eklenir.
            </p>
            <div className={styles.actions}>
              <Button onClick={mdImport.pick} disabled={mdImport.busy}>
                Dosya seç…
              </Button>
            </div>
            {mdImport.input}
          </div>

          {notice && (
            <div className={`${styles.notice} ${notice.type === 'error' ? styles.noticeError : styles.noticeOk}`} role={notice.type === 'error' ? 'alert' : 'status'}>
              {notice.text}
            </div>
          )}

          <div className={styles.group}>
            <h3>
              <Tile tone="success">
                <ClockIcon size={16} />
              </Tile>
              Otomatik yedek hatırlatıcısı
            </h3>
            <Field label="Hatırlatma sıklığı" hint="Son yedekten bu kadar gün geçince uygulama sizi uyarır. Google Drive bağlıysa yedek kendiliğinden alınır.">
              <Select value={String(reminderDays)} onChange={(e) => onReminderChange(e.target.value)}>
                {REMINDER_OPTIONS.map((d) => (
                  <option key={d} value={d}>
                    {REMINDER_LABELS[d]}
                    {d === DEFAULT_REMINDER_DAYS ? ' (önerilen)' : ''}
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          <div className={styles.footer}>
            <strong>Tablet ile bilgisayar arasında not taşıma</strong>
            <ul>
              <li>Kaynak cihazda "Yedekle" (tablette "Paylaş" ile doğrudan Drive'a da gönderebilirsiniz) ve dosyayı Google Drive'a koyun.</li>
              <li>Diğer cihazda dosyayı Drive'dan indirin ve "Başka cihazdan birleştir" ile seçin.</li>
              <li>Bir cihazı tamamen diğerinin kopyası yapmak istiyorsanız "Geri yükle" kullanın.</li>
            </ul>
            <strong>Silinen kayıtlar:</strong> Kalıcı olarak silinen not/kaynak/rafların izi tutulur; birleştirirken geri gelmez,
            diğer cihazda da silinir. Bu sürümden önce sildiğiniz kayıtların izi yoktur; bunlar eski bir yedekte varsa birleştirmede
            geri gelebilir. Çöp kutusundaki kayıtlar silinmiş sayılmaz, çöp durumu da cihazlar arasında taşınır.
          </div>
        </section>

        <section className={styles.card} data-active={active === 'okuma'}>
          <h2>Okuma</h2>
          <div className={styles.group}>
                        <Field label="Yıllık kitap hedefi" hint="Bu yıl bitirmek istediğiniz kitap sayısı. 0 ise hedef gösterilmez.">
              <Input
                type="number"
                inputMode="numeric"
                min={0}
                max={999}
                value={yearlyGoal || ''}
                placeholder="0"
                onChange={(e) => setYearlyGoal(Math.max(0, Math.min(999, parseInt(e.target.value, 10) || 0)))}
              />
            </Field>
          </div>

        </section>

        <section className={styles.card} data-active={active === 'gorunum'}>
          <h2>Görünüm</h2>
          <div className={styles.group}>
            <h3>
              <Tile tone="primary">
                <MonitorIcon size={16} />
              </Tile>
              Tema
            </h3>
            <ThemeSwatches />
            <p className={styles.help}>“Açık” beyaz, “Sepya” sıcak kâğıt tonu, “Koyu” gece görünümüdür; “Sistem” cihazınızı izler.</p>
          </div>
          <div className={styles.group}>
            <h3>
              <Tile tone="info">
                <span className={styles.aa} aria-hidden="true">Aa</span>
              </Tile>
              Yazı boyutu
            </h3>
            <div>
              <ScaleSwitcher />
            </div>
          </div>
        </section>

        <section className={styles.card} data-active={active === 'depolama'}>
          <h2>Depolama</h2>
          <div className={styles.group}>
          {storage === null ? (
            <p className={styles.help}>Yükleniyor…</p>
          ) : !storage.supported ? (
            <p className={styles.help}>Bu tarayıcı depolama durumunu bildirmiyor.</p>
          ) : (
            <>
              <p style={{ margin: 0 }}>
                Kalıcı depolama: <strong>{storage.persisted === null ? 'bilinmiyor' : storage.persisted ? 'Evet' : 'Hayır'}</strong>
              </p>
              <p style={{ margin: 0 }}>
                Kullanım:{' '}
                {storage.usage !== null && storage.quota !== null ? `${formatBytes(storage.usage)} / ${formatBytes(storage.quota)}` : 'bilinmiyor'}
              </p>
              {stats && meterTotal > 0 && (
                <>
                  <div className={styles.meter} role="img" aria-label="Depolama dağılımı">
                    <span className={styles.meterPdf} style={{ width: `${(stats.pdfBytes / meterTotal) * 100}%` }} />
                    <span className={styles.meterCover} style={{ width: `${(stats.coverBytes / meterTotal) * 100}%` }} />
                    <span className={styles.meterRest} style={{ width: `${((restBytes ?? 0) / meterTotal) * 100}%` }} />
                  </div>
                  <div className={styles.legend}>
                    <span>
                      <span className={styles.dot} style={{ background: 'var(--color-primary)' }} />
                      PDF'ler: {formatBytes(stats.pdfBytes)}
                    </span>
                    <span>
                      <span className={styles.dot} style={{ background: 'var(--color-accent)' }} />
                      Kapaklar: {formatBytes(stats.coverBytes)}
                    </span>
                    {restBytes !== null && (
                      <span>
                        <span className={styles.dot} style={{ background: 'var(--color-text-subtle)' }} />
                        Diğer (notlar, metinler, önbellek): {formatBytes(restBytes)}
                      </span>
                    )}
                  </div>
                </>
              )}
              <p className={styles.help}>
                Kalıcı depolama verilirse tarayıcı, yer azaldığında verilerinizi kendiliğinden silmez. Yine de düzenli yedek alın.
              </p>
              <div className={styles.actions}>
                <Button onClick={() => void onPersist()} disabled={storage.persisted === true}>
                  Kalıcı depolama iste
                </Button>
              </div>
            </>
          )}
          </div>
        </section>

        <section className={styles.card} data-active={active === 'hakkinda'}>
          <h2>Hakkında</h2>
          <div className={styles.group}>
          <p style={{ margin: 0 }}>
            {APP_NAME} · sürüm {APP_VERSION}
          </p>
          <p className={styles.help} data-testid="data-status">
            Veri durumu:{' '}
            {stats
              ? `${stats.notes} not · ${stats.sources} kaynak · ${stats.collections} raf · ${stats.pdfFiles} PDF` +
                (stats.trashed ? ` · çöp kutusunda ${stats.trashed} kayıt` : '')
              : 'yükleniyor…'}
          </p>
          <p className={styles.help}>Notlarınız yalnızca bu cihazın tarayıcı deposunda tutulur; hesap veya sunucu yoktur.</p>
          </div>
        </section>

        <div className={styles.diag} data-active={active === 'tanilama'}>
          <DiagnosticsCard />
        </div>
      </div>
      </div>

      <Dialog
        open={pending !== null}
        onClose={() => setPending(null)}
        alert
        title={pending?.kind === 'restore' ? 'Geri yüklensin mi?' : 'Birleştirilsin mi?'}
        footer={
          <>
            <Button onClick={() => setPending(null)} data-autofocus>
              Vazgeç
            </Button>
            <Button variant={pending?.kind === 'restore' ? 'danger' : 'primary'} onClick={() => void onConfirm()}>
              {pending?.kind === 'restore' ? 'Verileri değiştir' : 'Birleştir'}
            </Button>
          </>
        }
      >
        {pending && (
          <div className={styles.dialogBody}>
            <p style={{ margin: 0 }}>
              <strong>{pending.fileName}</strong>
              <br />
              <span className={styles.help}>Yedek tarihi: {fmtDate(pending.data.exportedAt)}</span>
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
              <p className={styles.help}>Bu yedek PDF dosyalarının bir kısmını içermiyor. Bu cihazda olmayan PDF'lerin bağlantısı kaldırılır.</p>
            )}
            {pending.kind === 'restore' ? (
              <>
                <p className={styles.warn}>
                  Dikkat: Bu cihazdaki mevcut TÜM veriler (notlar, kaynaklar, raflar, PDF'ler) silinip yedektekilerle DEĞİŞTİRİLECEK.
                  Bu işlem geri alınamaz.
                </p>
                <Checkbox
                  label="Önce mevcut verilerin yedeğini indir"
                  description="Notlar ve kaynaklar hızlı bir JSON dosyası olarak indirilir (PDF'ler dahil değildir)."
                  checked={snapshotFirst}
                  onChange={(e) => setSnapshotFirst(e.target.checked)}
                />
              </>
            ) : (
              <p className={styles.help}>Mevcut verileriniz silinmez; yalnızca eksik olanlar eklenir, daha yeni sürümler güncellenir.</p>
            )}
          </div>
        )}
      </Dialog>
    </Page>
  )
}
