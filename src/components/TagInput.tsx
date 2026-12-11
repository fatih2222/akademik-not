import { useId, useMemo, useState, type KeyboardEvent } from 'react'
import { Chip } from './ui'
import { addTag, removeTag, sameTag } from './notes/tags'
import { useTagGroups } from './useCounts'
import styles from './TagInput.module.css'

interface Props {
  value: string[]
  onChange: (tags: string[]) => void
  placeholder?: string
  'aria-label'?: string
  autoFocus?: boolean
}

/**
 * Chip-style tag editor with autocomplete from existing tags (native datalist).
 * Tags are unique case-/Turkish-insensitively; an existing spelling is adopted ("felsefe" -> "Felsefe").
 */
export function TagInput({ value, onChange, placeholder = 'Etiket ekle…', autoFocus, ...rest }: Props) {
  const [text, setText] = useState('')
  const listId = useId()
  const groups = useTagGroups()
  const known = useMemo(() => (groups ?? []).map((g) => g.tag), [groups])

  function commit(raw: string) {
    setText('')
    // A comma-separated paste adds several tags.
    let next = value
    for (const part of raw.split(',')) next = addTag(next, part, known)
    if (next !== value) onChange(next)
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
        <Chip key={t} tag size="sm" onRemove={() => onChange(removeTag(value, t))} removeLabel={`${t} etiketini kaldır`}>
          {t}
        </Chip>
      ))}
      <input
        className={styles.input}
        aria-label={rest['aria-label'] ?? 'Etiket ekle'}
        list={listId}
        value={text}
        placeholder={placeholder}
        autoFocus={autoFocus}
        enterKeyHint="done"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={onKeyDown}
        onBlur={() => commit(text)}
      />
      <datalist id={listId}>
        {known
          .filter((t) => !value.some((v) => sameTag(v, t)))
          .slice(0, 200)
          .map((t) => (
            <option key={t} value={t} />
          ))}
      </datalist>
    </div>
  )
}
