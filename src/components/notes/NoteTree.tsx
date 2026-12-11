import { memo, useMemo, useState, type KeyboardEvent } from 'react'
import { Link } from 'react-router-dom'
import { NOTE_KIND_LABELS, placeNote } from '../../data'
import { formatPages, snippet } from '../../lib/format'
import { DragGhost, useCreatePage, useRowMenu, useTreeDrag } from '../pages'
import { Button, CheckIcon, ChevronDownIcon, ChevronRightIcon, FileTextIcon, Icon, PlusIcon, cx, useToast } from '../ui'
import { displayTitle } from './autoTitle'
import { relativeDay } from './dates'
import { PinIcon } from './icons'
import { buildNoteForest, countDescendants, type NoteForest } from './noteForest'
import { noteDisplayParts } from './noteDisplay'
import type { SourceRef } from './NoteGroupList'
import type { NoteLike } from './noteListing'
import { SourceMini } from './SourceMini'
import styles from './NoteTree.module.css'

type Dnd = ReturnType<typeof useTreeDrag>

const CLOSED_KEY = 'akademik-not:note-tree-closed'
const PAGE = 60

function readClosed(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(CLOSED_KEY) ?? '[]') as string[])
  } catch {
    return new Set()
  }
}

function writeClosed(ids: Set<string>) {
  try {
    localStorage.setItem(CLOSED_KEY, JSON.stringify([...ids].slice(-500)))
  } catch {
    /* storage unavailable */
  }
}

interface Props {
  /** Already filtered and sorted; sub-notes are nested under their parent when it is listed. */
  notes: NoteLike[]
  sources: ReadonlyMap<string, SourceRef>
  hideSource?: boolean
  selectMode?: boolean
  selectedIds?: ReadonlySet<string>
  onToggle?: (id: string) => void
}

/** Notes as a tree (like the sidebar "Sayfalar"): sub-notes hang under their parent and fold. */
export function NoteTree({ notes, sources, hideSource, selectMode, selectedIds, onToggle }: Props) {
  const forest = useMemo(() => buildNoteForest(notes), [notes])
  const [closed, setClosed] = useState(readClosed)
  const [limit, setLimit] = useState(PAGE)
  const createPage = useCreatePage()
  const toast = useToast()

  const fold = (id: string) =>
    setClosed((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      writeClosed(next)
      return next
    })
  const addSub = (id: string) => {
    if (closed.has(id)) fold(id)
    void createPage(id)
  }

  const rowMenu = useRowMenu({ onAddSub: addSub })
  const dnd = useTreeDrag({
    scope: 'notes',
    enabled: !selectMode,
    reorder: false,
    onLongPress: rowMenu.open,
    onDrop: (id, t) => {
      void (async () => {
        try {
          if (t.kind === 'root') await placeNote(id, { parentId: null })
          else {
            await placeNote(id, { parentId: t.id })
            if (closed.has(t.id)) fold(t.id)
          }
          toast.success('Taşındı')
        } catch (err) {
          toast.error(err instanceof Error && err.message === 'cycle' ? 'Bir sayfa kendi alt sayfasının içine taşınamaz.' : 'Taşınamadı.')
        }
      })()
    },
  })
  const ctx: RowCtx = { forest, sources, hideSource, selectMode, selectedIds, onToggle, closed, fold, addSub, dnd }
  const shown = forest.roots.slice(0, limit)
  return (
    <div className={cx(styles.zone, dnd.rootActive && styles.dropRoot)} {...dnd.rootProps}>
      <ul className={styles.tree} role="tree" aria-label="Notlar">
        {shown.map((n) => (
          <Row key={n.id} note={n} depth={0} ctx={ctx} />
        ))}
      </ul>
      {forest.roots.length > limit && (
        <div className={styles.more}>
          <Button variant="secondary" icon={<ChevronDownIcon size={16} />} onClick={() => setLimit((l) => l + PAGE)}>
            Daha fazla göster ({forest.roots.length - limit})
          </Button>
        </div>
      )}
      <DragGhost drag={dnd.drag} />
      {rowMenu.element}
    </div>
  )
}

interface RowCtx {
  forest: NoteForest
  sources: ReadonlyMap<string, SourceRef>
  hideSource?: boolean
  selectMode?: boolean
  selectedIds?: ReadonlySet<string>
  onToggle?: (id: string) => void
  closed: Set<string>
  fold: (id: string) => void
  addSub: (id: string) => void
  dnd: Dnd
}

