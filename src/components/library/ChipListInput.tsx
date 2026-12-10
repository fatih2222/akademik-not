import { useState, type ClipboardEvent, type KeyboardEvent } from 'react'
import { Chip } from '../ui'
import { useFieldProps } from '../ui/fieldContext'
import styles from './ChipListInput.module.css'

interface Props {
  value: string[]
  onChange: (value: string[]) => void
  /** Accessible name and placeholder of the text box. */
  label: string
  placeholder?: string
  id?: string
}

/** Chip-style list editor for names (Enter or ";" commits; pasted ";" / line-separated lists are split). */
export function ChipListInput({ value, onChange, label, placeholder, id }: Props) {
  const [text, setText] = useState('')
  const f = useFieldProps({ id })

  function commit(raw: string) {
    const items = raw
      .split(/[;\n]/)
      .map((s) => s.trim())
      .filter((s) => s && !value.includes(s))
    setText('')
    if (items.length) onChange([...value, ...new Set(items)])
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter' || e.key === ';') {
      e.preventDefault()
      commit(text)
    } else if (e.key === 'Backspace' && !text && value.length) {
      onChange(value.slice(0, -1))
    }
  }

  function onPaste(e: ClipboardEvent<HTMLInputElement>) {
    const pasted = e.clipboardData.getData('text')
    if (/[;\n]/.test(pasted)) {
      e.preventDefault()
      commit(`${text}${pasted}`)
    }
  }

  return (
    <div className={styles.box}>
      {value.map((v) => (
        <Chip key={v} size="sm" onRemove={() => onChange(value.filter((x) => x !== v))} removeLabel={`${v} kaldır`}>
          {v}
        </Chip>
      ))}
      <input
        id={f.id}
        aria-describedby={f['aria-describedby']}
        aria-invalid={f['aria-invalid']}
        className={styles.input}
        aria-label={label}
        value={text}
        placeholder={placeholder ?? 'Ad yazıp Enter’a basın'}
        enterKeyHint="done"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={onKeyDown}
        onPaste={onPaste}
        onBlur={() => commit(text)}
      />
    </div>
  )
}
