import { useCallback, useEffect, useRef, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { CommandPalette, ShortcutsDialog, usePaletteHotkey, useQuickSwitch, useTrackLastOpened } from './palette'
import { HomeIcon, Icon, IconButton, LibraryIcon, MenuIcon, NotesIcon, PlusIcon, SearchIcon, cx, type LucideIcon } from './ui'
import { composeOptionsForPath, useNoteComposer } from './compose'
import { Sidebar } from './Sidebar'
import { ErrorBoundary } from './shell/ErrorBoundary'
import { UpdatePrompt } from './shell/UpdatePrompt'
import { useViewportMode } from './shell/useViewportMode'
import { useEditorShortcutShield, useMainScroll, useStartupTasks } from './shell/useShell'
import styles from './Layout.module.css'

const COLLAPSED_KEY = 'akademik-not:sidebar-collapsed'
// Icon-rail mode (not enough room for the full sidebar): the rail is the default; this remembers an explicit "expanded" choice.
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
  ['/notes', 'Notlar'],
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
  if (/^\/notes\/./.test(pathname)) return 'Not'
  return TITLES.find(([p]) => pathname === p || pathname.startsWith(`${p}/`))?.[1] ?? 'Akademik Not'
}

export function Layout() {
  const [drawer, setDrawer] = useState(false)
  const [wideCollapsed, setWideCollapsed] = useState(() => readFlag(COLLAPSED_KEY))
  const [railOpen, setRailOpen] = useState(() => readFlag(RAIL_OPEN_KEY))
  const mode = useViewportMode()
  const { pathname, search } = useLocation()
  const navigate = useNavigate()
  const composer = useNoteComposer()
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

  // PWA shortcut "Yeni not" launches with ?yeni=1: open the composer once and clean the URL.
  useEffect(() => {
    const params = new URLSearchParams(search)
    if (!params.has('yeni')) return
    params.delete('yeni')
    const rest = params.toString()
    navigate({ pathname, search: rest ? `?${rest}` : '' }, { replace: true })
    composer.open(composeOptionsForPath(pathname))
  }, [search, pathname, navigate, composer])

  const title = pageTitle(pathname)
  // Reading/writing screens get the whole height on phones: no bottom bar.
  const focusRoute = /^\/(notes|pdf)\/./.test(pathname)
  // The PDF reader takes the whole screen on tablets and up; its own toolbar has the way back.
  const readerRoute = /^\/pdf\/./.test(pathname)
  useEffect(() => {
    document.title = title === 'Akademik Not' ? title : `${title} · Akademik Not`
  }, [title])

  const collapsed = mode === 'wide' ? wideCollapsed : mode === 'mid' ? !railOpen : false
  // Expanded sidebar floats over the content in rail mode (no layout jump); only when the user opens it.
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

  // Esc also closes the floating tablet sidebar; focus goes to its toggle.
  useEffect(() => {
    if (!overlay) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      toggleCollapsed()
      sidebarRef.current?.querySelector<HTMLElement>('button')?.focus()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [overlay, toggleCollapsed])

  return (
    <div className={styles.shell} data-bottombar={mode === 'narrow' && !focusRoute} data-collapsed={collapsed} data-drawer={drawerOpen} data-mode={mode} data-overlay={overlay} data-reader={readerRoute && mode !== 'narrow'}>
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
          {focusRoute && (
            <IconButton
              ref={menuBtn}
              label="Menüyü aç"
              icon={<MenuIcon size={22} />}
              aria-expanded={drawerOpen}
              onClick={() => setDrawer(true)}
            />
          )}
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
      {mode === 'narrow' && !focusRoute && <BottomNav onMenu={() => setDrawer(true)} menuOpen={drawerOpen} />}
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
      <ShortcutsDialog open={helpOpen} onClose={() => setHelpOpen(false)} />
      <UpdatePrompt />
    </div>
  )
}

function BottomItem({ to, icon, label, end }: { to: string; icon: LucideIcon; label: string; end?: boolean }) {
  return (
    <NavLink to={to} end={end} className={({ isActive }) => cx(styles.tab, isActive && styles.tabActive)}>
      <span className={styles.tabIcon}>
        <Icon icon={icon} size={21} />
      </span>
      <span>{label}</span>
    </NavLink>
  )
}

/** Phone / narrow portrait navigation: thumb-reachable tabs with the note button in the middle. */
function BottomNav({ onMenu, menuOpen }: { onMenu: () => void; menuOpen: boolean }) {
  const composer = useNoteComposer()
  const { pathname } = useLocation()
  return (
    <nav className={styles.bottombar} aria-label="Alt gezinti">
      <BottomItem to="/" end icon={HomeIcon} label="Ana Sayfa" />
      <BottomItem to="/sources" icon={LibraryIcon} label="Kitaplık" />
      <button type="button" className={styles.tabAdd} onClick={() => composer.open(composeOptionsForPath(pathname))} aria-label="Not ekle">
        <PlusIcon size={26} strokeWidth={2.25} aria-hidden="true" />
      </button>
      <BottomItem to="/notes" icon={NotesIcon} label="Notlar" />
      <button type="button" className={styles.tab} onClick={onMenu} aria-expanded={menuOpen} aria-label="Menü">
        <span className={styles.tabIcon}>
          <Icon icon={MenuIcon} size={21} />
        </span>
        <span>Menü</span>
      </button>
    </nav>
  )
}
