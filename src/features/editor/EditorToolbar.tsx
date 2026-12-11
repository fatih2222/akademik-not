import { useEffect, useRef, useState } from 'react'
import { useEditorState } from '@tiptap/react'
import type { Editor } from '@tiptap/react'
import { DropdownMenu, Icon, IconButton, type MenuItem } from '../../components/ui'
import {
  AlignCenterIcon,
  AlignJustifyIcon,
  AlignLeftIcon,
  AlignRightIcon,
  BoldIcon,
  BulletListIcon,
  CodeBlockIcon,
  ColumnIcon,
  DividerIcon,
  Heading1Icon,
  Heading2Icon,
  Heading3Icon,
  HighlightIcon,
  ItalicIcon,
  LinkIcon,
  MoreIcon,
  OrderedListIcon,
  PageQuoteIcon,
  ParagraphIcon,
  QuoteIcon,
  RedoIcon,
  RowIcon,
  StrikeIcon,
  TableIcon,
  TaskListIcon,
  TrashIcon,
  UnderlineIcon,
  UndoIcon,
  type LucideIcon,
} from './editorIcons'
import { HIGHLIGHT_COLORS, keepSelection, MOD } from './toolbarUtils'
import styles from './NoteEditor.module.css'

interface Act {
  id: string
  label: string
  icon: LucideIcon
  run: () => void
  active?: boolean
  disabled?: boolean
  shortcut?: string
}

function ActButton({ a }: { a: Act }) {
  return (
    <IconButton
      label={a.shortcut ? `${a.label} (${a.shortcut})` : a.label}
      icon={<Icon icon={a.icon} size={18} />}
      pressed={a.active}
      disabled={a.disabled}
      {...keepSelection}
      onClick={a.run}
    />
  )
}

const Sep = () => <span className={styles.sep} role="separator" aria-orientation="vertical" />

export interface EditorToolbarProps {
  editor: Editor
  onLink: () => void
  onEditPageQuote: () => void
}

