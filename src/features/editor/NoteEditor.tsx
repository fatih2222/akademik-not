import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react'
import { EditorContent, Extension, useEditor, useEditorState } from '@tiptap/react'
import type { Editor } from '@tiptap/react'
import { BubbleMenu } from '@tiptap/react/menus'
import StarterKit from '@tiptap/starter-kit'
import { CharacterCount, Placeholder } from '@tiptap/extensions'
import Highlight from '@tiptap/extension-highlight'
import TextAlign from '@tiptap/extension-text-align'
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table'
import { TaskItem, TaskList } from '@tiptap/extension-list'
import { useNavigate } from 'react-router-dom'
import { Icon, IconButton, usePrompt, useToast } from '../../components/ui'
import { markdownToDoc } from '../../components/notes/markdownImport'
import { looksLikeMarkdown } from '../../components/notes/markdownNote'
import { createPage } from '../../data/pages'
import { toEditorDoc } from './content'
import { BoldIcon, FocusIcon, HighlightIcon, ItalicIcon, LinkIcon } from './editorIcons'
import { BlockHandle } from './BlockHandle'
import { BlockKeys } from './blockKeys'
import { Drawing } from './drawingNode'
import { EditorToolbar } from './EditorToolbar'
import { normalizeLinkUrl } from './linkUrl'
import { scrollCaretAboveKeyboard, useKeyboardInset } from './keyboardInset'
import { NoteLink } from './noteLink'
import { NoteLinkMenu } from './NoteLinkMenu'
import { PageQuote, parsePageNumber } from './pageQuote'
import { SlashMenu } from './SlashMenu'
import { Subpage } from './subpage'
import { keepSelection, MOD } from './toolbarUtils'
import styles from './NoteEditor.module.css'

export interface NoteEditorProps {
  value: unknown
  onChange: (value: unknown, plainText: string) => void
  placeholder?: string
  /** Id of the note being edited; excluded from the `[[` suggestions. */
  noteId?: string
  /** Opens a sub-page after "/sayfa" created it (default: navigate to /notes/:id). The side panel overrides this. */
  onOpenSubpage?: (id: string) => void
  /** Imperative handle for programmatic edits (e.g. quotes sent from the PDF split view). */
  editorRef?: Ref<NoteEditorHandle>
}

export interface NoteEditorHandle {
  /** Appends a page quote (and an empty paragraph to continue in) at the end of the document. */
  insertPageQuote: (quote: { text: string; page: number }) => void
  /** Replaces the whole document (used to load an external change). Does not emit onChange. */
  setContent: (value: unknown) => void
  focus: () => void
  /** Puts the caret at the very start of the body (Enter / ArrowDown in the title). */
  focusStart: () => void
}

const FOCUS_KEY = 'akademik-not:editor-focus'
/** Documents larger than this (ProseMirror size) coalesce onChange so typing stays cheap. */
const LARGE_DOC_SIZE = 20_000
const LARGE_DOC_DELAY = 200
/** Space kept between the caret line and the docked toolbar / keyboard (px). */
const CARET_RESERVE = 84
const BUBBLE_HIGHLIGHT = '#fff3b0'

function readFocusMode(): boolean {
  try {
    return localStorage.getItem(FOCUS_KEY) === '1'
  } catch {
    return false
  }
}

