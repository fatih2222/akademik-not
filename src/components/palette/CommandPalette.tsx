import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useCollections } from '../../data'
import { foldTurkish, getSearchIndex } from '../../features/search'
import { composeOptionsForPath, useNoteComposer } from '../compose'
import { SourceFormDialog } from '../library/SourceFormDialog'
import { usePreferences } from '../preferences'
import {
  Dialog,
  DownloadIcon,
  FileTextIcon,
  HomeIcon,
  Icon,
  Kbd,
  LibraryIcon,
  MoonIcon,
  NotesIcon,
  PlusIcon,
  SearchIcon,
  SettingsIcon,
  ShelfIcon,
  SunIcon,
  TrashIcon,
  type LucideIcon,
  useToast,
} from '../ui'
import { pushRecent, readLastOpened, readRecents } from './lastOpened'
import styles from './palette.module.css'

interface Item {
  id: string
  group: string
  label: string
  hint?: string
  keywords?: string
  to?: string
  run?: () => void
}

const HIT_HINT = { note: 'Not', source: 'Kaynak', pdf: 'PDF' } as const

const ICON_BY_ID: Record<string, LucideIcon> = {
  'c-note': PlusIcon,
  'c-book': LibraryIcon,
  'c-theme-light': SunIcon,
  'c-theme-sepia': SunIcon,
  'c-theme-dark': MoonIcon,
  'c-backup': DownloadIcon,
  'c-pdf': FileTextIcon,
  'g-home': HomeIcon,
  'g-lib': LibraryIcon,
  'g-notes': NotesIcon,
  'g-shelves': ShelfIcon,
  'g-trash': TrashIcon,
  'g-settings': SettingsIcon,
  all: SearchIcon,
}

/** A Spotlight-style leading glyph: fixed per command, by kind for search hits and recents. */
function itemIcon(it: Item): LucideIcon {
  const fixed = ICON_BY_ID[it.id]
  if (fixed) return fixed
  if (it.id.startsWith('s-')) return ShelfIcon
  if (it.hint === 'Kaynak') return LibraryIcon
  if (it.hint === 'PDF') return FileTextIcon
  return NotesIcon
}

const fold = (s: string) => foldTurkish(s)

