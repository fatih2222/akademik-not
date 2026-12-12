import { useState } from 'react'
import { Field, Input } from '../ui'
import { PAGE_RANGE_EXAMPLE, formatPageRange, parsePageRange } from './pageRange'

/**
 * Single-field page entry used everywhere ("12", "12–18", "s. 12-18").
 *
 * Props:
 *  - `start` / `end`: the stored values (numbers; `end` undefined for a single page).
 *  - `onChange(start, end, error)`: called on every edit. While the text is invalid, start/end are
 *    undefined and `error` holds the message (callers must not store anything then); otherwise
 *    `error` is null. The field shows its own error text.
 *  - `label` (default "Sayfa"), `hideLabel`, `className`, `id`-less: wired through Field.
 * When `start`/`end` change from outside (and differ from what the text parses to) the text resets.
 */
export interface PageRangeInputProps {
  start: number | undefined
  end: number | undefined
  onChange: (start: number | undefined, end: number | undefined, error: string | null) => void
  label?: string
  hideLabel?: boolean
  className?: string
  disabled?: boolean
}

export function PageRangeInput({ start, end, onChange, label = 'Sayfa', hideLabel, className, disabled }: PageRangeInputProps) {
  const [text, setText] = useState(() => formatPageRange(start, end))
  const [error, setError] = useState<string | null>(null)
  const [seen, setSeen] = useState({ start, end })

  // External change (another device, "Kaydet ve yenisi" reset, reader page): adopt it unless the text already says the same.
  if (seen.start !== start || seen.end !== end) {
    setSeen({ start, end })
    const parsed = parsePageRange(text)
    if (parsed.error || parsed.start !== start || parsed.end !== end) {
      setText(formatPageRange(start, end))
      setError(null)
    }
  }

  function edit(next: string) {
    setText(next)
    const r = parsePageRange(next)
    setError(r.error ?? null)
    if (!r.error) setSeen({ start: r.start, end: r.end })
    onChange(r.start, r.end, r.error ?? null)
  }

  return (
    <Field label={label} hideLabel={hideLabel} error={error} className={className}>
      <Input
        inputMode="text"
        autoComplete="off"
        placeholder={PAGE_RANGE_EXAMPLE}
        value={text}
        disabled={disabled}
        onChange={(e) => edit(e.target.value)}
      />
    </Field>
  )
}