function Row({ note, depth, ctx }: { note: NoteLike; depth: number; ctx: RowCtx }) {
  const kids = ctx.forest.children.get(note.id) ?? []
  const open = kids.length > 0 && !ctx.closed.has(note.id)
  const total = kids.length > 0 && !open ? countDescendants(ctx.forest, note.id) : 0
  const source = note.sourceId && !ctx.hideSource ? ctx.sources.get(note.sourceId) : undefined
  return (
    <li role="treeitem" aria-expanded={kids.length ? open : undefined} aria-selected={!!ctx.selectedIds?.has(note.id)}>
      <div
        className={cx(styles.row, depth > 0 && styles.branch, ctx.dnd.isDragging(note.id) && styles.dragging, ctx.dnd.dropAt(note.id) === 'inside' && styles.dropInside)}
        {...ctx.dnd.rowProps(note.id, note.title.trim() || displayTitle(note))}
      >
        {kids.length > 0 ? (
          <button type="button" className={styles.twist} onClick={() => ctx.fold(note.id)} aria-label={open ? 'Alt notları gizle' : 'Alt notları göster'}>
            <ChevronRightIcon size={16} className={cx(styles.chev, open && styles.chevOpen)} aria-hidden="true" />
          </button>
        ) : (
          <span className={styles.twist} aria-hidden="true">
            <FileTextIcon size={15} className={styles.leaf} />
          </span>
        )}
        <RowBody
          note={note}
          source={source}
          hiddenCount={total}
          selectMode={ctx.selectMode}
          selected={!!ctx.selectedIds?.has(note.id)}
          onToggle={ctx.onToggle}
        />
        {!ctx.selectMode && (
          <button
            type="button"
            className={styles.add}
            onClick={() => ctx.addSub(note.id)}
            aria-label={`“${displayTitle(note)}” altına alt not ekle`}
            title="Alt not ekle"
          >
            <PlusIcon size={16} aria-hidden="true" />
          </button>
        )}
      </div>
      {open && (
        <ul role="group" className={styles.group}>
          {kids.map((k) => (
            <Row key={k.id} note={k} depth={depth + 1} ctx={ctx} />
          ))}
        </ul>
      )}
    </li>
  )
}

const RowBody = memo(function RowBody({
  note,
  source,
  hiddenCount,
  selectMode,
  selected,
  onToggle,
}: {
  note: NoteLike
  source?: SourceRef
  hiddenCount: number
  selectMode?: boolean
  selected: boolean
  onToggle?: (id: string) => void
}) {
  const parts = noteDisplayParts(note, displayTitle(note))
  const body = parts.body ? snippet(parts.body, 160) : ''
  const label = parts.title ?? (body ? snippet(body, 90) : 'Başlıksız not')
  const sub = parts.title ? body : ''
  const pages = formatPages(note.pageStart, note.pageEnd)

  const inner = (
    <>
      {selectMode && (
        <span className={cx(styles.check, selected && styles.checkOn)} aria-hidden="true">
          {selected && <CheckIcon size={13} />}
        </span>
      )}
      <span className={cx(styles.dot, styles[note.kind])} title={NOTE_KIND_LABELS[note.kind]} aria-hidden="true" />
      <span className={styles.text}>
        <span className={cx(styles.label, !parts.title && !body && styles.untitled)}>{label}</span>
        {sub && <span className={styles.sub}>{sub}</span>}
      </span>
      <span className={styles.meta}>
        {hiddenCount > 0 && <span className={styles.count}>{hiddenCount} alt not</span>}
        {note.pinned && <Icon icon={PinIcon} size={13} className={styles.pin} label="Sabitlenmiş" />}
        {source && <SourceMini source={source} size={16} className={styles.source} />}
        {pages && <span className={styles.pages}>{pages}</span>}
        <span className={styles.date}>{relativeDay(note.updatedAt)}</span>
      </span>
    </>
  )

  if (selectMode) {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault()
        onToggle?.(note.id)
      }
    }
    return (
      <div
        role="checkbox"
        aria-checked={selected}
        aria-label={label}
        tabIndex={0}
        className={cx(styles.body, selected && styles.selected)}
        onClick={() => onToggle?.(note.id)}
        onKeyDown={onKey}
      >
        {inner}
      </div>
    )
  }
  return (
    <Link to={`/notes/${note.id}`} className={styles.body}>
      {inner}
    </Link>
  )
})
