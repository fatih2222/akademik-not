import { useEffect, useState } from 'react'
import { addReadingSession, updateReadingProgress, type Source } from '../../data'
import { Button, Dialog, Field, Input, useToast } from '../ui'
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

interface Props {
  source: Source
  /** Current page while reading (PDF viewer); falls back to source.currentPage. */
  getPage?: () => number | undefined
}

/** Compact "Okuma oturumu" timer: Başlat / Duraklat / Bitir. One active session app-wide. */
export function ReadingSessionControl({ source, getPage }: Props) {
  const toast = useToast()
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
      <Button size="sm" variant="ghost" disabled title="Başka bir kaynakta okuma oturumu açık">
        Oturum başka kitapta açık
      </Button>
    )
  }

  if (!mine) {
    return (
      <Button size="sm" variant="secondary" onClick={() => update(startTimer(source.id, currentPage()))}>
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
    const toPage = Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined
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
          <Button size="sm" variant="secondary" onClick={() => update(pauseTimer(mine))}>
            Duraklat
          </Button>
        ) : (
          <Button size="sm" variant="secondary" onClick={() => update(resumeTimer(mine))}>
            Sürdür
          </Button>
        )}
        <Button size="sm" variant="primary" onClick={openFinish}>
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
            <Button variant="ghost" onClick={() => {
                update(null)
                setFinishing(false)
              }}>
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
            type="number"
            inputMode="numeric"
            min={0}
            value={page}
            onChange={(e) => setPage(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void save()}
          />
        </Field>
      </Dialog>
    </>
  )
}
