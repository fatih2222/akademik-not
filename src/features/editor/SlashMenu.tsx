import { useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react'
import { createPortal } from 'react-dom'
import { useEditorState } from '@tiptap/react'
import type { Editor } from '@tiptap/react'
import { Icon } from '../../components/ui'
import {
  BulletListIcon,
  CodeBlockIcon,
  DividerIcon,
  FileTextIcon,
  Heading1Icon,
  Heading2Icon,
  Heading3Icon,
  OrderedListIcon,
  PageQuoteIcon,
  PenIcon,
  QuoteIcon,
  TableIcon,
  TaskListIcon,
  type LucideIcon,
} from './editorIcons'
import { readKeyboardInset, visibleBottom } from './keyboardInset'
import { filterSlashItems, matchSlash, SLASH_ITEMS } from './slash'
import styles from './NoteEditor.module.css'

const ICONS: Record<string, LucideIcon> = {
  h1: Heading1Icon,
  h2: Heading2Icon,
  h3: Heading3Icon,
  bullet: BulletListIcon,
  ordered: OrderedListIcon,
  task: TaskListIcon,
  quote: QuoteIcon,
  page: FileTextIcon,
  pageQuote: PageQuoteIcon,
  code: CodeBlockIcon,
  table: TableIcon,
  table2: TableIcon,
  divider: DividerIcon,
  drawing: PenIcon,
}

const DESCRIPTIONS: Record<string, string> = {
  h1: 'Büyük bölüm başlığı',
  h2: 'Orta boy başlık',
  h3: 'Küçük başlık',
  bullet: 'Madde işaretli liste',
  ordered: '1, 2, 3 şeklinde liste',
  task: 'İşaretlenebilir görevler',
  quote: 'Alıntı bloğu',
  page: 'Bu notun içinde yeni alt sayfa',
  pageQuote: 'Sayfa numaralı alıntı (— s. 42)',
  code: 'Kod bloğu',
  table: '3×3 tablo',
  table2: '2 sütunlu tablo (terim / açıklama)',
  divider: 'Yatay çizgi',
  drawing: 'El yazısı ve çizim alanı',
}

interface SlashState {
  from: number
  to: number
  query: string
}

function readSlash(editor: Editor): SlashState | null {
  const { selection } = editor.state
  if (!selection.empty) return null
  const $from = selection.$from
  const parent = $from.parent
  if (!parent.isTextblock || parent.type.name === 'codeBlock') return null
  const before = parent.textBetween(0, $from.parentOffset, undefined, '￼')
  const m = matchSlash(before)
  if (!m) return null
  return { from: $from.pos - m.length, to: $from.pos, query: m.query }
}

export interface SlashMenuProps {
  editor: Editor
  /** Called after "Sayfa alıntısı" was inserted so the page can be asked for. */
  onPageQuote: () => void
  /** Creates a sub-page at the caret; without it (no note id) the "Sayfa" command is hidden. */
  onNewPage?: () => void
  /** Filled with a keydown handler the editor calls first (arrows / Enter / Esc while open). */
  keyHandlerRef: MutableRefObject<(e: KeyboardEvent) => boolean>
  onOpenChange?: (open: boolean) => void
}

export function SlashMenu({ editor, onPageQuote, onNewPage, keyHandlerRef, onOpenChange }: SlashMenuProps) {
  const slash = useEditorState({ editor, selector: ({ editor: e }) => readSlash(e) })
  const [dismissedAt, setDismissedAt] = useState<number | null>(null)
  const [activeState, setActiveState] = useState({ key: '', index: 0 })
  const listRef = useRef<HTMLDivElement>(null)

  // Adjust state while rendering (React pattern): a finished slash command forgets an Esc dismissal.
  if (slash === null && dismissedAt !== null) setDismissedAt(null)

  const open = slash !== null && dismissedAt !== slash.from
  const available = useMemo(() => (onNewPage ? SLASH_ITEMS : SLASH_ITEMS.filter((i) => i.id !== 'page')), [onNewPage])
  const items = open ? filterSlashItems(available, slash.query) : []
  const visible = open && items.length > 0

  useEffect(() => {
    onOpenChange?.(visible)
  }, [visible, onOpenChange])
  const key = slash ? `${slash.from}:${slash.query}` : ''
  const active = activeState.key === key ? Math.min(activeState.index, Math.max(0, items.length - 1)) : 0
  const setActive = (update: number | ((i: number) => number)) =>
    setActiveState((prev) => {
      const cur = prev.key === key ? prev.index : 0
      return { key, index: typeof update === 'function' ? update(cur) : update }
    })

  const from = slash?.from
  const pos = useMemo(() => {
    if (!visible || from === undefined) return null
    try {
      const c = editor.view.coordsAtPos(from)
      // The on-screen keyboard overlays the layout viewport: measure against what is actually visible.
      const bottom = visibleBottom() - (readKeyboardInset() > 0 ? 60 : 0) // docked toolbar sits above the keyboard
      const flip = c.bottom + 320 > bottom && c.top > bottom - c.bottom
      const room = flip ? c.top - 16 : bottom - c.bottom - 16
      return {
        x: Math.max(8, Math.min(c.left, window.innerWidth - 296)),
        y: flip ? c.top - 6 : c.bottom + 6,
        flip,
        maxHeight: Math.max(120, Math.min(320, room)),
      }
    } catch {
      return null
    }
  }, [visible, from, editor])

  const run = (id: string) => {
    if (!slash) return
    const base = editor.chain().focus().deleteRange({ from: slash.from, to: slash.to })
    switch (id) {
      case 'h1':
        base.setNode('heading', { level: 1 }).run()
        break
      case 'h2':
        base.setNode('heading', { level: 2 }).run()
        break
      case 'h3':
        base.setNode('heading', { level: 3 }).run()
        break
      case 'bullet':
        base.toggleBulletList().run()
        break
      case 'ordered':
        base.toggleOrderedList().run()
        break
      case 'task':
        base.toggleTaskList().run()
        break
      case 'quote':
        base.setBlockquote().run()
        break
      case 'page':
        base.run()
        onNewPage?.()
        break
      case 'pageQuote':
        base.setNode('pageQuote').run()
        onPageQuote()
        break
      case 'code':
        base.setCodeBlock().run()
        break
      case 'table':
        base.insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
        break
      case 'table2':
        base.insertTable({ rows: 3, cols: 2, withHeaderRow: true }).run()
        break
      case 'drawing':
        base.insertDrawing().run()
        break
      case 'divider':
        base.setHorizontalRule().run()
        break
    }
  }

  // Keyboard handling is delegated to the editor's keydown (it must win over the editor's own keys).
  const state = useRef({ visible, items, active, slash, setActive })
  useEffect(() => {
    state.current = { visible, items, active, slash, setActive }
  })
  const runRef = useRef(run)
  useEffect(() => {
    runRef.current = run
  })
  useEffect(() => {
    keyHandlerRef.current = (e) => {
      const s = state.current
      if (!s.visible || !s.slash) return false
      if (e.key === 'ArrowDown') {
        s.setActive((i) => (i + 1) % s.items.length)
      } else if (e.key === 'ArrowUp') {
        s.setActive((i) => (i - 1 + s.items.length) % s.items.length)
      } else if (e.key === 'Enter' || e.key === 'Tab') {
        const item = s.items[Math.min(s.active, s.items.length - 1)]
        if (item) runRef.current(item.id)
      } else if (e.key === 'Escape') {
        setDismissedAt(s.slash.from)
      } else {
        return false
      }
      e.preventDefault()
      return true
    }
    return () => {
      keyHandlerRef.current = () => false
    }
  }, [keyHandlerRef])

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [active, visible])

  if (!visible || !pos) return null
  return createPortal(
    <div
      ref={listRef}
      className={styles.slashMenu}
      role="listbox"
      aria-label="Komutlar"
      style={{
        left: pos.x,
        top: pos.flip ? undefined : pos.y,
        bottom: pos.flip ? window.innerHeight - pos.y : undefined,
        maxHeight: pos.maxHeight,
      }}
      onMouseDown={(e) => e.preventDefault()}
      onPointerDown={(e) => e.preventDefault()}
    >
      {items.map((item, i) => (
        <div
          key={item.id}
          role="option"
          aria-selected={i === active}
          className={`${styles.slashItem} ${i === active ? styles.slashItemActive : ''}`}
          onMouseEnter={() => setActive(i)}
          onClick={() => run(item.id)}
        >
          <span className={styles.slashIcon}>
            <Icon icon={ICONS[item.id]} size={18} />
          </span>
          <span className={styles.slashText}>
            <span className={styles.slashLabel}>{item.label}</span>
            <span className={styles.slashDesc}>{DESCRIPTIONS[item.id]}</span>
          </span>
        </div>
      ))}
    </div>,
    document.body,
  )
}
