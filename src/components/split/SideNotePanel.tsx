import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { journalEdit, settleJournal } from '../notes/draftJournal'
import { flushAllAutosaves, useAutosave, type SaveStatus } from '../notes/useAutosave'
import { Button, CloseIcon, IconButton, PlusIcon, useToast } from '../ui'
import { NoteEditor, type NoteEditorHandle } from '../../features/editor'
import { createNote, db, discardNoteIfEmpty, getNote, useNotesBySource, type Note } from '../../data'
import { appendPageQuote, type QuoteRequest } from './quote'
import styles from './split.module.css'

type Patch = Partial<Omit<Note, 'id' | 'createdAt'>>

const lastKey = (sourceId: string) => `akademik-not:split-note:${sourceId}`

function statusText(s: SaveStatus): string {
  return s === 'saving' ? 'Kaydediliyor…' : s === 'saved' ? 'Kaydedildi' : s === 'error' ? 'Kaydedilemedi' : ''
}

interface EditorProps {
  note: Note
  request: QuoteRequest | null
  onRequestDone: (id: number) => void
  onJumpToPage?: (page: number) => void
}

/** Edits one note with the same autosave + journal pattern as NotePage. */
function SideNoteEditor({ note, request, onRequestDone, onJumpToPage }: EditorProps) {
  const toast = useToast()
  const noteId = note.id
  const [title, setTitle] = useState(note.title)
  const [content, setContent] = useState<unknown>(note.content)
  const [rev, setRev] = useState(0) // bumping it remounts the (uncontrolled) editor with `content`
  const latest = useRef({ content: note.content, plainText: note.plainText })
  const editorHandle = useRef<NoteEditorHandle | null>(null)

  const write = useCallback(
    async (patch: Patch) => {
      const startedAt = Date.now()
      const updated = await db.notes.update(noteId, { ...patch, updatedAt: startedAt })
      if (updated === 0) throw new Error('note-missing')
      settleJournal(noteId, startedAt)
    },
    [noteId],
  )
  const errorToast = useRef<string | null>(null)
  const autosave = useAutosave<Patch>(write, {
    isFatal: (e) => e instanceof Error && e.message === 'note-missing',
    onStatus: (status) => {
      if (status === 'error' && !errorToast.current) errorToast.current = toast.error('Not kaydedilemedi — tekrar deneniyor', { duration: 0 })
      else if (status === 'saved' && errorToast.current) {
        toast.dismiss(errorToast.current)
        errorToast.current = null
      }
    },
  })
  const { flush, status } = autosave
  const autosaveSave = autosave.save
  const save = useCallback(
    (patch: Patch) => {
      journalEdit(noteId, patch)
      autosaveSave(patch)
    },
    [noteId, autosaveSave],
  )

  // Append a page quote requested from the PDF: write it through autosave and remount the editor.
  const handled = useRef(-1)
  const mountedAt = useRef(Date.now())
  useEffect(() => {
    if (!request || handled.current === request.id) return
    handled.current = request.id
    // Preferred: insert into the mounted editor (keeps caret and scroll; its onChange saves).
    // A freshly mounted editor may not be created yet (the handle then silently ignores the call).
    if (editorHandle.current && Date.now() - mountedAt.current > 800) {
      editorHandle.current.insertPageQuote({ text: request.text, page: request.page })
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
      <input
        className={styles.title}
        placeholder="Başlıksız not"
        aria-label="Not başlığı"
        value={title}
        onChange={(e) => {
          setTitle(e.target.value)
          save({ title: e.target.value })
        }}
      />
      <div className={styles.status} aria-live="polite">
        {statusText(status)}
      </div>
      <NoteEditor
        key={rev}
        editorRef={editorHandle}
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
  onClose: () => void
  onJumpToPage?: (page: number) => void
  /** Fires when the note shown in the panel changes. */
  onNoteChange?: (noteId: string | null) => void
}

export function SideNotePanel({ sourceId, request, onRequestDone, onClose, onJumpToPage, onNoteChange }: PanelProps) {
  const toast = useToast()
  const notes = useNotesBySource(sourceId)
  const [current, setCurrent] = useState<Note | null | undefined>(undefined)
  // A blank note left behind ("Yeni not" then switched away / closed) is removed right away.
  const openId = useRef<string | null>(null)
  useEffect(
    () => () => {
      const id = openId.current
      if (id) void flushAllAutosaves().then(() => discardNoteIfEmpty(id)).catch(() => undefined)
    },
    [],
  )

  const select = useCallback(
    async (id: string | null) => {
      await flushAllAutosaves() // so the freshly loaded copy includes the last edit
      const prev = openId.current
      if (prev && prev !== id) await discardNoteIfEmpty(prev).catch(() => false)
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

  const newNote = useCallback(async () => {
    try {
      const n = await createNote({ sourceId, kind: 'free' })
      await select(n.id)
    } catch {
      toast.error('Not oluşturulamadı.')
    }
  }, [sourceId, select, toast])

  // First load: last used note of this source, else the first one.
  const started = useRef(false)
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
    void select(id)
  }, [notes, sourceId, select])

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
  useEffect(() => {
    onNoteChange?.(currentId)
  }, [currentId, onNoteChange])

  const options = notes ?? []
  return (
    <>
      <div className={styles.head}>
        <select
          className={styles.picker}
          aria-label="Not seç"
          value={current?.id ?? ''}
          onChange={(e) => void select(e.target.value || null)}
        >
          {!current && <option value="">Not seçin…</option>}
          {options.map((n) => (
            <option key={n.id} value={n.id}>
              {n.pageStart ? `s. ${n.pageStart} · ` : ''}
              {n.title.trim() || n.plainText.trim().slice(0, 40) || 'Başlıksız not'}
            </option>
          ))}
        </select>
        <Button variant="secondary" icon={<PlusIcon size={16} />} onClick={() => void newNote()}>
          Yeni not
        </Button>
        {current && (
          <Link className={styles.fullLink} to={`/notes/${current.id}`}>
            Notu tam ekranda aç
          </Link>
        )}
        <IconButton label="Not panelini kapat" icon={<CloseIcon size={18} />} onClick={onClose} />
      </div>
      {current ? (
        <SideNoteEditor key={current.id} note={current} request={request} onRequestDone={onRequestDone} onJumpToPage={onJumpToPage} />
      ) : (
        <div className={styles.empty}>{current === undefined ? 'Yükleniyor…' : 'Bu kaynak için bir not seçin ya da yeni not oluşturun.'}</div>
      )}
    </>
  )
}
