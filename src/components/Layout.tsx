import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, Outlet, useLocation } from 'react-router-dom'
import { useGlobalSearchShortcut } from '../features/search'
import { IconButton, MenuIcon, SearchIcon } from './ui'
import { Sidebar } from './Sidebar'
import { ErrorBoundary } from './shell/ErrorBoundary'
import { UpdatePrompt } from './shell/UpdatePrompt'
import { useEditorShortcutShield, useMainScroll, useStartupTasks } from './shell/useShell'
import styles from './Layout.module.css'

const COLLAPSED_KEY = 'akademik-not:sidebar-collapsed'

const TITLES: Array<[string, string]> = [
  ['/sources', 'Kitaplık'],
  ['/notes', 'Tüm Notlar'],
  ['/collections', 'Raflar'],
  ['/search', 'Ara'],
  ['/trash', 'Çöp Kutusu'],
  ['/settings', 'Ayarlar'],
  ['/pdf', 'PDF'],
]

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

function pageTitle(pathname: string): string {
  if (pathname === '/') return 'Ana Sayfa'
  if (pathname.startsWith('/tags/')) return `#${safeDecode(pathname.slice(6))}`
  return TITLES.find(([p]) => pathname === p || pathname.startsWith(`${p}/`))?.[1] ?? 'Akademik Not'
}

export function Layout() {
  const [drawer, setDrawer] = useState(false)
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(COLLAPSED_KEY) === '1'
    } catch {
      return false
    }
  })
  const { pathname } = useLocation()
  const menuBtn = useRef<HTMLButtonElement>(null)
  const sidebarRef = useRef<HTMLElement>(null)
  const mainRef = useRef<HTMLElement>(null)
  useGlobalSearchShortcut()
  useEditorShortcutShield()
  useStartupTasks()
  useMainScroll(mainRef)

  const title = pageTitle(pathname)
  useEffect(() => {
    document.title = title === 'Akademik Not' ? title : `${title} · Akademik Not`
  }, [title])

  const toggleCollapsed = useCallback(() => {
    setCollapsed((c) => {
      try {
        localStorage.setItem(COLLAPSED_KEY, c ? '0' : '1')
      } catch {
        /* ignore */
      }
      return !c
    })
  }, [])

  const closeDrawer = useCallback(() => {
    setDrawer(false)
    menuBtn.current?.focus()
  }, [])

  // Esc closes the drawer; focus moves into it when it opens.
  useEffect(() => {
    if (!drawer) return
    sidebarRef.current?.querySelector<HTMLElement>('a, button')?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeDrawer()
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [drawer, closeDrawer])

  return (
    <div className={styles.shell} data-collapsed={collapsed} data-drawer={drawer}>
      <a href="#main" className={styles.skip}>
        İçeriğe geç
      </a>
      <aside
        ref={sidebarRef}
        className={styles.sidebar}
        onClick={(e) => {
          // Close the mobile drawer after choosing a destination.
          if (drawer && (e.target as HTMLElement).closest('a, [data-quick]')) setDrawer(false)
        }}
      >
        <Sidebar collapsed={collapsed} onToggleCollapsed={toggleCollapsed} onCloseDrawer={drawer ? closeDrawer : undefined} />
      </aside>
      {drawer && <div className={styles.backdrop} onClick={closeDrawer} aria-hidden="true" />}
      <div className={styles.column}>
        <header className={styles.topbar}>
          <IconButton
            ref={menuBtn}
            label="Menüyü aç"
            icon={<MenuIcon size={22} />}
            aria-expanded={drawer}
            onClick={() => setDrawer(true)}
          />
          <strong className={styles.title}>{title}</strong>
          <Link to="/search" className={styles.searchLink} aria-label="Ara">
            <SearchIcon size={20} aria-hidden="true" />
          </Link>
        </header>
        <main ref={mainRef} id="main" className={styles.main} tabIndex={-1} inert={drawer || undefined}>
          {/* Keyed by path: a crashed page recovers when the user navigates elsewhere. */}
          <ErrorBoundary key={pathname} inline>
            <Outlet />
          </ErrorBoundary>
        </main>
      </div>
      <UpdatePrompt />
    </div>
  )
}
