import { useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react'
import { createPortal } from 'react-dom'
import { useEditorState } from '@tiptap/react'
import type { Editor } from '@tiptap/react'
import { Icon } from '../../components/ui'
import { createNote } from '../../data/repo'
import { db } from '../../data/db'
import { linkLabel, matchNoteLink, rankLinkCandidates, type LinkCandidate } from './noteLinkSuggest'
import { PlusIcon } from './editorIcons'
import styles from './NoteEditor.module.css'

interface LinkState {
  from: number
  to: number
  query: string
}

function readLink(editor: Editor): LinkState | null {
  const { selection } = editor.state
  if (!selection.empty) return null
  const $from = selection.$from
  const parent = $from.parent
  if (!parent.isTextblock || parent.type.name === 'codeBlock') return null
  const before = parent.textBetween(0, $from.parentOffset, undefined, '￼')
  const m = matchNoteLink(before)
  if (!m) return null
  return { from: $from.pos - m.length, to: $from.pos, query: m.query }
}

type Choice = { kind: 'create'; title: string } | { kind: 'note'; note: LinkCandidate }

export interface NoteLinkMenuProps {
  editor: Editor
  /** Id of the note being edited (excluded from the list). */
  noteId?: string
  keyHandlerRef: MutableRefObject<(e: KeyboardEvent) => boolean>
}

/** `[[` picker: suggests notes (and "create new") and inserts a `noteLink` node. */
export function NoteLinkMenu({ editor, noteId, keyHandlerRef }: NoteLinkMenuProps) {
  const link = useEditorState({ editor, selector: ({ editor: e }) => readLink(e) })
  const [dismissedAt, setDismissedAt] = useState<number | null>(null)
  const [activeState, setActiveState] = useState({ key: '', index: 0 })
  const [pool, setPool] = useState<LinkCandidate[]>([])
  const listRef = useRef<HTMLDivElement>(null)

  if (link === null && dismissedAt !== null) setDismissedAt(null)
  const open = link !== null && dismissedAt !== link.from

  // Load candidate notes once per opening (not a live query: typing must stay cheap).
  useEffect(() => {
    if (!open) return
    let cancelled = false
    void db.notes
      .filter((n) => !n.deletedAt)
      .toArray()
      .then((rows) => {
        if (cancelled) return
        setPool(rows.map((n) => ({ id: n.id, title: n.title, plainText: (n.plainText ?? '').slice(0, 4000), updatedAt: n.updatedAt })))
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [open])

  const query = link?.query ?? ''
  const choices = useMemo<Choice[]>(() => {
    if (!open) return []
    const out: Choice[] = []
    const t = query.trim()
    // Existing notes first, so [[Alf + Enter links the note "Alfa" instead of creating "Alf".
    for (const note of rankLinkCandidates(query, pool, 8, noteId)) out.push({ kind: 'note', note })
    if (t) out.push({ kind: 'create', title: t })
    return out
  }, [open, query, pool, noteId])

  const visible = open && choices.length > 0
  const key = link ? `${link.from}:${link.query}` : ''
  const active = activeState.key === key ? Math.min(activeState.index, Math.max(0, choices.length - 1)) : 0
  const setActive = (update: number | ((i: number) => number)) =>
    setActiveState((prev) => {
      const cur = prev.key === key ? prev.index : 0
      return { key, index: typeof update === 'function' ? update(cur) : update }
    })

  const from = link?.from
  const pos = useMemo(() => {
    if (!visible || from === undefined) return null
    try {
      const c = editor.view.coordsAtPos(from)
      const flip = c.bottom + 320 > window.innerHeight && c.top > 320
      return { x: Math.max(8, Math.min(c.left, window.innerWidth - 300)), y: flip ? c.top - 6 : c.bottom + 6, flip }
    } catch {
      return null
    }
  }, [visible, from, editor])

  const insert = (range: LinkState, id: string, label: string) => {
    editor
      .chain()
      .focus()
      .deleteRange({ from: range.from, to: range.to })
      .insertContent([{ type: 'noteLink', attrs: { noteId: id, label } }, { type: 'text', text: ' ' }])
      .run()
  }

  const choose = (choice: Choice) => {
    if (!link) return
    const range = link
    if (choice.kind === 'note') {
      insert(range, choice.note.id, linkLabel(choice.note.title))
    } else {
      void createNote({ title: choice.title }).then((n) => {
        if (!editor.isDestroyed) insert(range, n.id, linkLabel(n.title))
      })
    }
  }

  const state = useRef({ visible, choices, active, link, setActive })
  useEffect(() => {
    state.current = { visible, choices, active, link, setActive }
  })
  const chooseRef = useRef(choose)
  useEffect(() => {
    chooseRef.current = choose
  })
  useEffect(() => {
    keyHandlerRef.current = (e) => {
      const s = state.current
      if (!s.visible || !s.link) return false
      if (e.key === 'ArrowDown') {
        s.setActive((i) => (i + 1) % s.choices.length)
      } else if (e.key === 'ArrowUp') {
        s.setActive((i) => (i - 1 + s.choices.length) % s.choices.length)
      } else if (e.key === 'Enter' || e.key === 'Tab') {
        const c = s.choices[Math.min(s.active, s.choices.length - 1)]
        if (c) chooseRef.current(c)
      } else if (e.key === 'Escape') {
        setDismissedAt(s.link.from)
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
      aria-label="Not bağlantısı"
      style={{
        left: pos.x,
        top: pos.flip ? undefined : pos.y,
        bottom: pos.flip ? window.innerHeight - pos.y : undefined,
      }}
      onMouseDown={(e) => e.preventDefault()}
      onPointerDown={(e) => e.preventDefault()}
    >
      {choices.map((c, i) => (
        <div
          key={c.kind === 'create' ? 'create' : c.note.id}
          role="option"
          aria-selected={i === active}
          className={`${styles.slashItem} ${i === active ? styles.slashItemActive : ''}`}
          onMouseEnter={() => setActive(i)}
          onClick={() => choose(c)}
        >
          {c.kind === 'create' ? (
            <>
              <span className={styles.slashIcon}>
                <Icon icon={PlusIcon} size={18} />
              </span>
              <span className={styles.slashText}>
                <span className={styles.slashLabel}>Yeni not oluştur: {c.title}</span>
              </span>
            </>
          ) : (
            <span className={styles.slashText}>
              <span className={styles.slashLabel}>{linkLabel(c.note.title)}</span>
              {c.note.plainText.trim() && (
                <span className={styles.slashDesc}>{c.note.plainText.trim().replace(/\s+/g, ' ').slice(0, 60)}</span>
              )}
            </span>
          )}
        </div>
      ))}
    </div>,
    document.body,
  )
}
