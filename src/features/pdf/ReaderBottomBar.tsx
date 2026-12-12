import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { ChevronLeftIcon, ChevronRightIcon, Icon, IconButton } from '../../components/ui'
import styles from './Reader.module.css'

interface ReaderBottomBarProps {
  page: number
  numPages: number
  /** "12 / 340" or "12–13 / 340" for a spread. */
  label: string
  canPrev: boolean
  canNext: boolean
  onPrev: () => void
  onNext: () => void
  onGoTo: (page: number) => void
}

/** Book-app footer: previous / scrubber / page label (tap to type a page) / next. */
export function ReaderBottomBar({ page, numPages, label, canPrev, canNext, onPrev, onNext, onGoTo }: ReaderBottomBarProps) {
  const rangeRef = useRef<HTMLInputElement>(null)
  // While the scrubber is dragged only the preview moves; the page changes on release.
  const [scrub, setScrub] = useState<number | null>(null)
  const [draft, setDraft] = useState<string | null>(null)
  const goRef = useRef(onGoTo)
  useEffect(() => {
    goRef.current = onGoTo
  })

  useEffect(() => {
    const el = rangeRef.current
    if (!el) return
    // The native `change` fires once on release (React's onChange fires on every move).
    const commit = () => {
      setScrub(null)
      goRef.current(Number(el.value))
    }
    el.addEventListener('change', commit)
    return () => el.removeEventListener('change', commit)
  }, [])

  const commitDraft = () => {
    if (draft !== null) {
      const n = parseInt(draft, 10)
      if (Number.isFinite(n)) onGoTo(n)
    }
    setDraft(null)
  }

  const max = Math.max(1, numPages)
  const value = scrub ?? Math.min(page, max)
  const pct = max > 1 ? ((value - 1) / (max - 1)) * 100 : 0

  return (
    <div className={styles.bottomBar}>
      <IconButton label="Önceki sayfa" icon={<Icon icon={ChevronLeftIcon} />} disabled={!canPrev} onClick={onPrev} tooltip={false} />
      <div className={styles.scrubber} style={{ '--scrub-pct': `${pct}%` } as CSSProperties}>
        <input
          ref={rangeRef}
          className={styles.range}
          type="range"
          min={1}
          max={max}
          step={1}
          value={value}
          disabled={numPages < 2}
          aria-label="Sayfa kaydırıcısı"
          aria-valuetext={`Sayfa ${value} / ${numPages}`}
          onChange={(e) => setScrub(Number(e.target.value))}
        />
        {scrub !== null && (
          <span className={styles.scrubBubble} aria-hidden="true">
            Sayfa {scrub}
          </span>
        )}
      </div>
      {draft !== null ? (
        <input
          className={styles.pageInput}
          type="text"
          inputMode="numeric"
          enterKeyHint="go"
          aria-label="Sayfa numarası"
          autoFocus
          value={draft}
          onChange={(e) => setDraft(e.target.value.replace(/\D/g, ''))}
          onFocus={(e) => e.target.select()}
          onBlur={commitDraft}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              e.currentTarget.blur()
            } else if (e.key === 'Escape') {
              e.preventDefault()
              e.stopPropagation()
              setDraft(null)
            }
          }}
        />
      ) : (
        <button
          type="button"
          className={styles.pageLabel}
          aria-label={`Sayfaya git, ${label}`}
          disabled={numPages === 0}
          onClick={() => setDraft(String(page))}
        >
          {label}
        </button>
      )}
      <IconButton label="Sonraki sayfa" icon={<Icon icon={ChevronRightIcon} />} disabled={!canNext} onClick={onNext} tooltip={false} />
    </div>
  )
}
