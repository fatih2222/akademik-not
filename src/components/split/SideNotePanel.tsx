import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { journalEdit, settleJournal } from '../notes/draftJournal'
import { decideExternalChange } from '../notes/externalChange'
import { flushAllAutosaves, useAutosave, type SaveStatus } from '../notes/useAutosave'
import { MovePageDialog } from '../pages'
import { CloseIcon, DropdownMenu, Icon, IconButton, PlusIcon, useToast, type MenuItem } from '../ui'
import { NoteEditor, type NoteEditorHandle } from '../../features/editor'
import { createNote, db, discardNoteIfEmpty, extractLinkedNoteIds, getNote, pageLabel, useNote, useNotesBySource, type Note, type NoteKind } from '../../data'
import { NotePicker } from './NotePicker'
import { PanelMeta } from './PanelMeta'
import { appendPageQuote, type QuoteRequest } from './quote'
import { ResizeIcon } from './splitIcons'
import styles from './split.module.css'

type Patch = Partial<Omit<Note, 'id' | 'createdAt'>>

const lastKey = (sourceId: string) => `akademik-not:split-note:${sourceId}`

function statusText(s: SaveStatus): string {
  return s === 'saving' ? 'Kaydediliyor…' : s === 'saved' ? 'Kaydedildi' : s === 'error' ? 'Kaydedilemedi' : ''
}

interface Crumb {
  id: string
  title: string
}

interface EditorProps {
  note: Note
  trail: Crumb[]
  request: QuoteRequest | null
  onRequestDone: (id: number) => void
  onJumpToPage?: (page: number) => void
  onOpenNote: (id: string) => void
  onNoteChanged: () => void
}

