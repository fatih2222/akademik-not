import { useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { SourceForm } from '../components/SourceForm'
import { indexPdfText } from '../features/pdf'
import {
  SOURCE_TYPES,
  SOURCE_TYPE_LABELS,
  addPdf,
  createSource,
  useSources,
  type SourceType,
} from '../data'
import styles from './SourcesPage.module.css'

export function SourcesPage() {
  const sources = useSources()
  const navigate = useNavigate()
  const [filter, setFilter] = useState<SourceType | 'all'>('all')
  const [adding, setAdding] = useState(false)
  const [busy, setBusy] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  async function onFiles(files: FileList | null) {
    if (!files?.length) return
    setBusy(true)
    try {
      let last: string | undefined
      for (const file of Array.from(files)) {
        const { source, pdfFile } = await addPdf(file)
        last = source.id
        void indexPdfText(pdfFile.id) // fire and forget
      }
      if (files.length === 1 && last) navigate(`/sources/${last}`)
    } finally {
      setBusy(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const shown = (sources ?? []).filter((s) => filter === 'all' || s.type === filter)

  return (
    <div className="page">
      <div className="page-header">
        <h1>Kaynaklar</h1>
        <div className="row">
          <button type="button" className="btn btn-primary" onClick={() => setAdding((a) => !a)}>
            Kaynak ekle
          </button>
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={() => fileRef.current?.click()}
          >
            {busy ? 'Yükleniyor…' : 'PDF yükle'}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".pdf,application/pdf"
            multiple
            hidden
            onChange={(e) => onFiles(e.target.files)}
          />
        </div>
      </div>

      {adding && (
        <div className={styles.form}>
          <SourceForm
            submitLabel="Kaynağı kaydet"
            onCancel={() => setAdding(false)}
            onSubmit={async (v) => {
              const s = await createSource(v)
              setAdding(false)
              navigate(`/sources/${s.id}`)
            }}
          />
        </div>
      )}

      <div className={`row ${styles.filters}`} role="group" aria-label="Kaynak türü filtresi">
        <button
          type="button"
          className={`chip ${filter === 'all' ? 'chip-active' : ''}`}
          onClick={() => setFilter('all')}
        >
          Tümü
        </button>
        {SOURCE_TYPES.map((t) => (
          <button
            key={t}
            type="button"
            className={`chip ${filter === t ? 'chip-active' : ''}`}
            onClick={() => setFilter(t)}
          >
            {SOURCE_TYPE_LABELS[t]}
          </button>
        ))}
      </div>

      {sources === undefined ? (
        <p className="muted">Yükleniyor…</p>
      ) : shown.length === 0 ? (
        <div className="empty">Henüz kaynak yok. Bir kitap ekleyin veya PDF yükleyin.</div>
      ) : (
        <ul className={styles.grid}>
          {shown.map((s) => (
            <li key={s.id}>
              <Link to={`/sources/${s.id}`} className={`card ${styles.card}`}>
                <span className={`chip ${styles.type}`}>{SOURCE_TYPE_LABELS[s.type]}</span>
                <div className={styles.title}>{s.title}</div>
                <div className="muted">
                  {[s.authors.join(', '), s.year].filter(Boolean).join(' · ')}
                </div>
                <div className={styles.tags}>
                  {s.tags.map((t) => (
                    <span key={t} className="chip chip-tag">
                      {t}
                    </span>
                  ))}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
