import { useNavigate } from 'react-router-dom'
import { NoteList } from '../components/NoteList'
import { createNote, useNotes } from '../data'

export function NotesPage() {
  const notes = useNotes()
  const navigate = useNavigate()
  return (
    <div className="page">
      <div className="page-header">
        <h1>Tüm Notlar</h1>
        <button
          type="button"
          className="btn btn-primary"
          onClick={async () => navigate(`/notes/${(await createNote()).id}`)}
        >
          Yeni not
        </button>
      </div>
      <NoteList notes={notes} emptyText="Henüz not yok. Soldaki “Hızlı not” ile başlayın." />
    </div>
  )
}
