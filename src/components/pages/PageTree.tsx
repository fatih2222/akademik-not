import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import {
  createPage,
  pageLabel,
  placeNote,
  placeNoteInBook,
  useLibraryTree,
  type LibraryBook,
  type LibraryTree,
  type PageNode,
} from '../../data'
import { useNoteComposer } from '../compose'
import { ChevronRightIcon, FileTextIcon, MoreIcon, PlusIcon, cx, useToast } from '../ui'
import { DragGhost } from './DragGhost'
import { useRowMenu } from './useRowMenu'
import { useTreeDrag } from './useTreeDrag'
import styles from './PageTree.module.css'

type Dnd = ReturnType<typeof useTreeDrag>

const OPEN_KEY = 'akademik-not:sidebar-tree-open'
const SCOPE = 'sidebar'
const BOOKS_GROUP = 'g:books'
const NOTES_GROUP = 'g:notes'
const bookKey = (id: string) => `book:${id}`
const NOTES_DROP_ID = 'group:notes'

function readOpen(): Set<string> {
  try {
    const raw = localStorage.getItem(OPEN_KEY)
    if (raw === null) return new Set([BOOKS_GROUP, NOTES_GROUP])
    return new Set(JSON.parse(raw) as string[])
  } catch {
    return new Set([BOOKS_GROUP, NOTES_GROUP])
  }
}

function writeOpen(ids: Set<string>) {
  try {
    localStorage.setItem(OPEN_KEY, JSON.stringify([...ids].slice(-400)))
  } catch {
    /* storage unavailable */
  }
}

/**
 * Creates an empty page (optionally under a parent) and opens it. A sub-page inherits the parent's
 * book (visible in its meta line). Untouched empty pages are discarded on leave.
 */
export function useCreatePage() {
  const navigate = useNavigate()
  const toast = useToast()
  return useCallback(
    async (parentId: string | null, init?: { title?: string }) => {
      try {
        // The inherited book shows in the note's meta line, so no extra notice is needed.
        const { note } = await createPage(parentId, init)
        navigate(`/notes/${note.id}`)
      } catch {
        toast.error('Sayfa oluşturulamadı.')
      }
    },
    [navigate, toast],
  )
}

/** Drop-only props for rows that are targets but cannot be dragged (books, the free-notes header). */
const dropOnly = (id: string) => ({ 'data-tree-row': id, 'data-tree-scope': SCOPE })

