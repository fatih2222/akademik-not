import { useNavigate, useParams } from 'react-router-dom'
import { NoteList } from '../components/NoteList'
import { createNote, useNotesByTag } from '../data'

export function TagPage() {
  const { tag = '' } = useParams()
  const decoded = decodeURIComponent(tag)
  const notes = useNotesByTag(decoded)
  const navigate = useNavigate()
  return (
    <div className="page">
      <div className="page-header">
        <h1>#{decoded}</h1>
        <button
          type="button"
          className="btn btn-primary"
          onClick={async () => navigate(`/notes/${(await createNote({ tags: [decoded] })).id}`)}
        >
          Not ekle
        </button>
      </div>
      <NoteList notes={notes} emptyText="Bu etiketle not yok." />
    </div>
  )
}
