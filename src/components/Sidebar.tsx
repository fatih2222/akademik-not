import { useEffect, useRef, useState, type ReactNode } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { composeOptionsForPath, useNoteComposer } from './compose'
import {
  ChevronRightIcon,
  FileTextIcon,
  HomeIcon,
  CloseIcon,
  Icon,
  IconButton,
  Kbd,
  LibraryIcon,
  NotesIcon,
  PanelCloseIcon,
  PanelOpenIcon,
  PlusIcon,
  SearchIcon,
  SettingsIcon,
  ShelfIcon,
  TrashIcon,
  cx,
  type LucideIcon,
  AppLogo,
} from './ui'

import { useLibraryCounts } from './useCounts'
import { PageTree } from './pages'
import styles from './Sidebar.module.css'

interface SidebarProps {
  /** Desktop icon-rail mode (ignored in the mobile drawer). */
  collapsed: boolean
  onToggleCollapsed: () => void
  /** Provided when rendered inside the mobile drawer. */
  onCloseDrawer?: () => void
}

const MORE_KEY = 'sidebar-more-open'
const IS_APPLE = typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent)

function NavItem({
  to,
  icon,
  label,
  end,
  count,
  hint,
  collapsed,
}: {
  to: string
  icon: LucideIcon
  label: string
  end?: boolean
  count?: number
  hint?: ReactNode
  collapsed: boolean
}) {
  return (
    <NavLink
      to={to}
      end={end}
      title={collapsed ? label : undefined}
      className={({ isActive }) => cx(styles.link, isActive && styles.active)}
    >
      <Icon icon={icon} size={20} className={styles.linkIcon} />
      <span className={styles.label}>{label}</span>
      {hint && <span className={cx(styles.trail, styles.label)}>{hint}</span>}
      {count != null && count > 0 && <span className={styles.count}>{count}</span>}
    </NavLink>
  )
}

export function Sidebar({ collapsed, onToggleCollapsed, onCloseDrawer }: SidebarProps) {
  const counts = useLibraryCounts()
  const composer = useNoteComposer()
  const [moreOpen, setMoreOpen] = useState(() => {
    try {
      return localStorage.getItem(MORE_KEY) === '1'
    } catch {
      return false
    }
  })
  const { pathname } = useLocation()
  // Keep the active list page visible: Kitaplık / Tüm notlar / Raflar / Çöp live inside the foldable
  // section, so it opens by itself on those pages (not on a book or note), and can still be closed there.
  const onMoreRoute = /^\/(sources|notes|collections|trash)$/.test(pathname)
  const [dismissedOn, setDismissedOn] = useState<string | null>(null)
  const autoOpen = onMoreRoute && dismissedOn !== pathname
  const moreShown = moreOpen || autoOpen
  const toggleMore = () => {
    if (autoOpen && !moreOpen) {
      setDismissedOn(pathname)
      return
    }
    if (moreOpen && onMoreRoute) setDismissedOn(pathname)
    setMoreOpen((o) => {
      try {
        localStorage.setItem(MORE_KEY, o ? '0' : '1')
      } catch {
        /* storage unavailable */
      }
      return !o
    })
  }
  const quickNote = () => composer.open(composeOptionsForPath(pathname))
  const rail = collapsed && !onCloseDrawer
  const prevRail = useRef(rail)
  const [navAnim, setNavAnim] = useState<'expanding' | 'collapsing' | null>(null)

  useEffect(() => {
    if (prevRail.current === rail) return
    prevRail.current = rail
    setNavAnim(rail ? 'collapsing' : 'expanding')
  }, [rail])

  return (
    <div className={styles.root}>
      <div className={styles.head}>
        <NavLink to="/" className={styles.brand} aria-label="Şerh — Ana Sayfa">
          <AppLogo className={styles.logo} size={28} />
          <span className={cx(styles.brandText, styles.label)}>Şerh</span>
        </NavLink>
        <IconButton
          className={styles.railToggle}
          label={collapsed ? 'Kenar çubuğunu genişlet' : 'Kenar çubuğunu daralt'}
          icon={collapsed ? <PanelOpenIcon size={19} /> : <PanelCloseIcon size={19} />}
          size="sm"
          onClick={onToggleCollapsed}
        />
        {onCloseDrawer && (
          <IconButton
            className={styles.drawerClose}
            label="Menüyü kapat"
            icon={<CloseIcon size={18} />}
            size="sm"
            onClick={onCloseDrawer}
          />
        )}
      </div>

      <nav
        className={cx(
          styles.nav,
          navAnim === 'expanding' && styles.navExpanding,
          navAnim === 'collapsing' && styles.navCollapsing,
        )}
        aria-label="Ana gezinti"
        onAnimationEnd={(e) => {
          if (e.target === e.currentTarget) setNavAnim(null)
        }}
      >
        <div className={styles.quick}>
          {rail ? (
            <button type="button" className={styles.quickRail} onClick={quickNote} data-quick="" aria-label="Not ekle" title="Not ekle">
              <PlusIcon size={22} strokeWidth={2.25} aria-hidden="true" />
            </button>
          ) : (
            <button type="button" className={styles.quickBtn} onClick={quickNote} data-quick="">
              <PlusIcon size={18} strokeWidth={2.4} aria-hidden="true" />
              <span>Not ekle</span>
            </button>
          )}
        </div>

        <div className={styles.group}>
          <NavItem to="/" end icon={HomeIcon} label="Ana Sayfa" collapsed={collapsed} />
          <NavItem to="/search" icon={SearchIcon} label="Ara" hint={<span className={styles.kbdHint}><Kbd>{IS_APPLE ? '⌘ K' : 'Ctrl K'}</Kbd></span>} collapsed={collapsed} />
          <NavItem to="/settings" icon={SettingsIcon} label="Ayarlar" collapsed={collapsed} />
          {rail && (
            <button type="button" className={cx(styles.link, styles.linkBtn)} onClick={onToggleCollapsed} title="Kitaplar ve notlar: menüyü açar" aria-label="Kitaplar ve notlar">
              <Icon icon={FileTextIcon} size={20} className={styles.linkIcon} />
              <span className={styles.label}>Notlarım</span>
            </button>
          )}
        </div>

        {!collapsed && <PageTree />}

        <div className={styles.group}>
          <button
            type="button"
            className={cx(styles.heading, styles.headingBtn, styles.label)}
            aria-expanded={moreShown}
            onClick={toggleMore}
          >
            <span>Daha fazla</span>
            <ChevronRightIcon size={14} strokeWidth={2.5} className={cx(styles.chev, moreShown && styles.chevOpen)} aria-hidden="true" />
          </button>
          {(moreShown || collapsed) && (
            <div className={styles.reveal}>
              <NavItem to="/sources" icon={LibraryIcon} label="Kitaplık" count={counts.sources} collapsed={collapsed} />
              <NavItem to="/notes" icon={NotesIcon} label="Tüm notlar" count={counts.notes} collapsed={collapsed} />
              <NavItem to="/collections" icon={ShelfIcon} label="Raflar" count={counts.collections} collapsed={collapsed} />
              <NavItem to="/trash" icon={TrashIcon} label="Çöp Kutusu" count={counts.trash} collapsed={collapsed} />
            </div>
          )}
        </div>
      </nav>
    </div>
  )
}
