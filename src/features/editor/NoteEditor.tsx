import { useEffect, useRef, useState } from 'react'
import { EditorContent, useEditor, useEditorState } from '@tiptap/react'
import type { Editor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { Placeholder } from '@tiptap/extensions'
import Highlight from '@tiptap/extension-highlight'
import TextAlign from '@tiptap/extension-text-align'
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table'
import { TaskItem, TaskList } from '@tiptap/extension-list'
import { toEditorDoc } from './content'
import styles from './NoteEditor.module.css'

export interface NoteEditorProps {
  value: unknown
  onChange: (value: unknown, plainText: string) => void
  placeholder?: string
}

const HIGHLIGHT_COLORS = [
  { label: 'Sarı', color: '#fff3b0' },
  { label: 'Yeşil', color: '#c9ecc4' },
  { label: 'Mavi', color: '#c6e2f7' },
  { label: 'Pembe', color: '#f7cfe0' },
]

interface BtnProps {
  label: string
  onClick: () => void
  active?: boolean
  disabled?: boolean
  children: React.ReactNode
}

function Btn({ label, onClick, active, disabled, children }: BtnProps) {
  return (
    <button
      type="button"
      className={`${styles.btn} ${active ? styles.active : ''}`}
      title={label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      // keep editor selection when clicking toolbar
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
    >
      {children}
    </button>
  )
}

const Sep = () => <span className={styles.sep} role="separator" />

function Toolbar({ editor }: { editor: Editor }) {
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
      code: e.isActive('codeBlock'),
      link: e.isActive('link'),
      left: e.isActive({ textAlign: 'left' }),
      center: e.isActive({ textAlign: 'center' }),
      right: e.isActive({ textAlign: 'right' }),
      justify: e.isActive({ textAlign: 'justify' }),
      inTable: e.isActive('table'),
    }),
  })
  const [hlOpen, setHlOpen] = useState(false)
  const chain = () => editor.chain().focus()

  const setLink = () => {
    const prev = (editor.getAttributes('link').href as string | undefined) ?? ''
    const url = window.prompt('Bağlantı adresi (boş bırakırsanız kaldırılır):', prev)
    if (url === null) return
    if (url.trim() === '') chain().extendMarkRange('link').unsetLink().run()
    else chain().extendMarkRange('link').setLink({ href: url.trim() }).run()
  }

  return (
    <div className={styles.toolbar} role="toolbar" aria-label="Biçimlendirme araç çubuğu">
      <Btn label="Geri al" disabled={!s.canUndo} onClick={() => chain().undo().run()}>↶</Btn>
      <Btn label="Yinele" disabled={!s.canRedo} onClick={() => chain().redo().run()}>↷</Btn>
      <Sep />
      <Btn label="Paragraf" active={s.p} onClick={() => chain().setParagraph().run()}>¶</Btn>
      <Btn label="Başlık 1" active={s.h1} onClick={() => chain().toggleHeading({ level: 1 }).run()}>H1</Btn>
      <Btn label="Başlık 2" active={s.h2} onClick={() => chain().toggleHeading({ level: 2 }).run()}>H2</Btn>
      <Btn label="Başlık 3" active={s.h3} onClick={() => chain().toggleHeading({ level: 3 }).run()}>H3</Btn>
      <Sep />
      <Btn label="Kalın" active={s.bold} onClick={() => chain().toggleBold().run()}><b>B</b></Btn>
      <Btn label="İtalik" active={s.italic} onClick={() => chain().toggleItalic().run()}><i>I</i></Btn>
      <Btn label="Altı çizili" active={s.underline} onClick={() => chain().toggleUnderline().run()}><u>U</u></Btn>
      <Btn label="Üstü çizili" active={s.strike} onClick={() => chain().toggleStrike().run()}><s>S</s></Btn>
      <span className={styles.hlWrap}>
        <Btn label="Vurgula" active={s.highlight} onClick={() => setHlOpen((o) => !o)}>
          <span className={styles.hlGlyph}>A</span>
        </Btn>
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
                onMouseDown={(e) => e.preventDefault()}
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
              onMouseDown={(e) => e.preventDefault()}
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
      <Sep />
      <Btn label="Madde işaretli liste" active={s.bullet} onClick={() => chain().toggleBulletList().run()}>•≡</Btn>
      <Btn label="Numaralı liste" active={s.ordered} onClick={() => chain().toggleOrderedList().run()}>1.</Btn>
      <Btn label="Görev listesi" active={s.task} onClick={() => chain().toggleTaskList().run()}>☑</Btn>
      <Btn label="Alıntı" active={s.quote} onClick={() => chain().toggleBlockquote().run()}>❝</Btn>
      <Btn label="Kod bloğu" active={s.code} onClick={() => chain().toggleCodeBlock().run()}>{'</>'}</Btn>
      <Btn label="Yatay çizgi" onClick={() => chain().setHorizontalRule().run()}>―</Btn>
      <Btn label="Bağlantı" active={s.link} onClick={setLink}>🔗</Btn>
      <Sep />
      <Btn label="Sola hizala" active={s.left} onClick={() => chain().setTextAlign('left').run()}>⇤</Btn>
      <Btn label="Ortala" active={s.center} onClick={() => chain().setTextAlign('center').run()}>≡</Btn>
      <Btn label="Sağa hizala" active={s.right} onClick={() => chain().setTextAlign('right').run()}>⇥</Btn>
      <Btn label="İki yana yasla" active={s.justify} onClick={() => chain().setTextAlign('justify').run()}>☰</Btn>
      <Sep />
      <Btn
        label="Tablo ekle (3x3)"
        onClick={() => chain().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}
      >
        ▦
      </Btn>
      {s.inTable && (
        <>
          <Btn label="Üstüne satır ekle" onClick={() => chain().addRowBefore().run()}>↑▭</Btn>
          <Btn label="Altına satır ekle" onClick={() => chain().addRowAfter().run()}>↓▭</Btn>
          <Btn label="Satırı sil" onClick={() => chain().deleteRow().run()}>−▭</Btn>
          <Btn label="Soluna sütun ekle" onClick={() => chain().addColumnBefore().run()}>←▯</Btn>
          <Btn label="Sağına sütun ekle" onClick={() => chain().addColumnAfter().run()}>→▯</Btn>
          <Btn label="Sütunu sil" onClick={() => chain().deleteColumn().run()}>−▯</Btn>
          <Btn label="Tabloyu sil" onClick={() => chain().deleteTable().run()}>🗑</Btn>
        </>
      )}
    </div>
  )
}

export function NoteEditor({ value, onChange, placeholder }: NoteEditorProps) {
  const onChangeRef = useRef(onChange)
  useEffect(() => {
    onChangeRef.current = onChange
  }, [onChange])

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ link: { openOnClick: false, autolink: true } }),
      Placeholder.configure({ placeholder: placeholder ?? 'Notunuzu yazın…' }),
      Highlight.configure({ multicolor: true }),
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      Table.configure({ resizable: false }),
      TableRow,
      TableHeader,
      TableCell,
      TaskList,
      TaskItem.configure({ nested: true }),
    ],
    content: toEditorDoc(value),
    immediatelyRender: false,
    onUpdate: ({ editor: e }) => {
      onChangeRef.current(e.getJSON(), e.getText({ blockSeparator: '\n' }))
    },
  })

  if (!editor) return <div className={styles.root} />

  return (
    <div className={styles.root}>
      <Toolbar editor={editor} />
      <EditorContent editor={editor} className={styles.content} />
    </div>
  )
}
