import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useNotes } from '../../data'

/** PLACEHOLDER: substring filter over note title + plainText. */
export function SearchPage() {
  const notes = useNotes()
  const [q, setQ] = useState('')
  const needle = q.trim().toLocaleLowerCase('tr')
  const results = needle
    ? (notes ?? []).filter((n) => `${n.title}\n${n.plainText}`.toLocaleLowerCase('tr').includes(needle))
    : []
  return (
    <div>
      <h1>Ara</h1>
      <input
        autoFocus
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Notlarda ara…"
        style={{ width: '100%', padding: 'var(--space-3)' }}
      />
      <ul>
        {results.map((n) => (
          <li key={n.id}>
            <Link to={`/notes/${n.id}`}>{n.title || 'Başlıksız not'}</Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
