import { useEffect, useState } from 'react'
import { addReadingSession, clampPage, db, updateReadingProgress, type Source } from '../../data'
import { Button, Dialog, Field, Input, useConfirm, useToast } from '../ui'
import {
  TIMER_KEY,
  elapsedMs,
  formatClock,
  loadTimer,
  pauseTimer,
  resumeTimer,
  saveTimer,
  startTimer,
  type TimerState,
} from './timerState'
import styles from './ReadingSessionControl.module.css'

const IDLE_PAUSE_MS = 5 * 60_000

interface Props {
  source: Source
  /** Current page while reading (PDF viewer); falls back to source.currentPage. */
  getPage?: () => number | undefined
}

/** Compact "Okuma oturumu" timer: Başlat / Duraklat / Bitir. One active session app-wide. */
export function ReadingSessionControl({ source, getPage }: Props) {
  const toast = useToast()
  const confirm = useConfirm()
  const [timer, setTimer] = useState<TimerState | null>(loadTimer)
  const [, tick] = useState(0)
  const [finishing, setFinishing] = useState(false)
  const [page, setPage] = useState('')
  const [saving, setSaving] = useState(false)

  const running = timer?.runningSince != null
  useEffect(() => {
    if (!running) return
    const id = window.setInterval(() => tick((n) => n + 1), 1000)
    return () => window.clearInterval(id)
  }, [running])

  const otherId = timer && timer.sourceId !== source.id ? timer.sourceId : null
  useEffect(() => {
    if (!otherId) return
    let alive = true
    void db.sources.get(otherId).then((s) => {
      if (alive && (!s || s.deletedAt)) {
        saveTimer(null)
        setTimer(null)
      }
    })
    return () => {
      alive = false
    }
  }, [otherId])

  // A session left running while the tablet sleeps would count the whole night: pause when the
  // app is hidden for more than a few minutes (the time until hiding is kept).
  useEffect(() => {
    if (!running) return
    const onVis = () => {
      const t = loadTimer()
      if (document.visibilityState === 'hidden') {
        if (t) saveTimer({ ...t, hiddenAt: Date.now() })
        return
      }
      const hiddenAt = t?.hiddenAt
      if (hiddenAt && t?.runningSince != null && Date.now() - hiddenAt > IDLE_PAUSE_MS) {
        const paused = { ...t, accumulatedMs: elapsedMs(t, hiddenAt), runningSince: null, hiddenAt: undefined }
        saveTimer(paused)
        setTimer(paused)
        toast.info('Uygulamadan uzun süre ayrıldığınız için okuma oturumu duraklatıldı.')
      } else if (hiddenAt && t) saveTimer({ ...t, hiddenAt: undefined })
    }
    onVis() // also after the app was killed while hidden
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [running, toast])

  // Keep two tabs in step.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === TIMER_KEY) setTimer(loadTimer())
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  const update = (next: TimerState | null) => {
    saveTimer(next)
    setTimer(next)
  }
  const currentPage = () => getPage?.() ?? source.currentPage

  const mine = timer && timer.sourceId === source.id ? timer : null
  const other = timer && timer.sourceId !== source.id

  if (other) {
    return (
      <Button
        className={styles.btn}
        size="sm"
        variant="ghost"
        title="Başka bir kaynakta okuma oturumu açık"
        onClick={async () => {
          const ok = await confirm({
            title: 'Başka kitapta oturum açık',
            message: 'O oturum kaydedilmeden kapatılıp bu kitap için yeni oturum başlatılsın mı?',
            confirmLabel: 'Yeni oturum başlat',
          })
          if (ok) update(startTimer(source.id, currentPage()))
        }}
      >
        Oturum başka kitapta açık
      </Button>
    )
  }

  if (!mine) {
    return (
      <Button className={styles.btn} size="sm" variant="secondary" onClick={() => update(startTimer(source.id, currentPage()))}>
        Okuma oturumu başlat
      </Button>
    )
  }

  const openFinish = () => {
    const paused = pauseTimer(mine)
    update(paused)
    setPage(String(currentPage() ?? ''))
    setFinishing(true)
  }

  const save = async () => {
    const parsed = parseInt(page, 10)
    const toPage = Number.isFinite(parsed) && parsed >= 0 ? clampPage(parsed, source.totalPages) : undefined
    const final = pauseTimer(mine)
    setSaving(true)
    try {
      if (elapsedMs(final) >= 1000) {
        await addReadingSession({
          sourceId: source.id,
          startedAt: final.startedAt,
          endedAt: Date.now(),
          durationMs: elapsedMs(final),
          fromPage: final.fromPage,
          toPage,
        })
      }
      if (toPage !== undefined && toPage !== source.currentPage) await updateReadingProgress(source.id, toPage)
      update(null)
      setFinishing(false)
      toast.success('Okuma oturumu kaydedildi.')
    } catch {
      toast.error('Oturum kaydedilemedi. Yeniden deneyin.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <span className={styles.root} role="group" aria-label="Okuma oturumu">
        <span className={styles.clock} aria-live="off">
          {formatClock(elapsedMs(mine))}
        </span>
        {running ? (
          <Button className={styles.btn} size="sm" variant="secondary" onClick={() => update(pauseTimer(mine))}>
            Duraklat
          </Button>
        ) : (
          <Button className={styles.btn} size="sm" variant="secondary" onClick={() => update(resumeTimer(mine))}>
            Sürdür
          </Button>
        )}
        <Button className={styles.btn} size="sm" variant="primary" onClick={openFinish}>
          Bitir
        </Button>
      </span>
      <Dialog
        open={finishing}
        onClose={() => setFinishing(false)}
        title="Oturumu bitir"
        description={`Süre: ${formatClock(elapsedMs(mine))}`}
        size="sm"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={async () => {
                const ok = await confirm({
                  title: 'Oturum silinsin mi?',
                  message: 'Bu okuma oturumu kaydedilmeden silinecek.',
                  tone: 'danger',
                  confirmLabel: 'Sil',
                })
                if (!ok) return
                update(null)
                setFinishing(false)
              }}
            >
              Kaydetmeden at
            </Button>
            <Button variant="secondary" onClick={() => setFinishing(false)}>
              Vazgeç
            </Button>
            <Button variant="primary" loading={saving} onClick={() => void save()}>
              Kaydet
            </Button>
          </>
        }
      >
        <Field label="Hangi sayfadasın?">
          <Input
            data-autofocus
            className={styles.pageInput}
            type="number"
            inputMode="numeric"
            min={0}
            max={source.totalPages || undefined}
            value={page}
            onChange={(e) => setPage(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void save()}
          />
        </Field>
      </Dialog>
    </>
  )
}
