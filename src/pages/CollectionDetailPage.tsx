import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { NoteList } from '../components/NoteList'
import {
  createNote,
  deleteCollection,
  updateCollection,
  useCollection,
  useNotesByCollection,
} from '../data'

export function CollectionDetailPage() {
  const { id } = useParams()
  const collection = useCollection(id)
  const notes = useNotesByCollection(id)
  const navigate = useNavigate()
  // null => show the stored name; string => user is editing
  const [draftName, setDraftName] = useState<string | null>(null)

  if (collection === undefined) return <div className="page muted">Yükleniyor…</div>
  if (collection === null) {
    return (
      <div className="page">
        <h1>Koleksiyon bulunamadı</h1>
        <Link to="/collections">Koleksiyonlara dön</Link>
      </div>
    )
  }

  const col = collection

  async function remove() {
    if (!window.confirm(`“${col.name}” koleksiyonu silinsin mi? Notlar silinmez.`)) return
    await deleteCollection(col.id)
    navigate('/collections')
  }

  return (
    <div className="page">
      <p>
        <Link to="/collections">← Koleksiyonlar</Link>
      </p>
      <div className="page-header">
        <div className="row" style={{ flex: 1 }}>
          <input
            type="color"
            aria-label="Renk"
            value={col.color}
            onChange={(e) => updateCollection(col.id, { color: e.target.value })}
          />
          <input
            className="input"
            style={{ flex: 1, minWidth: 180, fontSize: 'var(--font-size-lg)', fontFamily: 'var(--font-serif)' }}
            aria-label="Koleksiyon adı"
            value={draftName ?? col.name}
            onChange={(e) => setDraftName(e.target.value)}
            onBlur={() => {
              const n = (draftName ?? col.name).trim()
              if (n && n !== col.name) void updateCollection(col.id, { name: n })
              setDraftName(null)
            }}
          />
        </div>
        <div className="row">
          <button
            type="button"
            className="btn btn-primary"
            onClick={async () =>
              navigate(`/notes/${(await createNote({ collectionIds: [col.id] })).id}`)
            }
          >
            Not ekle
          </button>
          <button type="button" className="btn btn-danger" onClick={remove}>
            Sil
          </button>
        </div>
      </div>
      <NoteList notes={notes} emptyText="Bu koleksiyonda henüz not yok." />
    </div>
  )
}