export function PaletteButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className={styles.fab} onClick={onClick} aria-label="Komut paleti ve arama">
      <SearchIcon size={16} aria-hidden="true" />
      <span>Ara</span>
      <Kbd>Ctrl K</Kbd>
    </button>
  )
}

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const composer = useNoteComposer()
  const toast = useToast()
  const { setTheme } = usePreferences()
  const [addSource, setAddSource] = useState(false)
  const shelves = useCollections()
  const index = getSearchIndex()
  useSyncExternalStore(index.subscribe, index.getVersion)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const listRef = useRef<HTMLUListElement>(null)
  // Stay mounted for a short exit animation; "shown" follows "open" in the same render (focus needs the panel).
  const [shown, setShown] = useState(open)
  if (open && !shown) setShown(true)
  const rendered = open || shown
  const closing = !open && shown
  useEffect(() => {
    if (open || !shown) return
    const done = () => {
      setShown(false)
      setQuery('')
    }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      done()
      return
    }
    const t = window.setTimeout(done, 180)
    return () => window.clearTimeout(t)
  }, [open, shown])
  useEffect(() => {
    if (open) void index.start()
  }, [open, index])

  const items = useMemo<Item[]>(() => {
    if (!rendered) return []
    const go = (to: string) => ({ to })
    const last = readLastOpened()
    const commands: Item[] = [
      { id: 'c-note', group: 'Komutlar', label: 'Yeni not', keywords: 'ekle olustur not', run: () => composer.open(composeOptionsForPath(pathname)) },
      { id: 'c-book', group: 'Komutlar', label: 'Kitap ekle', keywords: 'kaynak yeni', run: () => setAddSource(true) },
      ...(['light', 'sepia', 'dark'] as const).map((t, i) => ({
        id: `c-theme-${t}`,
        group: 'Komutlar',
        label: `Tema: ${['Açık', 'Sepya', 'Koyu'][i]}`,
        keywords: 'gorunum renk',
        run: () => {
          setTheme(t)
          toast.success('Tema değişti')
        },
      })),
      { id: 'c-backup', group: 'Komutlar', label: 'Yedekle', keywords: 'yedek indir disa aktar', ...go('/settings') },
      ...(last.pdf
        ? [{ id: 'c-pdf', group: 'Komutlar', label: "Son PDF'e dön", ...go(`/pdf/${last.pdf.fileId}?page=${last.pdf.page}`) }]
        : []),
      { id: 'g-home', group: 'Git', label: 'Ana Sayfa', hint: 'G H', ...go('/') },
      { id: 'g-lib', group: 'Git', label: 'Kitaplık', hint: 'G K', ...go('/sources') },
      { id: 'g-notes', group: 'Git', label: 'Tüm Notlar', hint: 'G N', ...go('/notes') },
      { id: 'g-shelves', group: 'Git', label: 'Raflar', ...go('/collections') },
      { id: 'g-trash', group: 'Git', label: 'Çöp Kutusu', ...go('/trash') },
      { id: 'g-settings', group: 'Git', label: 'Ayarlar', hint: 'G A', ...go('/settings') },
    ]
    const q = fold(query.trim())
    if (!q) {
      const recents = readRecents().map((r, i) => ({ id: `r-${i}`, group: 'Son kullanılanlar', label: r.label, hint: r.hint, to: r.to }))
      return [...recents, ...commands.filter((c) => c.group === 'Komutlar')]
    }
    const match = (s: string) => fold(s).includes(q)
    const out: Item[] = commands.filter((c) => match(`${c.label} ${c.keywords ?? ''}`))
    for (const s of shelves ?? []) if (match(s.name)) out.push({ id: `s-${s.id}`, group: 'Raflar', label: s.name, to: `/collections/${s.id}` })
    try {
      let pdfs = 0
      for (const h of index.search({ query }).hits) {
        if (h.type === 'pdf' && pdfs++ >= 3) continue
        out.push({ id: `h-${h.key}`, group: 'Sonuçlar', label: h.title || '(başlıksız)', hint: HIT_HINT[h.type], to: h.link })
        if (out.length > 24) break
      }
    } catch {
      /* index still building */
    }
    out.push({ id: 'all', group: 'Sonuçlar', label: 'Tüm sonuçları gör', hint: query.trim(), to: `/search?q=${encodeURIComponent(query.trim())}` })
    return out
    // index.getVersion() changes when the index updates
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rendered, query, shelves, index.getVersion(), composer, pathname, setTheme, toast])

  const current = Math.min(active, Math.max(0, items.length - 1))
  useEffect(() => {
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: 'nearest' })
  }, [current, items])

  function choose(item: Item | undefined) {
    if (!item) return
    onClose()
    if (item.to) {
      if (item.group === 'Sonuçlar' || item.group === 'Raflar')
        pushRecent({ label: item.label, to: item.to, hint: item.hint })
      navigate(item.to)
    } else item.run?.()
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Escape') {
      e.preventDefault()
      onClose()
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const d = e.key === 'ArrowDown' ? 1 : -1
      setActive((current + d + items.length) % Math.max(1, items.length))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      choose(items[current])
    } else if (e.key === 'Tab') e.preventDefault()
  }

  return (
    <>
      {rendered && (
        <div
          className={styles.overlay}
          data-closing={closing || undefined}
          onMouseDown={(e) => e.target === e.currentTarget && onClose()}
        >
          <div
            className={styles.panel}
            data-closing={closing || undefined}
            role="dialog"
            aria-modal="true"
            aria-label="Komut paleti"
            onAnimationEnd={(e) => {
              if (closing && e.target === e.currentTarget) {
                setShown(false)
                setQuery('')
              }
            }}
            onKeyDown={onKeyDown}
          >
            <div className={styles.field}>
            <SearchIcon size={22} strokeWidth={2} className={styles.fieldIcon} aria-hidden="true" />
            <input
              autoFocus
              className={styles.input}
              role="combobox"
              aria-expanded="true"
              aria-controls="palette-list"
              aria-activedescendant={items[current] ? `pal-${items[current].id}` : undefined}
              placeholder="Not, kitap ara ya da komut yaz…"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setActive(0)
              }}
            />
            <span className={styles.esc} aria-hidden="true"><Kbd>Esc</Kbd></span>
            </div>
            <ul id="palette-list" role="listbox" className={styles.list} ref={listRef}>
              {items.length === 0 && <li className={styles.empty}>Sonuç yok</li>}
              {items.map((it, i) => (
                <li key={it.id} role="presentation">
                  {(i === 0 || items[i - 1].group !== it.group) && <div className={styles.group}>{it.group}</div>}
                  <button
                    type="button"
                    tabIndex={-1}
                    id={`pal-${it.id}`}
                    role="option"
                    aria-selected={i === current}
                    className={styles.item}
                    onMouseMove={() => setActive(i)}
                    onClick={() => choose(it)}
                  >
                    <span className={styles.glyph} aria-hidden="true">
                      <Icon icon={itemIcon(it)} size={16} />
                    </span>
                    <span className={styles.label}>{it.label}</span>
                    {it.hint && <span className={styles.hint}>{it.hint}</span>}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
      <SourceFormDialog open={addSource} onClose={() => setAddSource(false)} onSaved={(s) => navigate(`/sources/${s.id}`)} />
    </>
  )
}

const SHORTCUTS: Array<[string, string]> = [
  ['Ctrl K', 'Komut paleti / arama'],
  ['G sonra H', 'Ana Sayfa'],
  ['G sonra K', 'Kitaplık'],
  ['G sonra N', 'Tüm Notlar'],
  ['G sonra A', 'Ayarlar'],
  ['Ctrl Enter', 'Yeni not penceresinde kaydet'],
  ['Ctrl Alt N', 'Açık notun altına alt not ekle'],
  ['Ctrl Alt Shift N', 'Aynı üst notun altına kardeş not ekle'],
  ['?', 'Bu liste'],
]

export function ShortcutsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} title="Klavye kısayolları" size="sm">
      <dl className={styles.help}>
        {SHORTCUTS.map(([k, d]) => (
          <div key={k} style={{ display: 'contents' }}>
            <dt>
              {k.split(' ').map((part, i) =>
                part === 'sonra' ? (
                  <span key={i} className={styles.then}>
                    sonra
                  </span>
                ) : (
                  <Kbd key={i}>{part}</Kbd>
                ),
              )}
            </dt>
            <dd>{d}</dd>
          </div>
        ))}
      </dl>
    </Dialog>
  )
}