/** Sidebar tree: books with their notes, then free notes. */
export function PageTree() {
  const tree = useLibraryTree()
  const [open, setOpen] = useState(readOpen)
  const createFree = useCreatePage()
  const composer = useNoteComposer()
  const toast = useToast()
  const { pathname } = useLocation()
  const rootRef = useRef<HTMLDivElement>(null)
  const note = /^\/notes\/([^/]+)$/.exec(pathname)?.[1]
  const currentNoteId = note ? decodeURIComponent(note) : undefined
  const currentBookId = /^\/sources\/([^/]+)$/.exec(pathname)?.[1]

  const expand = useCallback((...keys: string[]) => {
    setOpen((prev) => {
      if (keys.every((k) => prev.has(k))) return prev
      const next = new Set(prev)
      keys.forEach((k) => next.add(k))
      writeOpen(next)
      return next
    })
  }, [])

  // Reveal the open note (its ancestors, its book and group) or the open book.
  useEffect(() => {
    if (!tree) return
    if (currentNoteId) {
      let node = tree.byId.get(currentNoteId)
      if (!node) return
      const keys: string[] = []
      for (let guard = 0; node.parentId && tree.byId.has(node.parentId) && guard < 50; guard++) {
        keys.push(node.parentId)
        node = tree.byId.get(node.parentId)!
      }
      if (node.sourceId && tree.books.some((b) => b.id === node.sourceId)) keys.push(BOOKS_GROUP, bookKey(node.sourceId))
      else keys.push(NOTES_GROUP)
      expand(...keys) // eslint-disable-line react-hooks/set-state-in-effect -- reveal follows navigation
    } else if (currentBookId) expand(BOOKS_GROUP)
  }, [tree, currentNoteId, currentBookId, expand])

  // Keep the current row visible (once per navigation, after it has been revealed).
  const scrolledFor = useRef<string | undefined>(undefined)
  useEffect(() => {
    const key = currentNoteId ?? currentBookId
    if (!tree || !key || scrolledFor.current === key) return
    const raf = requestAnimationFrame(() => {
      const el = rootRef.current?.querySelector<HTMLElement>('a[aria-current="page"]')
      if (!el) return
      scrolledFor.current = key
      el.scrollIntoView({ block: 'nearest' })
    })
    return () => cancelAnimationFrame(raf)
  }, [tree, open, currentNoteId, currentBookId])

  const toggle = useCallback((key: string) => {
    setOpen((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      writeOpen(next)
      return next
    })
  }, [])

  const addChild = (id: string) => {
    expand(id)
    void createFree(id)
  }
  const addToBook = (id: string) => {
    expand(BOOKS_GROUP, bookKey(id))
    composer.open({ sourceId: id })
  }

  const bookIds = useMemo(() => new Set(tree?.books.map((b) => b.id)), [tree])

  const rowMenu = useRowMenu({ onAddSub: addChild })
  const dnd = useTreeDrag({
    scope: SCOPE,
    reorder: true,
    onLongPress: (id, x, y) => {
      if (!id.startsWith('book:') && id !== NOTES_DROP_ID) rowMenu.open(id, x, y)
    },
    onDrop: (id, t) => {
      if (!tree || t.kind === 'root') return
      void (async () => {
        try {
          if (t.id.startsWith('book:')) {
            await placeNoteInBook(id, t.id.slice(5))
            expand(BOOKS_GROUP, t.id)
          } else if (t.id === NOTES_DROP_ID) {
            await placeNoteInBook(id, null)
            expand(NOTES_GROUP)
          } else if (t.kind === 'inside') {
            await placeNote(id, { parentId: t.id })
            expand(t.id)
          } else {
            const anchor = tree.byId.get(t.id)
            const topLevel = !!anchor && !(anchor.parentId && tree.byId.has(anchor.parentId))
            const place = t.kind === 'before' ? { before: t.id } : { after: t.id }
            // Next to a top-level note the dragged note joins that note's book (or the free notes).
            if (topLevel) await placeNoteInBook(id, anchor.sourceId && bookIds.has(anchor.sourceId) ? anchor.sourceId : null, place)
            else await placeNote(id, place)
          }
          toast.success('Taşındı')
        } catch (err) {
          toast.error(err instanceof Error && err.message === 'cycle' ? 'Bir sayfa kendi alt sayfasının içine taşınamaz.' : 'Taşınamadı.')
        }
      })()
    },
  })

  const booksOpen = open.has(BOOKS_GROUP)
  const notesOpen = open.has(NOTES_GROUP)

  return (
    <RowMenuContext.Provider value={rowMenu.open}>
    <div className={styles.root} ref={rootRef}>
      <div className={styles.head}>
        <button type="button" className={styles.groupToggle} aria-expanded={booksOpen} onClick={() => toggle(BOOKS_GROUP)}>
          <span className={styles.heading}>Kitaplar</span>
          <ChevronRightIcon size={14} strokeWidth={2.5} className={cx(styles.chev, styles.headChev, booksOpen && styles.chevOpen)} aria-hidden="true" />
        </button>
      </div>
      {booksOpen &&
        (tree === undefined ? null : tree.books.length === 0 ? (
          <p className={styles.hint}>Henüz kitap yok. Kitaplık’tan ekleyebilirsiniz.</p>
        ) : (
          <ul className={styles.list} role="tree" aria-label="Kitaplar">
            {tree.books.map((b) => (
              <BookRow key={b.id} book={b} tree={tree} open={open} onToggle={toggle} onAddNote={addToBook} onAdd={addChild} dnd={dnd} />
            ))}
          </ul>
        ))}

      <div className={cx(styles.head, styles.notesHead, dnd.dropAt(NOTES_DROP_ID) && styles.dropInside)} {...dropOnly(NOTES_DROP_ID)}>
        <button type="button" className={styles.groupToggle} aria-expanded={notesOpen} onClick={() => toggle(NOTES_GROUP)}>
          <span className={styles.heading}>Genel notlar</span>
          <ChevronRightIcon size={14} strokeWidth={2.5} className={cx(styles.chev, styles.headChev, notesOpen && styles.chevOpen)} aria-hidden="true" />
        </button>
        <button type="button" data-quick="" className={styles.headAdd} onClick={() => void createFree(null)} aria-label="Yeni sayfa" title="Yeni sayfa">
          <PlusIcon size={17} strokeWidth={2.25} aria-hidden="true" />
        </button>
      </div>
      {notesOpen &&
        (tree === undefined ? null : tree.freeRoots.length === 0 ? (
          <p className={styles.hint}>Bir kitaba bağlı olmayan notlarınız burada görünür.</p>
        ) : (
          <ul className={styles.list} role="tree" aria-label="Sayfalar">
            {tree.freeRoots.map((n) => (
              <TreeRow key={n.id} node={n} tree={tree} branch={false} open={open} onToggle={toggle} onAdd={addChild} dnd={dnd} />
            ))}
          </ul>
        ))}
      <DragGhost drag={dnd.drag} />
      {rowMenu.element}
    </div>
    </RowMenuContext.Provider>
  )
}