export function NoteEditor({ value, onChange, placeholder, noteId, onOpenSubpage, editorRef: handleRef }: NoteEditorProps) {
  const prompt = usePrompt()
  const toast = useToast()
  const navigate = useNavigate()
  const navigateRef = useRef(navigate)
  const openSubpageRef = useRef<(id: string) => void>((id) => navigate(`/notes/${id}`))
  const onChangeRef = useRef(onChange)
  const tipRef = useRef<Editor | null>(null)
  const promptRef = useRef(prompt)
  const toastRef = useRef(toast)
  const dirty = useRef(false)
  const timer = useRef<number | undefined>(undefined)
  const linkRef = useRef<() => void>(() => undefined)
  const slashKeyRef = useRef<(e: KeyboardEvent) => boolean>(() => false)
  const linkKeyRef = useRef<(e: KeyboardEvent) => boolean>(() => false)
  const [focusMode, setFocusMode] = useState(readFocusMode)
  const lastPointer = useRef('')
  const boxRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    onChangeRef.current = onChange
    promptRef.current = prompt
    toastRef.current = toast
    navigateRef.current = navigate
    openSubpageRef.current = onOpenSubpage ?? ((id) => navigate(`/notes/${id}`))
  }, [onChange, prompt, toast, navigate, onOpenSubpage])

  /** Emit the current document if there are unreported changes. */
  const flush = useCallback(() => {
    window.clearTimeout(timer.current)
    const e = tipRef.current
    if (!dirty.current || !e || e.isDestroyed) return
    dirty.current = false
    onChangeRef.current(e.getJSON(), e.getText({ blockSeparator: '\n' }))
  }, [])

  const editLink = useCallback(async () => {
    const e = tipRef.current
    if (!e) return
    const prev = (e.getAttributes('link').href as string | undefined) ?? ''
    const input = await promptRef.current({
      title: prev ? 'Bağlantıyı düzenle' : 'Bağlantı ekle',
      message: prev ? 'Adresi boş bırakırsanız bağlantı kaldırılır.' : undefined,
      label: 'Adres (URL)',
      placeholder: 'https://',
      defaultValue: prev,
      allowEmpty: true,
      confirmLabel: 'Tamam',
      validate: (v) =>
        v.trim() === '' || normalizeLinkUrl(v).ok
          ? null
          : 'Geçerli bir web adresi girin (javascript: gibi adresler desteklenmez).',
    })
    if (input === null || e.isDestroyed) return
    if (input.trim() === '') {
      e.chain().focus().extendMarkRange('link').unsetLink().run()
      return
    }
    const result = normalizeLinkUrl(input)
    if (!result.ok) return
    if (e.state.selection.empty && !e.isActive('link')) {
      e.chain()
        .focus()
        .insertContent({ type: 'text', text: result.url, marks: [{ type: 'link', attrs: { href: result.url } }] })
        .run()
    } else {
      e.chain().focus().extendMarkRange('link').setLink({ href: result.url }).run()
    }
  }, [])

  /** "/sayfa": creates a child note, puts a row for it at the caret and opens it. */
  const newSubpage = useCallback(async () => {
    const e = tipRef.current
    if (!e || !noteId) return
    try {
      const { note } = await createPage(noteId)
      if (e.isDestroyed) return
      e.chain()
        .focus()
        .insertContent([{ type: 'subpage', attrs: { noteId: note.id } }, { type: 'paragraph' }])
        .run()
      flush()
      openSubpageRef.current(note.id)
    } catch {
      toast.error('Sayfa oluşturulamadı.')
    }
  }, [noteId, flush, toast])

  const askPageNumber = useCallback(async () => {
    const e = tipRef.current
    if (!e) return
    const current = e.getAttributes('pageQuote').page as number | null | undefined
    const input = await promptRef.current({
      title: 'Sayfa numarası',
      message: 'Alıntının alındığı sayfa. Boş bırakırsanız sayfa numarası gösterilmez.',
      label: 'Sayfa',
      defaultValue: current ? String(current) : '',
      allowEmpty: true,
      confirmLabel: 'Tamam',
      validate: (v) => (v.trim() === '' || parsePageNumber(v) !== null ? null : 'Geçerli bir sayfa numarası girin.'),
    })
    if (input === null || e.isDestroyed) return
    e.chain().focus().setPageQuotePage(parsePageNumber(input)).run()
  }, [])

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ link: { openOnClick: false, autolink: true } }),
      Extension.create({
        name: 'linkShortcut',
        addKeyboardShortcuts() {
          return {
            'Mod-k': () => {
              linkRef.current()
              return true
            },
          }
        },
      }),
      Placeholder.configure({ placeholder: placeholder ?? 'Notunuzu yazın… ( / ile komutlar)' }),
      CharacterCount,
      Highlight.configure({ multicolor: true }),
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      Table.configure({ resizable: false }),
      TableRow,
      TableHeader,
      TableCell,
      TaskList,
      TaskItem.configure({ nested: true }),
      BlockKeys,
      PageQuote,
      Drawing,
      Subpage.configure({
        onOpen: (id) => openSubpageRef.current(id),
        className: styles.subpage,
        missingClassName: styles.subpageMissing,
        iconClassName: styles.subpageIcon,
        labelClassName: styles.subpageLabel,
      }),
      NoteLink.configure({
        onNavigate: (id) => navigateRef.current(`/notes/${id}`),
        className: styles.noteLink,
        missingClassName: styles.noteLinkMissing,
      }),
    ],
    content: toEditorDoc(value),
    immediatelyRender: false,
    editorProps: {
      attributes: { lang: 'tr', spellcheck: 'true', 'aria-label': 'Not içeriği' },
      handleKeyDown: (_view, event) => linkKeyRef.current(event) || slashKeyRef.current(event),
      handlePaste: (view, event) => {
        const text = event.clipboardData?.getData('text/plain') ?? ''
        const html = event.clipboardData?.getData('text/html') ?? ''
        if (html.trim() || view.state.selection.$from.parent.type.spec.code || !looksLikeMarkdown(text)) {
          return false
        }
        const from = view.state.selection.from
        window.setTimeout(() => {
          const current = tipRef.current
          if (!current || current.isDestroyed) return
          const after = view.state.doc
          const to = view.state.selection.from
          toastRef.current.info('Markdown algılandı.', {
            action: {
              label: 'Biçimlendir',
              onClick: () => {
                const e = tipRef.current
                if (!e || e.isDestroyed) return
                if (e.state.doc !== after) {
                  toastRef.current.info('Not değişti; biçimlendirilemedi.')
                  return
                }
                e.chain().focus().insertContentAt({ from, to }, markdownToDoc(text).content as unknown[]).run()
              },
            },
          })
        }, 0)
        return false
      },
      handleDOMEvents: {
        // Ctrl/Cmd+K belongs to the editor (insert link): never let the global search shortcut see it.
        keydown: (_view, event) => {
          if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') event.stopPropagation()
          return false
        },
        pointerdown: (_view, event) => {
          lastPointer.current = (event as PointerEvent).pointerType
          return false
        },
        // A stylus on selected text never starts a drag-and-drop move (it would fight text selection).
        dragstart: (_view, event) => {
          if (lastPointer.current !== 'pen') return false
          event.preventDefault()
          return true
        },
        blur: () => {
          flush()
          return false
        },
      },
    },
    onUpdate: ({ editor: e }) => {
      dirty.current = true
      if (e.state.doc.content.size < LARGE_DOC_SIZE) {
        flush()
      } else {
        window.clearTimeout(timer.current)
        timer.current = window.setTimeout(flush, LARGE_DOC_DELAY)
      }
    },
  })

  useEffect(() => {
    tipRef.current = editor
    linkRef.current = () => void editLink()
  }, [editor, editLink])

  useImperativeHandle(
    handleRef,
    () => ({
      insertPageQuote: ({ text, page }) => {
        const e = tipRef.current
        const body = text.trim().replace(/\s+/g, ' ')
        if (!e || e.isDestroyed || !body) return
        const doc = e.state.doc
        const last = doc.lastChild
        // Replace a trailing empty paragraph so quotes do not drift apart.
        const from = last && last.type.name === 'paragraph' && last.childCount === 0 ? doc.content.size - last.nodeSize : doc.content.size
        e.chain()
          .insertContentAt({ from, to: doc.content.size }, [
            { type: 'pageQuote', attrs: { page }, content: [{ type: 'text', text: body }] },
            { type: 'paragraph' },
          ])
          .focus('end')
          .scrollIntoView()
          .run()
      },
      setContent: (v) => {
        const e = tipRef.current
        if (!e || e.isDestroyed) return
        dirty.current = false
        e.commands.setContent(toEditorDoc(v), { emitUpdate: false })
      },
      focus: () => tipRef.current?.commands.focus(),
      focusStart: () => {
        const e = tipRef.current
        if (e && !e.isDestroyed) e.chain().focus('start').scrollIntoView().run()
      },
    }),
    [],
  )

  // On-screen keyboard: keep the caret line visible above it (and above the docked toolbar).
  const inset = useKeyboardInset()
  useEffect(() => {
    if (!editor || inset === 0) return
    const reveal = () => {
      if (editor.isDestroyed || !editor.isFocused) return
      try {
        const caret = editor.view.coordsAtPos(editor.state.selection.head)
        scrollCaretAboveKeyboard(editor.view.dom, caret.bottom, CARET_RESERVE)
      } catch {
        /* position not in the document */
      }
    }
    reveal()
    editor.on('selectionUpdate', reveal)
    editor.on('update', reveal)
    return () => {
      editor.off('selectionUpdate', reveal)
      editor.off('update', reveal)
    }
  }, [editor, inset])

  // Never leave unreported edits behind (tab hidden, app switched, page closed, unmount).
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') flush()
    }
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', flush)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('pagehide', flush)
      flush()
    }
  }, [flush])

  const toggleFocus = () => {
    const next = !focusMode
    setFocusMode(next)
    try {
      localStorage.setItem(FOCUS_KEY, next ? '1' : '0')
    } catch {
      /* ignore */
    }
  }

  const [slashOpen, setSlashOpen] = useState(false)

  if (!editor) return <div className={styles.root} />

  return (
    <div className={`${styles.root} ${focusMode ? styles.focusMode : ''}`} data-slash-open={slashOpen || undefined}>
      <EditorToolbar editor={editor} onLink={() => void editLink()} onEditPageQuote={() => void askPageNumber()} />
      <div ref={boxRef} className={styles.contentBox} data-block-box="">
        <EditorContent editor={editor} className={styles.content} />
        {editor.isEditable && <BlockHandle editor={editor} boxRef={boxRef} />}
      </div>
      <BubbleBar editor={editor} onLink={() => void editLink()} />
      <NoteLinkMenu editor={editor} noteId={noteId} keyHandlerRef={linkKeyRef} />
      <SlashMenu
        editor={editor}
        keyHandlerRef={slashKeyRef}
        onOpenChange={setSlashOpen}
        onPageQuote={() => void askPageNumber()}
        onNewPage={noteId ? () => void newSubpage() : undefined}
      />
      <EditorFooter editor={editor} focusMode={focusMode} onToggleFocus={toggleFocus} />
    </div>
  )
}

