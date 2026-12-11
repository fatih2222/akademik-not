import { useEffect, useRef, useState, type FormEvent } from 'react'
import { lookupByIsbn, normalizeIsbn, searchBooks, type BookLookupResult } from '../../features/bookLookup'
import { Badge, BookCover, Button, Checkbox, Field, Input, SearchIcon, SegmentedControl, Spinner } from '../ui'
import styles from './IsbnLookupPanel.module.css'

interface Props {
  /** Called with the chosen result; `withCover` is the state of the cover checkbox. */
  onApply: (result: BookLookupResult, withCover: boolean) => void
  /** Focus the input on mount. */
  autoFocus?: boolean
  initialIsbn?: string
}

type Mode = 'isbn' | 'title'

export function IsbnLookupPanel({ onApply, autoFocus, initialIsbn }: Props) {
  const [mode, setMode] = useState<Mode>('isbn')
  const [query, setQuery] = useState(initialIsbn ?? '')
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [results, setResults] = useState<BookLookupResult[]>([])
  const [selected, setSelected] = useState<BookLookupResult | null>(null)
  const [withCover, setWithCover] = useState(true)
  const abortRef = useRef<AbortController | null>(null)

  useEffect(() => () => abortRef.current?.abort(), [])

  async function search(e: FormEvent) {
    e.preventDefault()
    e.stopPropagation()
    const q = query.trim()
    setMessage(null)
    setSelected(null)
    setResults([])
    if (!q) {
      setMessage(mode === 'isbn' ? 'Bir ISBN girin.' : 'Aramak için kitap adı veya yazar girin.')
      return
    }
    if (mode === 'isbn' && !normalizeIsbn(q)) {
      setMessage('Geçerli bir ISBN girin (10 veya 13 hane).')
      return
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setMessage('Çevrimdışısınız. Bilgi aramak için internet bağlantısı gerekir.')
      return
    }
    abortRef.current?.abort()
    const ctrl = new AbortController()
    abortRef.current = ctrl
    setLoading(true)
    try {
      if (mode === 'isbn') {
        const r = await lookupByIsbn(q, { signal: ctrl.signal })
        if (ctrl.signal.aborted) return
        if (r) setSelected(r)
        else setMessage('Bu ISBN için kayıt bulunamadı. Bağlantınızı kontrol edin veya bilgileri elle girin.')
      } else {
        const list = await searchBooks(q, { signal: ctrl.signal })
        if (ctrl.signal.aborted) return
        setResults(list)
        if (list.length === 0) setMessage('Sonuç bulunamadı. Bağlantınızı kontrol edin veya farklı bir arama deneyin.')
      }
    } finally {
      if (abortRef.current === ctrl) setLoading(false)
    }
  }

  return (
    <div className={styles.panel}>
      <SegmentedControl
        aria-label="Arama türü"
        size="sm"
        value={mode}
        onChange={(m) => {
          setMode(m)
          setMessage(null)
          setResults([])
          setSelected(null)
        }}
        options={[
          { value: 'isbn', label: 'ISBN ile' },
          { value: 'title', label: 'Başlıkla ara' },
        ]}
      />
      <form className={styles.searchRow} onSubmit={search}>
        <Field label={mode === 'isbn' ? 'ISBN' : 'Kitap adı veya yazar'} hideLabel className={styles.grow}>
          <Input
            value={query}
            data-autofocus={autoFocus ? '' : undefined}
            inputMode={mode === 'isbn' ? 'numeric' : 'search'}
            enterKeyHint="search"
            autoComplete="off"
            autoCapitalize={mode === 'isbn' ? 'off' : 'words'}
            placeholder={mode === 'isbn' ? 'Örn. 978-975-08-1234-5' : 'Örn. Varlık ve Zaman Heidegger'}
            leading={<SearchIcon size={16} aria-hidden="true" />}
            onChange={(e) => setQuery(e.target.value)}
          />
        </Field>
        <Button type="submit" variant="primary" loading={loading}>
          Ara
        </Button>
      </form>

      {loading && <Spinner label="Aranıyor…" />}
      {message && (
        <p className={styles.message} role="status">
          {message}
        </p>
      )}

      {results.length > 0 && !selected && (
        <ul className={styles.results}>
          {results.map((r, i) => (
            <li key={`${r.isbn ?? r.title}-${i}`}>
              <button type="button" className={styles.result} onClick={() => setSelected(r)}>
                <BookCover title={r.title} authors={r.authors} imageUrl={r.coverUrl} size={44} />
                <span className={styles.resultText}>
                  <strong>{r.title}</strong>
                  <span>{[r.authors.join(', '), r.year, r.publisher].filter(Boolean).join(' · ')}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {selected && (
        <div className={styles.preview}>
          <BookCover title={selected.title} authors={selected.authors} imageUrl={selected.coverUrl} size={88} />
          <div className={styles.previewText}>
            <h4 className={styles.previewTitle}>{selected.title}</h4>
            {selected.subtitle && <p className={styles.meta}>{selected.subtitle}</p>}
            {selected.authors.length > 0 && <p className={styles.meta}>{selected.authors.join(', ')}</p>}
            <p className={styles.meta}>
              {[selected.publisher, selected.city, selected.year, selected.totalPages && `${selected.totalPages} s.`]
                .filter(Boolean)
                .join(' · ')}
            </p>
            <div className={styles.badges}>
              {selected.isbn && <Badge size="sm">ISBN {selected.isbn}</Badge>}
              {selected.language && <Badge size="sm">{selected.language.toUpperCase()}</Badge>}
            </div>
            {selected.coverUrl && (
              <Checkbox label="Kapak görselini de indir" checked={withCover} onChange={(e) => setWithCover(e.target.checked)} />
            )}
            <div className={styles.previewActions}>
              <Button variant="primary" onClick={() => onApply(selected, withCover && !!selected.coverUrl)}>
                Bilgileri kullan
              </Button>
              {results.length > 0 && (
                <Button variant="ghost" onClick={() => setSelected(null)}>
                  Sonuçlara dön
                </Button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
