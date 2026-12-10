import { useId, useState, type FormEvent } from 'react'
import { SOURCE_TYPES, SOURCE_TYPE_LABELS, type Source, type SourceType } from '../data'
import { parseList, parsePositiveInt } from '../lib/format'
import { TagInput } from './TagInput'
import { Button, Card, Field, Input, Select } from './ui'
import styles from './SourceForm.module.css'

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
  const uid = useId()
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
    <Card as="section" padding="lg">
      <form onSubmit={submit} className={styles.form}>
        <Field label="Tür">
          <Select value={type} disabled={initial?.type === 'pdf'} onChange={(e) => setType(e.target.value as SourceType)}>
            {SOURCE_TYPES.map((t) => (
              <option key={t} value={t}>
                {SOURCE_TYPE_LABELS[t]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Başlık" required>
          <Input value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field label="Yazarlar" hint="Birden fazla yazarı virgülle ayırın.">
          <Input value={authors} onChange={(e) => setAuthors(e.target.value)} />
        </Field>
        <div className={styles.grid}>
          <Field label="Yıl">
            <Input inputMode="numeric" value={year} onChange={(e) => setYear(e.target.value)} />
          </Field>
          <Field label="Yayınevi">
            <Input value={publisher} onChange={(e) => setPublisher(e.target.value)} />
          </Field>
          <Field label="ISBN">
            <Input value={isbn} onChange={(e) => setIsbn(e.target.value)} />
          </Field>
        </div>
        <div role="group" aria-labelledby={`${uid}-tags`} className={styles.tags}>
          <span id={`${uid}-tags`} className={styles.tagsLabel}>
            Etiketler
          </span>
          <TagInput value={tags} onChange={setTags} />
        </div>
        <div className={styles.actions}>
          <Button type="submit" variant="primary">
            {submitLabel}
          </Button>
          {onCancel && (
            <Button variant="ghost" onClick={onCancel}>
              Vazgeç
            </Button>
          )}
        </div>
      </form>
    </Card>
  )
}
