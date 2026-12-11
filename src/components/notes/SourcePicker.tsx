import { useMemo, useState } from 'react'
import { SOURCE_TYPE_LABELS, useSource, useSources, type Source } from '../../data'
import { Button, ChevronDownIcon, Dialog, Input, SearchIcon, cx } from '../ui'
import { SourceMini, SourceCover } from './SourceMini'
import styles from './SourcePicker.module.css'

const SHOWN = 60

function matches(s: Source, q: string): boolean {
  if (!q) return true
  const hay = `${s.title} ${s.authors.join(' ')}`.toLocaleLowerCase('tr')
  return q
    .toLocaleLowerCase('tr')
    .split(/\s+/)
    .every((part) => hay.includes(part))
}

interface Props {
  value: string | null
  onChange: (sourceId: string | null) => void
  id?: string
}

/** Button that opens a searchable list of sources with cover thumbnails. */
export function SourcePicker({ value, onChange, id }: Props) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const sources = useSources()
  const current = useSource(value ?? undefined)

  const list = useMemo(() => (sources ?? []).filter((s) => matches(s, query.trim())), [sources, query])

  function pick(next: string | null) {
    onChange(next)
    setOpen(false)
    setQuery('')
  }

  return (
    <>
      <button type="button" id={id} className={styles.trigger} onClick={() => setOpen(true)} aria-haspopup="dialog">
        {current ? (
          <SourceMini source={current} size={26} />
        ) : (
          <span className={styles.none}>{value ? 'Kaynak bulunamadı' : 'Kaynak seçin'}</span>
        )}
        <ChevronDownIcon size={16} className={styles.chev} aria-hidden="true" />
      </button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Kaynak seçin"
        size="md"
        footer={
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Vazgeç
          </Button>
        }
      >
        <Input
          data-autofocus=""
          type="search"
          value={query}
          placeholder="Başlık veya yazar ara…"
          aria-label="Kaynak ara"
          leading={<SearchIcon size={16} aria-hidden="true" />}
          onChange={(e) => setQuery(e.target.value)}
        />
        <ul className={styles.list}>
          <li>
            <button type="button" className={cx(styles.option, value === null && styles.selected)} onClick={() => pick(null)}>
              <span className={styles.noneOpt}>Kaynak yok</span>
            </button>
          </li>
          {list.slice(0, SHOWN).map((s) => (
            <li key={s.id}>
              <button
                type="button"
                className={cx(styles.option, s.id === value && styles.selected)}
                aria-pressed={s.id === value}
                onClick={() => pick(s.id)}
              >
                <SourceCover source={s} size={34} decorative />
                <span className={styles.text}>
                  <span className={styles.title}>{s.title}</span>
                  <span className={styles.sub}>
                    {[SOURCE_TYPE_LABELS[s.type], s.authors.join(', '), s.year].filter(Boolean).join(' · ')}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
        {sources !== undefined && list.length === 0 && <p className={styles.empty}>Eşleşen kaynak yok.</p>}
        {list.length > SHOWN && <p className={styles.empty}>İlk {SHOWN} sonuç gösteriliyor; aramayı daraltın.</p>}
      </Dialog>
    </>
  )
}
