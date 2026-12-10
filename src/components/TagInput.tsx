import { useId, useState, type KeyboardEvent } from 'react'
import { useAllTags } from '../data'
import styles from './TagInput.module.css'

interface Props {
  value: string[]
  onChange: (tags: string[]) => void
  placeholder?: string
}

/** Chip-style tag editor with autocomplete from existing tags (native datalist). */
export function TagInput({ value, onChange, placeholder = 'Etiket ekle…' }: Props) {
  const [text, setText] = useState('')
  const listId = useId()
  const all = useAllTags()

  function commit(raw: string) {
    const tag = raw.trim().replace(/^#/, '')
    setText('')
    if (tag && !value.includes(tag)) onChange([...value, tag])
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault()
      commit(text)
    } else if (e.key === 'Backspace' && !text && value.length) {
      onChange(value.slice(0, -1))
    }
  }

  return (
    <div className={styles.box}>
      {value.map((t) => (
        <span key={t} className="chip chip-tag">
          {t}
          <button
            type="button"
            className={styles.remove}
            aria-label={`${t} etiketini kaldır`}
            onClick={() => onChange(value.filter((x) => x !== t))}
          >
            ×
          </button>
        </span>
      ))}
      <input
        className={styles.input}
        aria-label={placeholder}
        list={listId}
        value={text}
        placeholder={placeholder}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={onKeyDown}
        onBlur={() => commit(text)}
      />
      <datalist id={listId}>
        {(all ?? [])
          .filter((t) => !value.includes(t.tag))
          .map((t) => (
            <option key={t.tag} value={t.tag} />
          ))}
      </datalist>
    </div>
  )
}