function BookRow({
  book,
  tree,
  open,
  onToggle,
  onAddNote,
  onAdd,
  dnd,
}: {
  book: LibraryBook
  tree: LibraryTree
  open: Set<string>
  onToggle: (key: string) => void
  onAddNote: (id: string) => void
  onAdd: (id: string) => void
  dnd: Dnd
}) {
  const key = bookKey(book.id)
  const roots = tree.bookRoots.get(book.id)
  const hasNotes = !!roots?.length
  const expanded = hasNotes && open.has(key)
  return (
    <li role="treeitem" aria-expanded={hasNotes ? expanded : undefined} aria-selected={false}>
      <div className={cx(styles.row, dnd.dropAt(key) && styles.dropInside)} {...dropOnly(key)}>
        {hasNotes ? (
          <button type="button" className={styles.twist} onClick={() => onToggle(key)} aria-label={expanded ? 'Daralt' : 'Genişlet'}>
            <ChevronRightIcon size={15} className={cx(styles.chev, expanded && styles.chevOpen)} aria-hidden="true" />
          </button>
        ) : (
          <span className={styles.twist} aria-hidden="true" />
        )}
        <NavLink to={`/sources/${book.id}`} title={book.title} className={({ isActive }) => cx(styles.link, isActive && styles.active)}>
          <span className={styles.dot} style={{ background: book.color }} aria-hidden="true" />
          <span className={styles.label}>{book.title}</span>
        </NavLink>
        <button type="button" data-quick="" className={styles.add} onClick={() => onAddNote(book.id)} aria-label={`“${book.title}” içine not ekle`} title="Kitaba not ekle">
          <PlusIcon size={15} aria-hidden="true" />
        </button>
      </div>
      {expanded && roots && (
        <ul role="group" className={cx(styles.list, styles.group)}>
          {roots.map((n) => (
            <TreeRow key={n.id} node={n} tree={tree} branch open={open} onToggle={onToggle} onAdd={onAdd} dnd={dnd} />
          ))}
        </ul>
      )}
    </li>
  )
}

/** Opens the row menu of a note row at a screen position (right-click, keyboard, the "⋯" button). */
const RowMenuContext = createContext<(id: string, x: number, y: number) => void>(() => {})

function TreeRow({
  node,
  tree,
  branch,
  open,
  onToggle,
  onAdd,
  dnd,
}: {
  node: PageNode
  tree: LibraryTree
  /** Hangs off a parent (book or note): draws the branch elbow. */
  branch: boolean
  open: Set<string>
  onToggle: (id: string) => void
  onAdd: (id: string) => void
  dnd: Dnd
}) {
  const kids = tree.children.get(node.id)
  const expanded = !!kids?.length && open.has(node.id)
  const drop = dnd.dropAt(node.id)
  const label = pageLabel(node)
  const openMenu = useContext(RowMenuContext)
  return (
    <li role="treeitem" aria-expanded={kids?.length ? expanded : undefined} aria-selected={false}>
      <div
        className={cx(styles.row, branch && styles.branchRow, dnd.isDragging(node.id) && styles.dragging, drop === 'inside' && styles.dropInside, drop === 'before' && styles.dropBefore, drop === 'after' && styles.dropAfter)}
        {...dnd.rowProps(node.id, label)}
        onContextMenu={(e) => {
          // A touch long-press already went through the drag hook (it prevents the native menu).
          if (e.defaultPrevented) return
          e.preventDefault()
          openMenu(node.id, e.clientX, e.clientY)
        }}
        onKeyDown={(e) => {
          if (e.key !== 'ContextMenu' && !(e.key === 'F10' && e.shiftKey)) return
          e.preventDefault()
          const r = (e.target as HTMLElement).getBoundingClientRect()
          openMenu(node.id, r.left + 24, r.bottom)
        }}
      >
        {kids?.length ? (
          <button type="button" className={styles.twist} onClick={() => onToggle(node.id)} aria-label={expanded ? 'Daralt' : 'Genişlet'}>
            <ChevronRightIcon size={15} className={cx(styles.chev, expanded && styles.chevOpen)} aria-hidden="true" />
          </button>
        ) : (
          <span className={styles.twist} aria-hidden="true">
            <FileTextIcon size={14} className={styles.leafIcon} />
          </span>
        )}
        <NavLink to={`/notes/${node.id}`} title={label} className={({ isActive }) => cx(styles.link, isActive && styles.active)}>
          <span className={styles.label}>{label}</span>
          {kids?.length && !expanded ? <span className={styles.count}>{kids.length}</span> : null}
        </NavLink>
        <button type="button" data-quick="" className={styles.add} onClick={() => onAdd(node.id)} aria-label={`“${label}” içine alt sayfa ekle`} title="Alt sayfa ekle">
          <PlusIcon size={15} aria-hidden="true" />
        </button>
        <button
          type="button"
          data-quick=""
          className={cx(styles.add, styles.more)}
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect()
            openMenu(node.id, r.left, r.bottom + 4)
          }}
          aria-label={`“${label}” menüsü`}
          title="Daha fazla"
          aria-haspopup="menu"
        >
          <MoreIcon size={15} aria-hidden="true" />
        </button>
      </div>
      {expanded && kids && (
        <ul role="group" className={cx(styles.list, styles.group)}>
          {kids.map((k) => (
            <TreeRow key={k.id} node={k} tree={tree} branch open={open} onToggle={onToggle} onAdd={onAdd} dnd={dnd} />
          ))}
        </ul>
      )}
    </li>
  )
}
