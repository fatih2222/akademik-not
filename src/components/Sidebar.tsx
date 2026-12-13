import { useState, type ReactNode } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { composeOptionsForPath, useNoteComposer } from './compose'
import {
  Badge,
  Button,
  ChevronDownIcon,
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
  TagIcon,
  TrashIcon,
  cx,
  type LucideIcon,
} from './ui'
import { BookOpenIcon } from './ui/icons'
import { useLibraryCounts, useTagGroups } from './useCounts'
import { PageTree } from './pages'
import styles from './Sidebar.module.css'

interface SidebarProps {
  /** Desktop icon-rail mode (ignored in the mobile drawer). */
  collapsed: boolean
  onToggleCollapsed: () => void
  /** Provided when rendered inside the mobile drawer. */
  onCloseDrawer?: () => void
}

const TAGS_PREVIEW = 12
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
      <Icon icon={icon} size={19} className={styles.linkIcon} />
      <span className={styles.label}>{label}</span>
      {hint && <span className={cx(styles.trail, styles.label)}>{hint}</span>}
      {count != null && count > 0 && (
        <Badge count size="sm" className={styles.countBadge}>
          {count}
        </Badge>
      )}
    </NavLink>
  )
}

export function Sidebar({ collapsed, onToggleCollapsed, onCloseDrawer }: SidebarProps) {
  const tags = useTagGroups()
  const counts = useLibraryCounts()
  const composer = useNoteComposer()
  const [moreOpen, setMoreOpen] = useState(() => {
    try {
      return localStorage.getItem(MORE_KEY) === '1'
    } catch {
      return false
    }
  })
  const toggleMore = () =>
    setMoreOpen((o) => {
      try {
        localStorage.setItem(MORE_KEY, o ? '0' : '1')
      } catch {
        /* storage unavailable */
      }
      return !o
    })
  const [allTags, setAllTags] = useState(false)

  const { pathname } = useLocation()
  const quickNote = () => composer.open(composeOptionsForPath(pathname))

  const shownTags = tags ? (allTags ? tags : tags.slice(0, TAGS_PREVIEW)) : []

  return (
    <div className={styles.root}>
      <div className={styles.head}>
        <NavLink to="/" className={styles.brand} aria-label="Akademik Not — Ana Sayfa">
          <span className={styles.logo}>
            <BookOpenIcon size={20} strokeWidth={2} aria-hidden="true" />
          </span>
          <span className={cx(styles.brandText, styles.label)}>Akademik Not</span>
        </NavLink>
        <IconButton
          className={styles.railToggle}
          label={collapsed ? 'Kenar çubuğunu genişlet' : 'Kenar çubuğunu daralt'}
          icon={collapsed ? <PanelOpenIcon size={18} /> : <PanelCloseIcon size={18} />}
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

      <nav className={styles.nav} aria-label="Ana gezinti">
        <div className={styles.quick}>
          {collapsed && !onCloseDrawer ? (
            <IconButton label="Not ekle" icon={<PlusIcon size={20} />} variant="primary" onClick={quickNote} data-quick="" />
          ) : (
            <Button variant="primary" icon={<PlusIcon size={18} />} block onClick={quickNote} data-quick="" className={styles.quickBtn}>
              <span className={styles.label}>Not</span>
            </Button>
          )}
        </div>

        <div className={styles.group}>
          <NavItem to="/" end icon={HomeIcon} label="Ana Sayfa" collapsed={collapsed} />
          <NavItem to="/search" icon={SearchIcon} label="Ara" hint={<span className={styles.kbdHint}><Kbd>{IS_APPLE ? '⌘ K' : 'Ctrl K'}</Kbd></span>} collapsed={collapsed} />
          <NavItem to="/settings" icon={SettingsIcon} label="Ayarlar" collapsed={collapsed} />
          {collapsed && !onCloseDrawer && (
            <button type="button" className={cx(styles.link, styles.linkBtn)} onClick={onToggleCollapsed} title="Kitaplar ve notlar: menüyü açar" aria-label="Kitaplar ve notlar">
              <Icon icon={FileTextIcon} size={19} className={styles.linkIcon} />
              <span className={styles.label}>Notlarım</span>
            </button>
          )}
        </div>

        {!collapsed && <PageTree />}

        <div className={cx(styles.group, styles.tagGroup)}>
          <button
            type="button"
            className={cx(styles.heading, styles.headingBtn, styles.label)}
            aria-expanded={moreOpen}
            onClick={toggleMore}
          >
            <span>Daha fazla</span>
            <ChevronDownIcon size={14} className={cx(styles.chev, !moreOpen && styles.chevClosed)} aria-hidden="true" />
          </button>
          {(moreOpen || collapsed) && (
            <>
              <NavItem to="/sources" icon={LibraryIcon} label="Kitaplık" count={counts.sources} collapsed={collapsed} />
              <NavItem to="/notes" icon={NotesIcon} label="Tüm notlar" count={counts.notes} collapsed={collapsed} />
              <NavItem to="/collections" icon={ShelfIcon} label="Raflar" count={counts.collections} collapsed={collapsed} />
            </>
          )}
          {(moreOpen || collapsed) && (
            <NavItem to="/trash" icon={TrashIcon} label="Çöp Kutusu" count={counts.trash} collapsed={collapsed} />
          )}
          {moreOpen && (
            <div className={styles.label}>
              <div className={styles.moreSub}>
                <TagIcon size={14} aria-hidden="true" /> Etiketler
              </div>
              {tags === undefined ? null : tags.length === 0 ? (
                <div className={styles.empty}>Henüz etiket yok</div>
              ) : (
                <ul className={styles.tags}>
                  {shownTags.map(({ tag, count }) => (
                    <li key={tag}>
                      <NavLink
                        to={`/tags/${encodeURIComponent(tag)}`}
                        className={({ isActive }) => cx(styles.link, styles.tagLink, isActive && styles.active)}
                      >
                        <span className={styles.hash}>#</span>
                        <span className={styles.tagName}>{tag}</span>
                        <span className={styles.tagCount}>{count}</span>
                      </NavLink>
                    </li>
                  ))}
                </ul>
              )}
              {tags && tags.length > TAGS_PREVIEW && (
                <button type="button" className={styles.more} onClick={() => setAllTags((v) => !v)}>
                  {allTags ? 'Daha az göster' : `Tümünü göster (${tags.length})`}
                </button>
              )}
            </div>
          )}
        </div>
      </nav>
    </div>
  )
}
