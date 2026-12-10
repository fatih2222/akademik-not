import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { NoteList } from '../components/NoteList'
import { SourceForm } from '../components/SourceForm'
import {
  SOURCE_TYPE_LABELS,
  createNote,
  deleteSource,
  updateSource,
  useNotesBySource,
  useSource,
} from '../data'

export function SourceDetailPage() {
  const { id } = useParams()
  const source = useSource(id)
  const notes = useNotesBySource(id)
  const navigate = useNavigate()
  const [editing, setEditing] = useState(false)

  if (source === undefined) return <div className="page muted">Yükleniyor…</div>
  if (source === null) {
    return (
      <div className="page">
        <h1>Kaynak bulunamadı</h1>
        <Link to="/sources">Kaynaklara dön</Link>
      </div>
    )
  }

  async function addNote() {
    const note = await createNote({ sourceId: source!.id, kind: 'free' })
    navigate(`/notes/${note.id}`)
  }

  async function remove() {
    const s = source!
    const count = notes?.length ?? 0
    if (!window.confirm(`“${s.title}” kaynağı silinsin mi?`)) return
    let deleteNotes = false
    if (count > 0) {
      deleteNotes = window.confirm(
        `Bu kaynağa bağlı ${count} not var.\n\nTamam: notlar da silinsin.\nİptal: notlar kalsın (kaynaksız).`,
      )
    }
    await deleteSource(s.id, deleteNotes)
    navigate('/sources')
  }

  const meta = [
    source.authors.join(', '),
    source.year,
    source.publisher,
    source.isbn && `ISBN ${source.isbn}`,
  ].filter(Boolean)

  return (
    <div className="page">
      <p>
        <Link to="/sources">← Kaynaklar</Link>
      </p>
      <div className="page-header">
        <div>
          <span className="chip" style={{ cursor: 'default' }}>
            {SOURCE_TYPE_LABELS[source.type]}
          </span>
          <h1>{source.title}</h1>
          {meta.length > 0 && <div className="muted">{meta.join(' · ')}</div>}
          <div className="row" style={{ marginTop: 'var(--space-2)' }}>
            {source.tags.map((t) => (
              <Link key={t} to={`/tags/${encodeURIComponent(t)}`} className="chip chip-tag">
                {t}
              </Link>
            ))}
          </div>
        </div>
        <div className="row">
          {source.pdfFileId && (
            <Link to={`/pdf/${source.pdfFileId}`} className="btn btn-primary">
              PDF'i aç
            </Link>
          )}
          <button type="button" className="btn" onClick={() => setEditing((e) => !e)}>
            Düzenle
          </button>
          <button type="button" className="btn btn-danger" onClick={remove}>
            Sil
          </button>
        </div>
      </div>

      {editing && (
        <div style={{ marginBottom: 'var(--space-4)' }}>
          <SourceForm
            initial={source}
            submitLabel="Kaydet"
            onCancel={() => setEditing(false)}
            onSubmit={async (v) => {
              await updateSource(source.id, v)
              setEditing(false)
            }}
          />
        </div>
      )}

      <div className="page-header">
        <h2 style={{ margin: 0 }}>Notlar</h2>
        <button type="button" className="btn btn-primary" onClick={addNote}>
          Not ekle
        </button>
      </div>
      <NoteList notes={notes} hideSource emptyText="Bu kaynak için henüz not yok." />
    </div>
  )
}
