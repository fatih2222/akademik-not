import { useState, type FormEvent } from 'react'
import { SOURCE_TYPES, SOURCE_TYPE_LABELS, type Source, type SourceType } from '../data'
import { parseList, parsePositiveInt } from '../lib/format'
import { TagInput } from './TagInput'

export interface SourceFormValues {
  type: SourceType
  title: string
  authors: string[]
  year?: number
  publisher?: string
  isbn?: string
  tags: string[]
}

interface Props {
  initial?: Source
  submitLabel: string
  onSubmit: (values: SourceFormValues) => void | Promise<void>
  onCancel?: () => void
}

export function SourceForm({ initial, submitLabel, onSubmit, onCancel }: Props) {
  const [type, setType] = useState<SourceType>(initial?.type ?? 'book')
  const [title, setTitle] = useState(initial?.title ?? '')
  const [authors, setAuthors] = useState(initial?.authors.join(', ') ?? '')
  const [year, setYear] = useState(initial?.year?.toString() ?? '')
  const [publisher, setPublisher] = useState(initial?.publisher ?? '')
  const [isbn, setIsbn] = useState(initial?.isbn ?? '')
  const [tags, setTags] = useState<string[]>(initial?.tags ?? [])

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!title.trim()) return
    await onSubmit({
      type,
      title: title.trim(),
      authors: parseList(authors),
      year: parsePositiveInt(year),
      publisher: publisher.trim() || undefined,
      isbn: isbn.trim() || undefined,
      tags,
    })
  }

  return (
    <form onSubmit={submit} className="card" style={{ display: 'grid', gap: 'var(--space-3)' }}>
      <label className="field">
        Tür
        <select
          className="select"
          value={type}
          disabled={initial?.type === 'pdf'}
          onChange={(e) => setType(e.target.value as SourceType)}
        >
          {SOURCE_TYPES.map((t) => (
            <option key={t} value={t}>
              {SOURCE_TYPE_LABELS[t]}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        Başlık *
        <input className="input" value={title} required onChange={(e) => setTitle(e.target.value)} />
      </label>
      <label className="field">
        Yazarlar (virgülle ayırın)
        <input className="input" value={authors} onChange={(e) => setAuthors(e.target.value)} />
      </label>
      <div className="row">
        <label className="field" style={{ flex: 1, minWidth: 100 }}>
          Yıl
          <input
            className="input"
            inputMode="numeric"
            value={year}
            onChange={(e) => setYear(e.target.value)}
          />
        </label>
        <label className="field" style={{ flex: 2, minWidth: 160 }}>
          Yayınevi
          <input className="input" value={publisher} onChange={(e) => setPublisher(e.target.value)} />
        </label>
        <label className="field" style={{ flex: 2, minWidth: 160 }}>
          ISBN
          <input className="input" value={isbn} onChange={(e) => setIsbn(e.target.value)} />
        </label>
      </div>
      <div className="field">
        Etiketler
        <TagInput value={tags} onChange={setTags} />
      </div>
      <div className="row">
        <button type="submit" className="btn btn-primary">
          {submitLabel}
        </button>
        {onCancel && (
          <button type="button" className="btn" onClick={onCancel}>
            Vazgeç
          </button>
        )}
      </div>
    </form>
  )
}
