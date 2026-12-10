import { NavLink, useNavigate } from 'react-router-dom'
import { createNote, useAllTags } from '../data'
import styles from './Sidebar.module.css'

const navClass = ({ isActive }: { isActive: boolean }) =>
  `${styles.link} ${isActive ? styles.active : ''}`

export function Sidebar() {
  const tags = useAllTags()
  const navigate = useNavigate()

  async function quickNote() {
    const note = await createNote({ kind: 'free' })
    navigate(`/notes/${note.id}`)
  }

  return (
    <nav className={styles.nav} aria-label="Ana gezinti">
      <div className={styles.brand}>Akademik Not</div>
      <button type="button" className={`btn btn-primary ${styles.quick}`} onClick={quickNote}>
        ＋ Hızlı not
      </button>
      <NavLink to="/" end className={navClass}>
        Tüm Notlar
      </NavLink>
      <NavLink to="/sources" className={navClass}>
        Kaynaklar
      </NavLink>
      <NavLink to="/collections" className={navClass}>
        Koleksiyonlar
      </NavLink>
      <NavLink to="/search" className={navClass}>
        Ara <kbd className={styles.kbd}>Ctrl K</kbd>
      </NavLink>
      <NavLink to="/settings" className={navClass}>
        Ayarlar
      </NavLink>
      <div className={styles.heading}>Etiketler</div>
      {tags === undefined ? null : tags.length === 0 ? (
        <div className={`${styles.empty} muted`}>Henüz etiket yok</div>
      ) : (
        <ul className={styles.tags}>
          {tags.map(({ tag, count }) => (
            <li key={tag}>
              <NavLink to={`/tags/${encodeURIComponent(tag)}`} className={navClass}>
                <span>#{tag}</span>
                <span className={styles.count}>{count}</span>
              </NavLink>
            </li>
          ))}
        </ul>
      )}
    </nav>
  )
}