function BubbleBar({ editor, onLink }: { editor: Editor; onLink: () => void }) {
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive('bold'),
      italic: e.isActive('italic'),
      highlight: e.isActive('highlight'),
      link: e.isActive('link'),
    }),
  })
  const coarse = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches
  return (
    <BubbleMenu
      editor={editor}
      className={styles.bubble}
      // On touch screens the native callout sits above the selection, so open below it.
      // The offset also clears the selection handles that Android draws under the selection.
      options={{ placement: coarse ? 'bottom' : 'top', offset: coarse ? 40 : 10, shift: { padding: 8 } }}
      shouldShow={({ editor: e, from, to }) =>
        from !== to && e.isEditable && e.isFocused && !e.isActive('codeBlock') && !e.isActive('image')
      }
    >
      <IconButton
        label={`Kalın (${MOD}+B)`}
        icon={<Icon icon={BoldIcon} size={18} />}
        pressed={s.bold}
        {...keepSelection}
        onClick={() => editor.chain().focus().toggleBold().run()}
      />
      <IconButton
        label={`İtalik (${MOD}+I)`}
        icon={<Icon icon={ItalicIcon} size={18} />}
        pressed={s.italic}
        {...keepSelection}
        onClick={() => editor.chain().focus().toggleItalic().run()}
      />
      <IconButton
        label="Vurgula"
        icon={<Icon icon={HighlightIcon} size={18} />}
        pressed={s.highlight}
        {...keepSelection}
        onClick={() =>
          s.highlight
            ? editor.chain().focus().unsetHighlight().run()
            : editor.chain().focus().setHighlight({ color: BUBBLE_HIGHLIGHT }).run()
        }
      />
      <IconButton
        label={`Bağlantı (${MOD}+K)`}
        icon={<Icon icon={LinkIcon} size={18} />}
        pressed={s.link}
        {...keepSelection}
        onClick={onLink}
      />
    </BubbleMenu>
  )
}

function EditorFooter({
  editor,
  focusMode,
  onToggleFocus,
}: {
  editor: Editor
  focusMode: boolean
  onToggleFocus: () => void
}) {
  const counts = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      words: e.storage.characterCount.words() as number,
      chars: e.storage.characterCount.characters() as number,
    }),
  })
  return (
    <div className={styles.footer}>
      <span className={styles.count} aria-live="off">
        {counts.words.toLocaleString('tr-TR')} kelime · {counts.chars.toLocaleString('tr-TR')} karakter
      </span>
      <IconButton
        label={focusMode ? 'Odak modundan çık' : 'Odak modu: araç çubuğunu gizle'}
        icon={<Icon icon={FocusIcon} size={18} />}
        size="sm"
        pressed={focusMode}
        onClick={onToggleFocus}
      />
    </div>
  )
}
