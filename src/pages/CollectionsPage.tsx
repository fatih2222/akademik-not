import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { createCollection, useCollections } from '../data'
import { COLLECTION_COLORS } from '../lib/colors'

export function CollectionsPage() {
  const collections = useCollections()
  const [name, setName] = useState('')
  const [color, setColor] = useState(COLLECTION_COLORS[0])

  async function add(e: FormEvent) {
    e.preventDefault()
    if (!name.trim()) return
    await createCollection({ name: name.trim(), color })
    setName('')
  }

  return (
    <div className="page">
      <h1>Koleksiyonlar</h1>
      <form onSubmit={add} className={`row card`} style={{ marginBottom: 'var(--space-4)' }}>
        <input
          className="input"
          style={{ flex: 1, minWidth: 180 }}
          placeholder="Yeni koleksiyon adı"
          aria-label="Yeni koleksiyon adı"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <input
          type="color"
          aria-label="Renk"
          value={color}
          onChange={(e) => setColor(e.target.value)}
        />
        <button type="submit" className="btn btn-primary">
          Oluştur
        </button>
      </form>
      {collections === undefined ? (
        <p className="muted">Yükleniyor…</p>
      ) : collections.length === 0 ? (
        <div className="empty">Henüz koleksiyon yok.</div>
      ) : (
        <div className="row">
          {collections.map((c) => (
            <Link
              key={c.id}
              to={`/collections/${c.id}`}
              className="card"
              style={{
                borderLeft: `6px solid ${c.color}`,
                textDecoration: 'none',
                color: 'inherit',
                minWidth: 200,
              }}
            >
              {c.name}
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