export function EditorToolbar({ editor, onLink, onEditPageQuote }: EditorToolbarProps) {
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      canUndo: e.can().undo(),
      canRedo: e.can().redo(),
      p: e.isActive('paragraph'),
      h1: e.isActive('heading', { level: 1 }),
      h2: e.isActive('heading', { level: 2 }),
      h3: e.isActive('heading', { level: 3 }),
      bold: e.isActive('bold'),
      italic: e.isActive('italic'),
      underline: e.isActive('underline'),
      strike: e.isActive('strike'),
      highlight: e.isActive('highlight'),
      bullet: e.isActive('bulletList'),
      ordered: e.isActive('orderedList'),
      task: e.isActive('taskList'),
      quote: e.isActive('blockquote'),
      pageQuote: e.isActive('pageQuote'),
      code: e.isActive('codeBlock'),
      link: e.isActive('link'),
      left: e.isActive({ textAlign: 'left' }),
      center: e.isActive({ textAlign: 'center' }),
      right: e.isActive({ textAlign: 'right' }),
      justify: e.isActive({ textAlign: 'justify' }),
      inTable: e.isActive('table'),
    }),
  })
  const rootRef = useRef<HTMLDivElement>(null)
  const [compact, setCompact] = useState(false)
  const [hlOpen, setHlOpen] = useState(false)
  const chain = () => editor.chain().focus()

  useEffect(() => {
    const el = rootRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setCompact(el.clientWidth < 620))
    ro.observe(el)
    setCompact(el.clientWidth < 620)
    return () => ro.disconnect()
  }, [])

  const history: Act[] = [
    { id: 'undo', label: 'Geri al', icon: UndoIcon, run: () => chain().undo().run(), disabled: !s.canUndo, shortcut: `${MOD}+Z` },
    { id: 'redo', label: 'Yinele', icon: RedoIcon, run: () => chain().redo().run(), disabled: !s.canRedo, shortcut: `${MOD}+Shift+Z` },
  ]
  const blocks: Act[] = [
    { id: 'p', label: 'Paragraf', icon: ParagraphIcon, run: () => chain().setParagraph().run(), active: s.p, shortcut: `${MOD}+Alt+0` },
    { id: 'h1', label: 'Başlık 1', icon: Heading1Icon, run: () => chain().toggleHeading({ level: 1 }).run(), active: s.h1, shortcut: `${MOD}+Alt+1` },
    { id: 'h2', label: 'Başlık 2', icon: Heading2Icon, run: () => chain().toggleHeading({ level: 2 }).run(), active: s.h2, shortcut: `${MOD}+Alt+2` },
    { id: 'h3', label: 'Başlık 3', icon: Heading3Icon, run: () => chain().toggleHeading({ level: 3 }).run(), active: s.h3, shortcut: `${MOD}+Alt+3` },
  ]
  const bold: Act = { id: 'bold', label: 'Kalın', icon: BoldIcon, run: () => chain().toggleBold().run(), active: s.bold, shortcut: `${MOD}+B` }
  const italic: Act = { id: 'italic', label: 'İtalik', icon: ItalicIcon, run: () => chain().toggleItalic().run(), active: s.italic, shortcut: `${MOD}+I` }
  const underline: Act = { id: 'underline', label: 'Altı çizili', icon: UnderlineIcon, run: () => chain().toggleUnderline().run(), active: s.underline, shortcut: `${MOD}+U` }
  const strike: Act = { id: 'strike', label: 'Üstü çizili', icon: StrikeIcon, run: () => chain().toggleStrike().run(), active: s.strike, shortcut: `${MOD}+Shift+S` }
  const bullet: Act = { id: 'bullet', label: 'Madde işaretli liste', icon: BulletListIcon, run: () => chain().toggleBulletList().run(), active: s.bullet, shortcut: `${MOD}+Shift+8` }
  const ordered: Act = { id: 'ordered', label: 'Numaralı liste', icon: OrderedListIcon, run: () => chain().toggleOrderedList().run(), active: s.ordered, shortcut: `${MOD}+Shift+7` }
  const task: Act = { id: 'task', label: 'Yapılacaklar listesi', icon: TaskListIcon, run: () => chain().toggleTaskList().run(), active: s.task, shortcut: `${MOD}+Shift+9` }
  const quote: Act = { id: 'quote', label: 'Alıntı', icon: QuoteIcon, run: () => chain().toggleBlockquote().run(), active: s.quote, shortcut: `${MOD}+Shift+B` }
  const pageQuote: Act = {
    id: 'pageQuote',
    label: s.pageQuote ? 'Sayfa numarasını düzenle' : 'Sayfa alıntısı',
    icon: PageQuoteIcon,
    run: () => (s.pageQuote ? onEditPageQuote() : chain().togglePageQuote().run()),
    active: s.pageQuote,
  }
  const code: Act = { id: 'code', label: 'Kod bloğu', icon: CodeBlockIcon, run: () => chain().toggleCodeBlock().run(), active: s.code, shortcut: `${MOD}+Alt+C` }
  const hr: Act = { id: 'hr', label: 'Ayırıcı çizgi', icon: DividerIcon, run: () => chain().setHorizontalRule().run() }
  const link: Act = { id: 'link', label: s.link ? 'Bağlantıyı düzenle' : 'Bağlantı ekle', icon: LinkIcon, run: onLink, active: s.link, shortcut: `${MOD}+K` }
  const align: Act[] = [
    { id: 'left', label: 'Sola hizala', icon: AlignLeftIcon, run: () => chain().setTextAlign('left').run(), active: s.left, shortcut: `${MOD}+Shift+L` },
    { id: 'center', label: 'Ortala', icon: AlignCenterIcon, run: () => chain().setTextAlign('center').run(), active: s.center, shortcut: `${MOD}+Shift+E` },
    { id: 'right', label: 'Sağa hizala', icon: AlignRightIcon, run: () => chain().setTextAlign('right').run(), active: s.right, shortcut: `${MOD}+Shift+R` },
    { id: 'justify', label: 'İki yana yasla', icon: AlignJustifyIcon, run: () => chain().setTextAlign('justify').run(), active: s.justify, shortcut: `${MOD}+Shift+J` },
  ]
  const table: Act = {
    id: 'table',
    label: 'Tablo ekle (3×3)',
    icon: TableIcon,
    run: () => chain().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
  }
  const tableOps: Act[] = s.inTable
    ? [
        { id: 'rowBefore', label: 'Üstüne satır ekle', icon: RowIcon, run: () => chain().addRowBefore().run() },
        { id: 'rowAfter', label: 'Altına satır ekle', icon: RowIcon, run: () => chain().addRowAfter().run() },
        { id: 'rowDel', label: 'Satırı sil', icon: RowIcon, run: () => chain().deleteRow().run() },
        { id: 'colBefore', label: 'Soluna sütun ekle', icon: ColumnIcon, run: () => chain().addColumnBefore().run() },
        { id: 'colAfter', label: 'Sağına sütun ekle', icon: ColumnIcon, run: () => chain().addColumnAfter().run() },
        { id: 'colDel', label: 'Sütunu sil', icon: ColumnIcon, run: () => chain().deleteColumn().run() },
        { id: 'tableDel', label: 'Tabloyu sil', icon: TrashIcon, run: () => chain().deleteTable().run() },
      ]
    : []

  const highlightButton = (
    <span className={styles.hlWrap}>
      <IconButton
        label="Vurgula"
        icon={<Icon icon={HighlightIcon} size={18} />}
        pressed={s.highlight}
        aria-haspopup="menu"
        aria-expanded={hlOpen}
        {...keepSelection}
        onClick={() => setHlOpen((o) => !o)}
      />
      {hlOpen && (
        <span className={styles.hlMenu} role="menu">
          {HIGHLIGHT_COLORS.map((c) => (
            <button
              key={c.color}
              type="button"
              role="menuitem"
              className={styles.swatch}
              style={{ background: c.color }}
              title={`Vurgu: ${c.label}`}
              aria-label={`Vurgu: ${c.label}`}
              {...keepSelection}
              onClick={() => {
                chain().setHighlight({ color: c.color }).run()
                setHlOpen(false)
              }}
            />
          ))}
          <button
            type="button"
            role="menuitem"
            className={styles.swatchClear}
            title="Vurguyu kaldır"
            aria-label="Vurguyu kaldır"
            {...keepSelection}
            onClick={() => {
              chain().unsetHighlight().run()
              setHlOpen(false)
            }}
          >
            ✕
          </button>
        </span>
      )}
    </span>
  )

  const toMenu = (acts: Act[]): MenuItem[] =>
    acts.map((a) => ({
      label: a.label,
      icon: <Icon icon={a.icon} size={16} />,
      hint: a.active ? 'Açık' : a.shortcut,
      disabled: a.disabled,
      onSelect: a.run,
    }))

  if (compact) {
    const overflow: MenuItem[] = [
      ...toMenu(blocks),
      { type: 'separator' },
      ...toMenu([underline, strike]),
      { type: 'separator' },
      ...toMenu([ordered, task, quote, pageQuote, code, hr]),
      { type: 'separator' },
      ...toMenu(align),
      { type: 'separator' },
      ...toMenu([table, ...tableOps]),
    ]
    return (
      <div ref={rootRef} className={styles.toolbar} role="toolbar" aria-label="Biçimlendirme araç çubuğu">
        {history.map((a) => (
          <ActButton key={a.id} a={a} />
        ))}
        <Sep />
        {[bold, italic].map((a) => (
          <ActButton key={a.id} a={a} />
        ))}
        {highlightButton}
        <ActButton a={link} />
        <Sep />
        <ActButton a={bullet} />
        <DropdownMenu
          label="Diğer biçimlendirme araçları"
          items={overflow}
          trigger={({ open, toggle, id, ref }) => (
            <IconButton
              ref={ref}
              label="Diğer araçlar"
              icon={<Icon icon={MoreIcon} size={18} />}
              aria-haspopup="menu"
              aria-expanded={open}
              aria-controls={open ? id : undefined}
              {...keepSelection}
              onClick={toggle}
            />
          )}
        />
      </div>
    )
  }

  return (
    <div ref={rootRef} className={styles.toolbar} role="toolbar" aria-label="Biçimlendirme araç çubuğu">
      {history.map((a) => (
        <ActButton key={a.id} a={a} />
      ))}
      <Sep />
      {blocks.map((a) => (
        <ActButton key={a.id} a={a} />
      ))}
      <Sep />
      {[bold, italic, underline, strike].map((a) => (
        <ActButton key={a.id} a={a} />
      ))}
      {highlightButton}
      <Sep />
      {[bullet, ordered, task].map((a) => (
        <ActButton key={a.id} a={a} />
      ))}
      <Sep />
      {[quote, pageQuote, code, hr, link].map((a) => (
        <ActButton key={a.id} a={a} />
      ))}
      <Sep />
      {align.map((a) => (
        <ActButton key={a.id} a={a} />
      ))}
      <Sep />
      <ActButton a={table} />
      {tableOps.map((a) => (
        <ActButton key={a.id} a={a} />
      ))}
    </div>
  )
}
