import { useState } from 'react'
import {
  READING_STATUSES,
  READING_STATUS_LABELS,
  setReadingStatus,
  sourceStatus,
  updateReadingProgress,
  updateSource,
  type ReadingStatus,
  type Source,
} from '../../data'
import { Button, Card, CheckIcon, Field, Input, ProgressBar, SegmentedControl, useToast } from '../ui'
import { formatDate } from './format'
import { progressPercent } from './libraryFilters'
import { parseOptionalInt } from './sourceValidation'
import styles from './SourceDetail.module.css'

function PageControls({ source }: { source: Source }) {
  const total = source.totalPages
  const [draft, setDraft] = useState(source.currentPage?.toString() ?? '')
  const [error, setError] = useState<string | null>(null)

  async function commit(raw: string) {
    const n = parseOptionalInt(raw)
    if (n === null) return setError('Sayfa numarası tam sayı olmalıdır.')
    if (n === undefined) return setError(null)
    if (total && n > total) return setError(`Bu kaynağın toplam sayfası ${total}.`)
    setError(null)
    if (n !== source.currentPage) await updateReadingProgress(source.id, n)
  }

  return (
    <>
      <Field label="Şu anki sayfa" error={error ?? undefined}>
        <Input
          inputMode="numeric"
          value={draft}
          placeholder={total ? `1 – ${total}` : 'Örn. 42'}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => void commit(draft)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              void commit(draft)
            }
          }}
        />
      </Field>
      {total ? (
        <input
          type="range"
          className={styles.slider}
          aria-label="Okunan sayfa"
          min={0}
          max={total}
          value={Math.min(Number.parseInt(draft, 10) || 0, total)}
          onChange={(e) => setDraft(e.target.value)}
          onPointerUp={() => void commit(draft)}
          onKeyUp={() => void commit(draft)}
          onBlur={() => void commit(draft)}
        />
      ) : null}
    </>
  )
}

/** Reading status, current page (input + slider), percent bar, dates and "finished" shortcut. */
export function ReadingProgressCard({ source }: { source: Source }) {
  const toast = useToast()
  const status = sourceStatus(source)
  const pct = progressPercent(source)
  const [totalDraft, setTotalDraft] = useState('')
  const [totalError, setTotalError] = useState<string | null>(null)

  async function saveTotal() {
    const n = parseOptionalInt(totalDraft)
    if (n === undefined) return
    if (n === null || n === 0) return setTotalError('Toplam sayfa pozitif bir tam sayı olmalıdır.')
    setTotalError(null)
    await updateSource(source.id, { totalPages: n })
    setTotalDraft('')
  }

  return (
    <Card as="section" padding="lg" aria-labelledby="progress-heading">
      <h2 id="progress-heading" className={styles.cardTitle}>
        Okuma durumu
      </h2>
      <SegmentedControl<ReadingStatus>
        aria-label="Okuma durumu"
        size="sm"
        block
        value={status}
        onChange={(s) => void setReadingStatus(source.id, s)}
        options={READING_STATUSES.map((s) => ({ value: s, label: READING_STATUS_LABELS[s] }))}
      />

      <div className={styles.progressBody}>
        {/* key resets the draft when the stored page changes elsewhere (e.g. PDF viewer) */}
        <PageControls key={`${source.id}:${source.currentPage ?? ''}:${source.totalPages ?? ''}`} source={source} />
        {!source.totalPages && (
          <div className={styles.totalRow}>
            <Field label="Toplam sayfa" error={totalError ?? undefined} hint="İlerleme yüzdesi için gereklidir.">
              <Input inputMode="numeric" value={totalDraft} onChange={(e) => setTotalDraft(e.target.value)} onBlur={() => void saveTotal()} />
            </Field>
          </div>
        )}
        {pct != null && <ProgressBar value={pct} label="Okuma ilerlemesi" showValue tone={status === 'finished' ? 'success' : 'primary'} />}
        <dl className={styles.dates}>
          {source.startedAt && (
            <div>
              <dt>Başlangıç</dt>
              <dd>{formatDate(source.startedAt)}</dd>
            </div>
          )}
          {source.finishedAt && (
            <div>
              <dt>Bitiş</dt>
              <dd>{formatDate(source.finishedAt)}</dd>
            </div>
          )}
        </dl>
        {status !== 'finished' && (
          <Button
            variant="secondary"
            icon={<CheckIcon size={16} />}
            onClick={async () => {
              await setReadingStatus(source.id, 'finished')
              toast.success('Okuma tamamlandı olarak işaretlendi.')
            }}
          >
            Okumayı bitirdim
          </Button>
        )}
      </div>
    </Card>
  )
}
