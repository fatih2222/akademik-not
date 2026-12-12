import { useCallback, useEffect, useState } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import { createPage, pageLabel, placeNote, usePageTree, type PageNode, type PageTree as Tree } from '../../data'
import { ChevronRightIcon, FileTextIcon, PlusIcon, cx, useToast } from '../ui'
import { DragGhost } from './DragGhost'
import { useRowMenu } from './useRowMenu'
import { useTreeDrag } from './useTreeDrag'
import styles from './PageTree.module.css'

type Dnd = ReturnType<typeof useTreeDrag>

const OPEN_KEY = 'akademik-not:page-tree-open'

function readOpen(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(OPEN_KEY) ?? '[]') as string[])
  } catch {
    return new Set()
  }
}

function writeOpen(ids: Set<string>) {
  try {
    localStorage.setItem(OPEN_KEY, JSON.stringify([...ids].slice(-300)))
  } catch {
    /* storage unavailable */
  }
}

/**
 * Creates an empty page (optionally under a parent) and opens it. A sub-page inherits the parent's
 * book (the toast says so). Untouched empty pages are discarded on leave.
 */
export function useCreatePage() {
  const navigate = useNavigate()
  const toast = useToast()
  return useCallback(
    async (parentId: string | null, init?: { title?: string }) => {
      try {
        const { note, inheritedSourceId } = await createPage(parentId, init)
        navigate(`/notes/${note.id}`)
        if (inheritedSourceId) {
          toast.info('Kaynak üst nottan alındı. Başlığın altındaki kaynak alanından değiştirebilirsin.')
        }
      } catch {
        toast.error('Sayfa oluşturulamadı.')
      }
    },
    [navigate, toast],
  )
}

/** Sidebar "Sayfalar": the Notion-like tree of notes and their sub-pages. */
export function PageTree() {
  const tree = usePageTree()
  const [open, setOpen] = useState(readOpen)
  const createPage = useCreatePage()
  const { pathname } = useLocation()
  const currentId = /^\/notes\/([^/]+)$/.exec(pathname)?.[1]

  // Reveal the open page: expand its ancestors.
  useEffect(() => {
    if (!tree || !currentId) return
    const chain: string[] = []
    let node = tree.byId.get(decodeURIComponent(currentId))
    while (node?.parentId && tree.byId.has(node.parentId) && chain.length < 50) {
      chain.push(node.parentId)
      node = tree.byId.get(node.parentId)
    }
    if (chain.some((id) => !open.has(id))) {
      const next = new Set(open)
      chain.forEach((id) => next.add(id))
      writeOpen(next)
      setOpen(next) // eslint-disable-line react-hooks/set-state-in-effect -- reveal follows navigation
    }
  }, [tree, currentId]) // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = (id: string) =>
    setOpen((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      writeOpen(next)
      return next
    })

  const addChild = (id: string) => {
    setOpen((prev) => {
      const next = new Set(prev).add(id)
      writeOpen(next)
      return next
    })
    void createPage(id)
  }

  const toast = useToast()
  const rowMenu = useRowMenu({ onAddSub: addChild })
  const dnd = useTreeDrag({
    scope: 'sidebar',
    reorder: true,
    onLongPress: rowMenu.open,
    onDrop: (id, t) => {
      void (async () => {
        try {
          if (t.kind === 'root') await placeNote(id, { parentId: null })
          else if (t.kind === 'inside') {
            await placeNote(id, { parentId: t.id })
            setOpen((prev) => {
              const next = new Set(prev).add(t.id)
              writeOpen(next)
              return next
            })
          } else await placeNote(id, t.kind === 'before' ? { before: t.id } : { after: t.id })
          toast.success('Taşındı')
        } catch (err) {
          toast.error(err instanceof Error && err.message === 'cycle' ? 'Bir sayfa kendi alt sayfasının içine taşınamaz.' : 'Taşınamadı.')
        }
      })()
    },
  })

  return (
    <div className={styles.root}>
      <div className={cx(styles.head, dnd.rootActive && styles.dropRoot)} {...dnd.rootProps}>
        <span className={styles.heading}>Sayfalar</span>
        <button type="button" data-quick="" className={styles.headAdd} onClick={() => void createPage(null)} aria-label="Yeni sayfa" title="Yeni sayfa">
          <PlusIcon size={16} aria-hidden="true" />
        </button>
      </div>
      {tree === undefined ? null : tree.roots.length === 0 ? (
        <button type="button" data-quick="" className={styles.emptyBtn} onClick={() => void createPage(null)}>
          <PlusIcon size={15} aria-hidden="true" /> İlk sayfanı oluştur
        </button>
      ) : (
        <ul className={styles.list} role="tree" aria-label="Sayfalar">
          {tree.roots.map((n) => (
            <TreeRow key={n.id} node={n} tree={tree} depth={0} open={open} onToggle={toggle} onAdd={addChild} dnd={dnd} />
          ))}
        </ul>
      )}
      <DragGhost drag={dnd.drag} />
      {rowMenu.element}
    </div>
  )
}

function TreeRow({
  node,
  tree,
  depth,
  open,
  onToggle,
  onAdd,
  dnd,
}: {
  node: PageNode
  tree: Tree
  depth: number
  open: Set<string>
  onToggle: (id: string) => void
  onAdd: (id: string) => void
  dnd: Dnd
}) {
  const kids = tree.children.get(node.id) ?? []
  const expanded = kids.length > 0 && open.has(node.id)
  const drop = dnd.dropAt(node.id)
  return (
    <li role="treeitem" aria-expanded={kids.length ? expanded : undefined} aria-selected={false}>
      <div
        className={cx(styles.row, depth > 0 && styles.branchRow, dnd.isDragging(node.id) && styles.dragging, drop === 'inside' && styles.dropInside, drop === 'before' && styles.dropBefore, drop === 'after' && styles.dropAfter)}
        {...dnd.rowProps(node.id, pageLabel(node))}
      >
        {kids.length > 0 ? (
          <button
            type="button"
            className={styles.twist}
            onClick={() => onToggle(node.id)}
            aria-label={expanded ? 'Daralt' : 'Genişlet'}
          >
            <ChevronRightIcon size={15} className={cx(styles.chev, expanded && styles.chevOpen)} aria-hidden="true" />
          </button>
        ) : (
          <span className={styles.twist} aria-hidden="true">
            <FileTextIcon size={14} className={styles.leafIcon} />
          </span>
        )}
        <NavLink to={`/notes/${node.id}`} title={pageLabel(node)} className={({ isActive }) => cx(styles.link, isActive && styles.active)}>
          <span className={styles.label}>{pageLabel(node)}</span>
          {kids.length > 0 && !expanded && <span className={styles.count}>{kids.length}</span>}
        </NavLink>
        <button type="button" data-quick="" className={styles.add} onClick={() => onAdd(node.id)} aria-label={`“${pageLabel(node)}” içine alt sayfa ekle`} title="Alt sayfa ekle">
          <PlusIcon size={15} aria-hidden="true" />
        </button>
      </div>
      {expanded && (
        <ul role="group" className={cx(styles.list, styles.group)}>
          {kids.map((k) => (
            <TreeRow key={k.id} node={k} tree={tree} depth={depth + 1} open={open} onToggle={onToggle} onAdd={onAdd} dnd={dnd} />
          ))}
        </ul>
      )}
    </li>
  )
}
