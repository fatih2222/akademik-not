import { useCallback, useEffect, useRef, useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { CommandPalette, PaletteButton, ShortcutsDialog, usePaletteHotkey, useQuickSwitch, useTrackLastOpened } from './palette'
import { IconButton, MenuIcon, SearchIcon } from './ui'
import { Sidebar } from './Sidebar'
import { ErrorBoundary } from './shell/ErrorBoundary'
import { UpdatePrompt } from './shell/UpdatePrompt'
import { useViewportMode } from './shell/useViewportMode'
import { useEditorShortcutShield, useMainScroll, useStartupTasks } from './shell/useShell'
import styles from './Layout.module.css'

const COLLAPSED_KEY = 'akademik-not:sidebar-collapsed'
// Tablet range (768-1100px): the rail is the default; this remembers an explicit "expanded" choice.
const RAIL_OPEN_KEY = 'akademik-not:sidebar-rail-open'

function readFlag(key: string): boolean {
  try {
    return localStorage.getItem(key) === '1'
  } catch {
    return false
  }
}

function writeFlag(key: string, on: boolean) {
  try {
    localStorage.setItem(key, on ? '1' : '0')
  } catch {
    /* ignore */
  }
}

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
  const [wideCollapsed, setWideCollapsed] = useState(() => readFlag(COLLAPSED_KEY))
  const [railOpen, setRailOpen] = useState(() => readFlag(RAIL_OPEN_KEY))
  const mode = useViewportMode()
  const { pathname } = useLocation()
  const menuBtn = useRef<HTMLButtonElement>(null)
  const sidebarRef = useRef<HTMLElement>(null)
  const mainRef = useRef<HTMLElement>(null)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const togglePalette = useCallback(() => setPaletteOpen((o) => !o), [])
  const openHelp = useCallback(() => setHelpOpen(true), [])
  usePaletteHotkey(togglePalette)
  useQuickSwitch(openHelp)
  useTrackLastOpened()
  useEditorShortcutShield()
  useStartupTasks()
  useMainScroll(mainRef)

  const title = pageTitle(pathname)
  useEffect(() => {
    document.title = title === 'Akademik Not' ? title : `${title} · Akademik Not`
  }, [title])

  const collapsed = mode === 'wide' ? wideCollapsed : mode === 'mid' ? !railOpen : false
  // Expanded sidebar floats over the content in the tablet range (no layout jump).
  const overlay = mode === 'mid' && railOpen
  const drawerOpen = drawer && mode === 'narrow'

  const toggleCollapsed = useCallback(() => {
    if (mode === 'wide') {
      setWideCollapsed((c) => {
        writeFlag(COLLAPSED_KEY, !c)
        return !c
      })
    } else {
      setRailOpen((o) => {
        writeFlag(RAIL_OPEN_KEY, !o)
        return !o
      })
    }
  }, [mode])

  const closeDrawer = useCallback(() => {
    setDrawer(false)
    menuBtn.current?.focus()
  }, [])

  // Esc closes the drawer; focus moves into it when it opens.
  useEffect(() => {
    if (!drawerOpen) return
    sidebarRef.current?.querySelector<HTMLElement>('a, button')?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeDrawer()
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [drawerOpen, closeDrawer])

  return (
    <div className={styles.shell} data-collapsed={collapsed} data-drawer={drawerOpen} data-mode={mode} data-overlay={overlay}>
      <a href="#main" className={styles.skip}>
        İçeriğe geç
      </a>
      <aside
        ref={sidebarRef}
        className={styles.sidebar}
        onClick={(e) => {
          // Close the mobile drawer after choosing a destination.
          if (!(e.target as HTMLElement).closest('a, [data-quick]')) return
          if (drawerOpen) setDrawer(false)
          else if (overlay) toggleCollapsed()
        }}
      >
        <Sidebar collapsed={collapsed} onToggleCollapsed={toggleCollapsed} onCloseDrawer={drawerOpen ? closeDrawer : undefined} />
      </aside>
      {drawerOpen && <div className={styles.backdrop} onClick={closeDrawer} aria-hidden="true" />}
      {overlay && <div className={styles.backdrop} onClick={toggleCollapsed} aria-hidden="true" />}
      <div className={styles.column}>
        <header className={styles.topbar}>
          <IconButton
            ref={menuBtn}
            label="Menüyü aç"
            icon={<MenuIcon size={22} />}
            aria-expanded={drawerOpen}
            onClick={() => setDrawer(true)}
          />
          <strong className={styles.title}>{title}</strong>
          <IconButton label="Ara" icon={<SearchIcon size={20} />} onClick={() => setPaletteOpen(true)} />
        </header>
        <main ref={mainRef} id="main" className={styles.main} tabIndex={-1} inert={drawerOpen || overlay || undefined}>
          {/* Keyed by path: a crashed page recovers when the user navigates elsewhere. */}
          <ErrorBoundary key={pathname} inline>
            <Outlet />
          </ErrorBoundary>
        </main>
      </div>
      <PaletteButton onClick={() => setPaletteOpen(true)} />
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
      <ShortcutsDialog open={helpOpen} onClose={() => setHelpOpen(false)} />
      <UpdatePrompt />
    </div>
  )
}