/** Edits one note with the same autosave + journal pattern as NotePage. */
function SideNoteEditor({ note, trail, request, onRequestDone, onJumpToPage, onOpenNote, onNoteChanged }: EditorProps) {
  const toast = useToast()
  const noteId = note.id
  const [title, setTitle] = useState(note.title)
  const titleNow = useRef(title)
  useEffect(() => {
    titleNow.current = title
  })
  const [content, setContent] = useState<unknown>(note.content)
  const [rev, setRev] = useState(0) // bumping it remounts the (uncontrolled) editor with `content`
  const latest = useRef({ content: note.content, plainText: note.plainText })
  const editorHandle = useRef<NoteEditorHandle | null>(null)
  const titleRef = useRef<HTMLTextAreaElement>(null)

  // The title wraps onto up to three lines instead of being cut off.
  useLayoutEffect(() => {
    const el = titleRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [title])

  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  const lastEditAt = useRef(0)
  const known = useRef(note.updatedAt)
  const errorToast = useRef<string | null>(null)
  const write = useCallback(
    async (patch: Patch) => {
      // A panel that was left while its saves kept failing must not overwrite what was written since.
      if (!mounted.current && errorToast.current && ((await db.notes.get(noteId))?.updatedAt ?? 0) > lastEditAt.current) return
      const startedAt = Date.now()
      known.current = Math.max(known.current, startedAt)
      const updated = await db.notes.update(noteId, {
        ...patch,
        updatedAt: startedAt,
      })
      if (updated === 0) throw new Error('note-missing')
      settleJournal(noteId, startedAt)
    },
    [noteId],
  )
  const autosave = useAutosave<Patch>(write, {
    isFatal: (e) => e instanceof Error && e.message === 'note-missing',
    onStatus: (status) => {
      if (status === 'error' && !errorToast.current)
        errorToast.current = toast.error('Not kaydedilemedi — tekrar deneniyor', { duration: 0 })
      else if (status === 'saved' && errorToast.current) {
        toast.dismiss(errorToast.current)
        errorToast.current = null
      }
    },
  })
  const { flush, status } = autosave
  const autosaveSave = autosave.save
  const save = useCallback(
    (edit: Patch) => {
      lastEditAt.current = Date.now()
      const patch = 'content' in edit ? { ...edit, linkedNoteIds: extractLinkedNoteIds(edit.content) } : edit
      journalEdit(noteId, patch)
      autosaveSave(patch)
    },
    [noteId, autosaveSave],
  )

  // Changed in another window: show that version; with unsaved text here, say so instead of overwriting silently.
  const stored = useNote(noteId)
  const { hasPending } = autosave
  useEffect(() => {
    if (!stored || stored.id !== noteId) return
    const action = decideExternalChange({
      dbUpdatedAt: stored.updatedAt,
      knownUpdatedAt: known.current,
      differs: stored.title !== titleNow.current || JSON.stringify(stored.content) !== JSON.stringify(latest.current.content),
      hasPending: hasPending(),
    })
    if (action === 'ignore') {
      if (stored.updatedAt > known.current && !hasPending()) known.current = stored.updatedAt
      return
    }
    known.current = stored.updatedAt
    if (action === 'conflict') {
      toast.info('Bu not başka bir pencerede de değiştirildi; bu penceredeki metin kaydediliyor.', { duration: 0 })
      return
    }
    latest.current = { content: stored.content, plainText: stored.plainText }
    setTitle(stored.title)
    setContent(stored.content)
    setRev((r) => r + 1)
  }, [stored, noteId, hasPending, toast])

  // Append a page quote requested from the PDF: write it through autosave and remount the editor.
  const handled = useRef(-1)
  const mountedAt = useRef(Date.now())
  useEffect(() => {
    if (!request || handled.current === request.id) return
    handled.current = request.id
    // Preferred: insert into the mounted editor (keeps caret and scroll; its onChange saves).
    // A freshly mounted editor may not be created yet (the handle then silently ignores the call).
    if (editorHandle.current && Date.now() - mountedAt.current > 800) {
      editorHandle.current.insertPageQuote({
        text: request.text,
        page: request.page,
      })
      onRequestDone(request.id)
      return
    }
    // Fallback: editor not mounted yet, rewrite the stored JSON and remount.
    const next = appendPageQuote(latest.current.content, request.page, request.text)
    const quote = `“${request.text.trim()}” (s. ${request.page})`
    const plainText = latest.current.plainText ? `${latest.current.plainText}\n${quote}` : quote
    latest.current = { content: next, plainText }
    save({ content: next, plainText })
    setContent(next)
    setRev((r) => r + 1)
    onRequestDone(request.id)
  }, [request, save, onRequestDone])

  return (
    <div
      className={styles.body}
      onBlur={() => void flush()}
      onClick={(e) => {
        // Tapping a page quote jumps the PDF to its page.
        const el = (e.target as HTMLElement).closest('blockquote[data-page]')
        const page = Number(el?.getAttribute('data-page'))
        if (onJumpToPage && page > 0 && window.getSelection()?.isCollapsed !== false) onJumpToPage(page)
      }}
    >
      <textarea
        ref={titleRef}
        className={styles.title}
        rows={1}
        placeholder="Başlıksız not"
        aria-label="Not başlığı"
        title={title || undefined}
        value={title}
        onChange={(e) => {
          const v = e.target.value.replace(/\n/g, ' ')
          setTitle(v)
          save({ title: v })
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return
          const el = e.currentTarget
          const atEnd = el.selectionStart === el.value.length && el.selectionEnd === el.value.length
          if (e.key === 'Enter') {
            e.preventDefault()
            if (!e.shiftKey) editorHandle.current?.focusStart()
          } else if (e.key === 'ArrowDown' && atEnd && !e.shiftKey) {
            e.preventDefault()
            editorHandle.current?.focusStart()
          }
        }}
      />
      <div className={styles.meta}>
        {trail.length > 0 && (
          <span className={styles.trail}>
            Üst not:{' '}
            {trail.map((c, i) => (
              <span key={c.id}>
                {i > 0 && ' › '}
                <button type="button" className={styles.crumb} onClick={() => onOpenNote(c.id)}>
                  {c.title}
                </button>
              </span>
            ))}
          </span>
        )}
        <PanelMeta note={note} onSaved={onNoteChanged} />
      </div>
      <div className={styles.status} aria-live="polite">
        {statusText(status)}
      </div>
      <NoteEditor
        key={rev}
        editorRef={editorHandle}
        noteId={noteId}
        onOpenSubpage={onOpenNote}
        value={content}
        placeholder="Notunuzu buraya yazın…"
        onChange={(c, plainText) => {
          latest.current = { content: c, plainText }
          save({ content: c, plainText })
        }}
      />
    </div>
  )
}

interface PanelProps {
  sourceId: string
  request: QuoteRequest | null
  onRequestDone: (id: number) => void
  /** Show this note (a tapped highlight in the reader) instead of leaving the book. */
  openRequest?: { id: number; noteId: string } | null
  onClose: () => void
  onJumpToPage?: (page: number) => void
  /** Fires when the note shown in the panel changes. */
  onNoteChange?: (note: { id: string; kind: NoteKind } | null) => void
  /** The page on screen in the reader; new notes get it as their page. */
  getPage?: () => number | undefined
  /** Landscape only: "Paneli boyutlandır" toggle. Leave out where the panel cannot be resized. */
  onToggleResize?: () => void
  resizing?: boolean
  /** New highlights are filed under the open note. */
  highlightsUnder: boolean
  onHighlightsUnderChange: (on: boolean) => void
}

export function SideNotePanel({
  sourceId,
  request,
  onRequestDone,
  openRequest,
  onClose,
  onJumpToPage,
  onNoteChange,
  getPage,
  onToggleResize,
  resizing,
  highlightsUnder,
  onHighlightsUnderChange,
}: PanelProps) {
  const toast = useToast()
  const notes = useNotesBySource(sourceId)
  const [current, setCurrent] = useState<Note | null | undefined>(undefined)
  const [dialog, setDialog] = useState<'move' | null>(null)
  // While a new note is being created the open note is inert, so keystrokes never land in it.
  const [makingNote, setMakingNote] = useState(false)
  const [trail, setTrail] = useState<Crumb[]>([])
  const rootRef = useRef<HTMLDivElement>(null)
  // A blank note left behind ("Yeni not" then switched away / closed) is removed right away.
  const openId = useRef<string | null>(null)
  useEffect(
    () => () => {
      const id = openId.current
      if (id)
        void flushAllAutosaves()
          .then((ok) => ok && discardNoteIfEmpty(id))
          .catch(() => undefined)
    },
    [],
  )

  const select = useCallback(
    async (id: string | null) => {
      const saved = await flushAllAutosaves() // so the freshly loaded copy includes the last edit
      const prev = openId.current
      if (saved && prev && prev !== id) await discardNoteIfEmpty(prev).catch(() => false)
      const n = id ? ((await getNote(id)) ?? null) : null
      setCurrent(n && !n.deletedAt ? n : null)
      openId.current = n && !n.deletedAt ? n.id : null
      try {
        if (n) localStorage.setItem(lastKey(sourceId), n.id)
      } catch {
        /* ignore */
      }
    },
    [sourceId],
  )

  /** A new book note (top level, or under `parentId`) on the page the reader is looking at. */
  const make = useCallback(
    async (parentId: string | null) => {
      let created = false
      setMakingNote(true)
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
      try {
        const page = getPage?.()
        const n = await createNote({
          sourceId,
          kind: 'free',
          ...(page ? { pageStart: page } : {}),
          ...(parentId ? { parentId, position: Date.now() } : {}),
        })
        await select(n.id)
        created = true
      } catch {
        toast.error('Not oluşturulamadı.')
      } finally {
        setMakingNote(false)
      }
      // The title is ready to type into (physical keyboard); wait for the editor to leave `inert`.
      if (created)
        window.setTimeout(() => {
          rootRef.current?.querySelector<HTMLTextAreaElement>('textarea[aria-label="Not başlığı"]')?.focus({ preventScroll: true })
        }, 60)
    },
    [sourceId, select, toast, getPage],
  )
  const newNote = useCallback(() => make(null), [make])

  // Re-read the open note after a dialog changed its page or place.
  const refresh = useCallback(async () => {
    const id = openId.current
    if (!id) return
    const n = await getNote(id)
    if (n && !n.deletedAt) setCurrent(n)
  }, [])

  // First load: last used note of this source, else the first one.
  const started = useRef(false)
  const handledOpen = useRef(0)
  useEffect(() => {
    if (started.current || notes === undefined) return
    started.current = true
    let id: string | null = null
    try {
      id = localStorage.getItem(lastKey(sourceId))
    } catch {
      /* ignore */
    }
    if (!id || !notes.some((n) => n.id === id)) id = notes[0]?.id ?? null
    if (openRequest) {
      handledOpen.current = openRequest.id
      id = openRequest.noteId
    }
    void select(id)
  }, [notes, sourceId, select, openRequest])

  // A highlight tapped in the reader while the panel is open.
  useEffect(() => {
    if (!openRequest || !started.current || handledOpen.current === openRequest.id) return
    handledOpen.current = openRequest.id
    void select(openRequest.noteId)
  }, [openRequest, select])

  // A quote arrived but no note is open yet: make one.
  const creating = useRef(false)
  useEffect(() => {
    if (!request || current !== null || creating.current) return
    creating.current = true
    void newNote().finally(() => {
      creating.current = false
    })
  }, [request, current, newNote])

  const currentId = current?.id ?? null
  const currentKind = current?.kind ?? null
  useEffect(() => {
    onNoteChange?.(currentId && currentKind ? { id: currentId, kind: currentKind } : null)
  }, [currentId, currentKind, onNoteChange])

  // "Üst not: A › B": the chain above the open note.
  const parentId = current?.parentId ?? null
  useEffect(() => {
    let live = true
    void (async () => {
      const chain: Crumb[] = []
      let cursor = parentId
      for (let guard = 0; cursor && guard < 8; guard++) {
        const p = await db.notes.get(cursor)
        if (!p || p.deletedAt) break
        chain.unshift({ id: p.id, title: pageLabel(p) })
        cursor = p.parentId ?? null
      }
      if (live) setTrail(chain)
    })()
    return () => {
      live = false
    }
  }, [parentId])

  // Ctrl+Enter: sub-note of the open note; Ctrl+Shift+Enter: new top-level note. Captured natively so
  // the editor's own Ctrl+Enter (hard break / leave code block) does not run first.
  const makeRef = useRef(make)
  const idRef = useRef(currentId)
  useEffect(() => {
    makeRef.current = make
    idRef.current = currentId
  })
  useEffect(() => {
    const el = rootRef.current
    if (!el) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || !(e.ctrlKey || e.metaKey) || e.altKey) return
      e.preventDefault()
      e.stopPropagation()
      void makeRef.current(e.shiftKey ? null : idRef.current)
    }
    el.addEventListener('keydown', onKey, true)
    return () => el.removeEventListener('keydown', onKey, true)
  }, [])

  const options = notes ?? []
  const currentLabel = current ? pageLabel(current) : ''
  const short = currentLabel.length > 26 ? `${currentLabel.slice(0, 26)}…` : currentLabel
  const plusItems: MenuItem[] = [
    {
      label: 'Yeni not',
      hint: 'Ctrl+Shift+Enter',
      onSelect: () => void make(null),
    },
    ...(current
      ? [
          {
            label: `“${short}” altına alt not`,
            hint: 'Ctrl+Enter',
            onSelect: () => void make(current.id),
          },
        ]
      : []),
  ]
  const moreItems: MenuItem[] = current
    ? [
        { label: 'Taşı…', onSelect: () => setDialog('move') },
        { label: 'Notu tam ekranda aç', to: `/notes/${current.id}` },
        { type: 'separator' },
        {
          label: 'Vurguları açık notun altına ekle',
          hint: highlightsUnder ? 'Açık' : 'Kapalı',
          onSelect: () => onHighlightsUnderChange(!highlightsUnder),
        },
      ]
    : [
        {
          label: 'Vurguları açık notun altına ekle',
          hint: highlightsUnder ? 'Açık' : 'Kapalı',
          onSelect: () => onHighlightsUnderChange(!highlightsUnder),
        },
      ]

  return (
    <div className={styles.panelRoot} ref={rootRef}>
      <div className={styles.head}>
        <NotePicker notes={options} currentId={currentId} onSelect={(id) => void select(id)} />
        {current ? (
          <DropdownMenu
            label="Yeni not"
            items={plusItems}
            trigger={({ open, toggle, id, ref }) => (
              <IconButton
                ref={ref}
                size="sm"
                label="Yeni not"
                icon={<PlusIcon size={18} />}
                aria-haspopup="menu"
                aria-expanded={open}
                aria-controls={open ? id : undefined}
                pressed={undefined}
                onClick={toggle}
              />
            )}
          />
        ) : (
          <IconButton size="sm" label="Yeni not" icon={<PlusIcon size={18} />} onClick={() => void newNote()} />
        )}
        {onToggleResize && (
          <IconButton
            size="sm"
            label="Paneli boyutlandır"
            icon={<Icon icon={ResizeIcon} size={18} />}
            pressed={!!resizing}
            onClick={onToggleResize}
          />
        )}
        <DropdownMenu label="Not menüsü" items={moreItems} />
        <IconButton size="sm" label="Not panelini kapat" icon={<CloseIcon size={18} />} onClick={onClose} />
      </div>
      {current ? (
        <div className={styles.editorWrap} inert={makingNote}>
          <SideNoteEditor
            key={current.id}
            note={current}
            trail={trail}
            request={request}
            onRequestDone={onRequestDone}
            onJumpToPage={onJumpToPage}
            onOpenNote={(id) => void select(id)}
            onNoteChanged={() => void refresh()}
          />
        </div>
      ) : (
        <div className={styles.empty}>
          {current === undefined ? 'Yükleniyor…' : 'Bu kaynak için bir not seçin ya da yeni not oluşturun.'}
        </div>
      )}
      {dialog === 'move' && current && (
        <MovePageDialog
          noteId={current.id}
          currentParentId={current.parentId ?? null}
          open
          onClose={() => {
            setDialog(null)
            void refresh()
          }}
        />
      )}
    </div>
  )
}
