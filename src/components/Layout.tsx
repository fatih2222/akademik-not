import { useState } from 'react'
import { Outlet } from 'react-router-dom'
import { useGlobalSearchShortcut } from '../features/search'
import { Sidebar } from './Sidebar'
import styles from './Layout.module.css'

export function Layout() {
  const [open, setOpen] = useState(false)
  useGlobalSearchShortcut()

  return (
    <div className={styles.shell}>
      <header className={styles.topbar}>
        <button
          type="button"
          className="btn btn-sm"
          aria-label="Menüyü aç"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
        >
          ☰ Menü
        </button>
        <strong>Akademik Not</strong>
      </header>
      <aside
        className={`${styles.sidebar} ${open ? styles.sidebarOpen : ''}`}
        onClick={(e) => {
          // Close the mobile drawer after choosing a destination.
          if ((e.target as HTMLElement).closest('a, button')) setOpen(false)
        }}
      >
        <Sidebar />
      </aside>
      {open && <div className={styles.backdrop} onClick={() => setOpen(false)} />}
      <main className={styles.main}>
        <Outlet />
      </main>
    </div>
  )
}
