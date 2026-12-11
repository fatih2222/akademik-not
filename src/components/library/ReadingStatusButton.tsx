import { useState } from 'react'
import {
  READING_STATUSES,
  createNote,
  READING_STATUS_LABELS,
  setReadingStatus,
  sourceStatus,
  updateReadingProgress,
  updateSource,
  type ReadingStatus,
  type Source,
} from '../../data'
import { Button, CheckIcon, ChevronDownIcon, Dialog, Field, Input, RatingStars, SegmentedControl, Textarea, useToast } from '../ui'
import { plainTextToDoc } from '../notes/content'
import { progressPercent } from './libraryFilters'
import { parseOptionalInt } from './sourceValidation'
import styles from './SourceDetail.module.css'

function summary(source: Source): string {
  const pct = progressPercent(source)
  const parts = [READING_STATUS_LABELS[sourceStatus(source)]]
  if (source.currentPage != null) {
    parts.push(`s. ${source.currentPage}${source.totalPages ? ` / ${source.totalPages}` : ''}${pct != null ? ` (%${pct})` : ''}`)
  }
  return parts.join(' · ')
}

function StatusDialog({ source, onClose }: { source: Source; onClose: (finished?: boolean) => void }) {
  const toast = useToast()
  const [status, setStatus] = useState<ReadingStatus>(sourceStatus(source))
  const [page, setPage] = useState(source.currentPage?.toString() ?? '')
  const [total, setTotal] = useState(source.totalPages?.toString() ?? '')
  const [error, setError] = useState<string | null>(null)

  async function save() {
    const p = parseOptionalInt(page)
    const t = parseOptionalInt(total)
    if (p === null || t === null || t === 0) return setError('Sayfa değerleri pozitif tam sayı olmalıdır.')
    const totalPages = t ?? source.totalPages
    if (p && totalPages && p > totalPages) return setError(`Bu kaynağın toplam sayfası ${totalPages}.`)
    try {
      if (t && t !== source.totalPages) await updateSource(source.id, { totalPages: t })
      if (p !== undefined && p !== source.currentPage) await updateReadingProgress(source.id, p)
      if (status !== sourceStatus(source)) {
        await setReadingStatus(source.id, status)
        if (status === 'finished') return onClose(true)
      }
      onClose()
    } catch {
      toast.error('Kaydedilemedi. Depolama alanını kontrol edip yeniden deneyin.')
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title="Okuma durumu"
      size="sm"
      footer={
        <>
          <Button onClick={() => onClose()}>Vazgeç</Button>
          <Button variant="primary" onClick={() => void save()}>
            Kaydet
          </Button>
        </>
      }
    >
      <div className={styles.statusForm}>
        <SegmentedControl<ReadingStatus>
          aria-label="Okuma durumu"
          size="sm"
          block
          value={status}
          onChange={setStatus}
          options={READING_STATUSES.map((s) => ({ value: s, label: READING_STATUS_LABELS[s] }))}
        />
        <div className={styles.statusPages}>
          <Field label="Şu anki sayfa" error={error ?? undefined}>
            <Input inputMode="numeric" value={page} onChange={(e) => setPage(e.target.value)} />
          </Field>
          <Field label="Toplam sayfa">
            <Input inputMode="numeric" value={total} onChange={(e) => setTotal(e.target.value)} />
          </Field>
        </div>
        {status !== 'finished' && (
          <Button
            icon={<CheckIcon size={16} />}
            onClick={async () => {
              await setReadingStatus(source.id, 'finished')
              toast.success('Okuma tamamlandı olarak işaretlendi.')
              onClose(true)
            }}
          >
            Okumayı bitirdim
          </Button>
        )}
      </div>
    </Dialog>
  )
}

function ReviewDialog({ source, onClose }: { source: Source; onClose: () => void }) {
  const toast = useToast()
  const [text, setText] = useState('')
  const [rating, setRating] = useState(source.rating ?? 0)

  async function save() {
    const body = text.trim()
    try {
      if (body) {
        await createNote({
          sourceId: source.id,
          kind: 'summary',
          title: `${source.title} — Değerlendirme`,
          content: plainTextToDoc(body),
          plainText: body,
        })
      }
      if (rating !== (source.rating ?? 0)) await updateSource(source.id, { rating: rating || undefined })
      toast.success('Değerlendirme kaydedildi.')
      onClose()
    } catch {
      toast.error('Değerlendirme kaydedilemedi. Yeniden deneyin.')
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title="Kitabı bitirdin!"
      size="sm"
      footer={
        <>
          <Button onClick={onClose}>Şimdi değil</Button>
          <Button variant="primary" onClick={() => void save()}>
            Kaydet
          </Button>
        </>
      }
    >
      <div className={styles.statusForm}>
        <p>Kısa bir değerlendirme yazmak ister misin?</p>
        <RatingStars value={rating} size={32} onChange={setRating} />
        <Textarea rows={5} aria-label="Değerlendirme" value={text} onChange={(e) => setText(e.target.value)} />
      </div>
    </Dialog>
  )
}

/** One header control: shows "Okunuyor · s. 42 / 380 (%11)" and opens the status dialog. */
export function ReadingStatusButton({ source, disabled }: { source: Source; disabled?: boolean }) {
  const [open, setOpen] = useState(false)
  const [review, setReview] = useState(false)
  return (
    <>
      <Button
        size="sm"
        disabled={disabled}
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-label="Okuma durumunu değiştir"
        iconAfter={<ChevronDownIcon size={16} />}
      >
        Durum: {summary(source)}
      </Button>
      {open && (
        <StatusDialog
          source={source}
          onClose={(finished) => {
            setOpen(false)
            if (finished) setReview(true)
          }}
        />
      )}
      {review && <ReviewDialog source={source} onClose={() => setReview(false)} />}
    </>
  )
}
