import { useState, type ReactNode } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import { createNote } from '../data'
import { ThemeSwitcher } from './preferences'
import {
  Badge,
  Button,
  ChevronDownIcon,
  CloseIcon,
  HomeIcon,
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
import styles from './Sidebar.module.css'

interface SidebarProps {
  /** Desktop icon-rail mode (ignored in the mobile drawer). */
  collapsed: boolean
  onToggleCollapsed: () => void
  /** Provided when rendered inside the mobile drawer. */
  onCloseDrawer?: () => void
}

const TAGS_PREVIEW = 12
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
  const navigate = useNavigate()
  const [tagsOpen, setTagsOpen] = useState(true)
  const [allTags, setAllTags] = useState(false)

  async function quickNote() {
    const note = await createNote({ kind: 'free' })
    navigate(`/notes/${note.id}`)
  }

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
            <IconButton label="Hızlı not" icon={<PlusIcon size={20} />} variant="primary" onClick={quickNote} data-quick="" />
          ) : (
            <Button variant="primary" icon={<PlusIcon size={18} />} block onClick={quickNote} data-quick="" className={styles.quickBtn}>
              <span className={styles.label}>Hızlı not</span>
            </Button>
          )}
        </div>

        <div className={styles.group}>
          <div className={cx(styles.heading, styles.label)}>Kütüphane</div>
          <NavItem to="/" end icon={HomeIcon} label="Ana Sayfa" collapsed={collapsed} />
          <NavItem to="/sources" icon={LibraryIcon} label="Kitaplık" count={counts.sources} collapsed={collapsed} />
          <NavItem to="/notes" icon={NotesIcon} label="Tüm Notlar" count={counts.notes} collapsed={collapsed} />
          <NavItem to="/collections" icon={ShelfIcon} label="Raflar" count={counts.collections} collapsed={collapsed} />
        </div>

        <div className={cx(styles.group, styles.tagGroup)}>
          <button
            type="button"
            className={cx(styles.heading, styles.headingBtn, styles.label)}
            aria-expanded={tagsOpen}
            onClick={() => setTagsOpen((o) => !o)}
          >
            <span>Etiketler</span>
            {tags && tags.length > 0 && <span className={styles.headingCount}>{tags.length}</span>}
            <ChevronDownIcon size={14} className={cx(styles.chev, !tagsOpen && styles.chevClosed)} aria-hidden="true" />
          </button>
          {collapsed && (
            <span className={styles.railTagIcon} title="Etiketler">
              <TagIcon size={19} aria-hidden="true" />
            </span>
          )}
          {tagsOpen && (
            <div className={styles.label}>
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

        <div className={styles.group}>
          <div className={cx(styles.heading, styles.label)}>Araçlar</div>
          <NavItem to="/search" icon={SearchIcon} label="Ara" hint={<Kbd>{IS_APPLE ? '⌘ K' : 'Ctrl K'}</Kbd>} collapsed={collapsed} />
          <NavItem to="/trash" icon={TrashIcon} label="Çöp Kutusu" count={counts.trash} collapsed={collapsed} />
          <NavItem to="/settings" icon={SettingsIcon} label="Ayarlar" collapsed={collapsed} />
        </div>
      </nav>

      <div className={styles.footer}>
        <div className={styles.footerFull}>
          <ThemeSwitcher />
        </div>
        <div className={styles.footerRail}>
          <ThemeSwitcher compact />
        </div>
      </div>
    </div>
  )
}
