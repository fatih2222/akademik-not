import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { TagInput } from '../components/TagInput'
import { NoteEditor } from '../features/editor'
import {
  NOTE_KINDS,
  NOTE_KIND_LABELS,
  deleteNote,
  updateNote,
  useCollections,
  useNote,
  useSources,
  type Note,
  type NoteKind,
} from '../data'
import { parsePositiveInt } from '../lib/format'
import styles from './NotePage.module.css'

const AUTOSAVE_MS = 500

type Patch = Partial<Omit<Note, 'id' | 'createdAt'>>
type SaveState = 'idle' | 'saving' | 'saved'

export function NotePage() {
  const { id } = useParams()
  const note = useNote(id)
  if (note === undefined) return <div className="page muted">Yükleniyor…</div>
  if (note === null) {
    return (
      <div className="page">
        <h1>Not bulunamadı</h1>
        <Link to="/">Tüm notlara dön</Link>
      </div>
    )
  }
  // key => fresh local state when navigating between notes
  return <NoteForm key={note.id} initial={note} />
}

function NoteForm({ initial }: { initial: Note }) {
  const navigate = useNavigate()
  const sources = useSources()
  const collections = useCollections()
  const uid = useId()

  // Local draft: the source of truth while editing. DB is written via debounced autosave.
  const [title, setTitle] = useState(initial.title)
  const [kind, setKind] = useState<NoteKind>(initial.kind)
  const [sourceId, setSourceId] = useState<string | null>(initial.sourceId)
  const [pageStart, setPageStart] = useState(initial.pageStart?.toString() ?? '')
  const [pageEnd, setPageEnd] = useState(initial.pageEnd?.toString() ?? '')
  const [tags, setTags] = useState(initial.tags)
  const [collectionIds, setCollectionIds] = useState(initial.collectionIds)
  const [status, setStatus] = useState<SaveState>('idle')

  const pending = useRef<Patch>({})
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const flush = useCallback(async () => {
    clearTimeout(timer.current)
    timer.current = undefined
    const patch = pending.current
    if (Object.keys(patch).length === 0) return
    pending.current = {}
    setStatus('saving')
    await updateNote(initial.id, patch)
    setStatus('saved')
  }, [initial.id])

  const save = useCallback(
    (patch: Patch) => {
      pending.current = { ...pending.current, ...patch }
      setStatus('saving')
      clearTimeout(timer.current)
      timer.current = setTimeout(() => void flush(), AUTOSAVE_MS)
    },
    [flush],
  )

  // Flush any pending changes when leaving the page.
  useEffect(() => () => void flush(), [flush])

  const toggleCollection = (cid: string) => {
    const next = collectionIds.includes(cid)
      ? collectionIds.filter((c) => c !== cid)
      : [...collectionIds, cid]
    setCollectionIds(next)
    save({ collectionIds: next })
  }

  async function remove() {
    if (!window.confirm('Bu not silinsin mi?')) return
    clearTimeout(timer.current)
    pending.current = {}
    await deleteNote(initial.id)
    navigate(sourceId ? `/sources/${sourceId}` : '/')
  }

  return (
    <div className="page">
      <div className={styles.topline}>
        <Link to={sourceId ? `/sources/${sourceId}` : '/'}>← Geri</Link>
        <span className={styles.status} aria-live="polite">
          {status === 'saving' ? 'Kaydediliyor…' : status === 'saved' ? 'Kaydedildi' : ''}
        </span>
      </div>

      <input
        className={styles.title}
        placeholder="Başlıksız not"
        aria-label="Başlık"
        value={title}
        onChange={(e) => {
          setTitle(e.target.value)
          save({ title: e.target.value })
        }}
      />

      <div className={styles.meta}>
        <label className="field" htmlFor={`${uid}-kind`}>
          Tür
          <select
            id={`${uid}-kind`}
            className="select"
            value={kind}
            onChange={(e) => {
              const k = e.target.value as NoteKind
              setKind(k)
              save({ kind: k })
            }}
          >
            {NOTE_KINDS.map((k) => (
              <option key={k} value={k}>
                {NOTE_KIND_LABELS[k]}
              </option>
            ))}
          </select>
        </label>
        <label className="field" htmlFor={`${uid}-source`}>
          Kaynak
          <select
            id={`${uid}-source`}
            className="select"
            value={sourceId ?? ''}
            onChange={(e) => {
              const v = e.target.value || null
              setSourceId(v)
              save({ sourceId: v })
            }}
          >
            <option value="">Kaynak yok</option>
            {(sources ?? []).map((s) => (
              <option key={s.id} value={s.id}>
                {s.title}
              </option>
            ))}
          </select>
        </label>
        <label className="field" htmlFor={`${uid}-page-start`}>
          Sayfa (başlangıç)
          <input
            id={`${uid}-page-start`}
            className="input"
            inputMode="numeric"
            value={pageStart}
            onChange={(e) => {
              setPageStart(e.target.value)
              save({ pageStart: parsePositiveInt(e.target.value) })
            }}
          />
        </label>
        <label className="field" htmlFor={`${uid}-page-end`}>
          Sayfa (bitiş)
          <input
            id={`${uid}-page-end`}
            className="input"
            inputMode="numeric"
            value={pageEnd}
            onChange={(e) => {
              setPageEnd(e.target.value)
              save({ pageEnd: parsePositiveInt(e.target.value) })
            }}
          />
        </label>
      </div>

      <div className="field" style={{ marginBottom: 'var(--space-3)' }}>
        Etiketler
        <TagInput
          value={tags}
          onChange={(t) => {
            setTags(t)
            save({ tags: t })
          }}
        />
      </div>

      <div className="field" style={{ marginBottom: 'var(--space-4)' }}>
        Koleksiyonlar
        {collections === undefined || collections.length === 0 ? (
          <span>
            Henüz koleksiyon yok. <Link to="/collections">Koleksiyon oluştur</Link>
          </span>
        ) : (
          <div className="row">
            {collections.map((c) => (
              <button
                key={c.id}
                type="button"
                className={`chip ${collectionIds.includes(c.id) ? 'chip-active' : ''}`}
                aria-pressed={collectionIds.includes(c.id)}
                style={{ borderColor: c.color }}
                onClick={() => toggleCollection(c.id)}
              >
                {c.name}
              </button>
            ))}
          </div>
        )}
      </div>

      {initial.pdfAnchor && sourceId && (
        <p>
          <Link
            to={`/pdf/${sources?.find((s) => s.id === sourceId)?.pdfFileId ?? ''}?page=${initial.pdfAnchor.page}`}
          >
            PDF'te göster (s. {initial.pdfAnchor.page})
          </Link>
        </p>
      )}

      <NoteEditor
        value={initial.content}
        placeholder="Notunuzu buraya yazın…"
        onChange={(content, plainText) => save({ content, plainText })}
      />

      <div className={styles.footer}>
        <button type="button" className="btn btn-danger" onClick={remove}>
          Notu sil
        </button>
      </div>
    </div>
  )
}
