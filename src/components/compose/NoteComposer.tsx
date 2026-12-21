import { createContext, useCallback, useContext, useMemo, useRef, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { isQuotaError, STORAGE_FULL_MESSAGE } from '../shell/storageFull'
import { createNote, db, type NoteKind } from '../../data'
import { plainTextToDoc } from '../notes/content'
import { splitTitleBody } from '../notes/autoTitle'
import { MARKDOWN_MAX_BYTES, markdownNote } from '../notes/markdownNote'
import { useToast } from '../ui'

/** Options for creating a note through the single, app-wide "+ Not" entry point. */
export interface ComposeOptions {
  sourceId?: string | null
  pageStart?: number
  pageEnd?: number
  /** Defaults to 'free'; 'quote' only when a caller (PDF quote) asks for it. */
  kind?: NoteKind
  collectionIds?: string[]
  /** Prefilled note body (e.g. text shared from another app). */
  initialText?: string
  /** Prefilled Markdown content to parse into a rich note (takes precedence over initialText). */
  initialMarkdown?: string
  /** Original file name used as fallback title when initialMarkdown has no H1 heading. */
  fileName?: string
}

interface ComposerApi {
  open: (opts?: ComposeOptions) => void
}

const ComposerContext = createContext<ComposerApi | null>(null)

/**
 * CONTRACT (stable): `NoteComposerProvider` is mounted once in AppProviders; anything calls
 * `useNoteComposer().open({ sourceId, pageStart, kind, collectionIds, initialText, initialMarkdown, fileName })`.
 * There is no dialog: the note is created right away as an empty page and opened at /notes/:id
 * with the title focused. An untouched empty page is removed again when the user leaves it.
 */
export function NoteComposerProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate()
  const toast = useToast()
  const busy = useRef(false)

  const open = useCallback(
    (opts: ComposeOptions = {}) => {
      if (busy.current) return
      busy.current = true
      void (async () => {
        try {
          const sourceId = opts.sourceId ?? null
          // A book note starts at the reader's current page unless the caller names one.
          const source = sourceId ? await db.sources.get(sourceId) : undefined
          const live = source && !source.deletedAt ? source : undefined
          const bookId = live ? sourceId : null
          const pageStart = bookId ? (opts.pageStart ?? live?.currentPage) || undefined : undefined
          const pageEnd = bookId && opts.pageStart !== undefined ? opts.pageEnd : undefined
          const md = opts.initialMarkdown?.trim() ? opts.initialMarkdown : null
          const parsedMd = md ? markdownNote(md, opts.fileName) : null
          const body = parsedMd ? '' : (opts.initialText?.trim() ?? '')
          const text = body ? splitTitleBody(body) : null
          const initialPayload = parsedMd
            ? { title: parsedMd.title, content: parsedMd.content, plainText: parsedMd.plainText }
            : text
              ? { title: text.title, content: plainTextToDoc(text.body), plainText: text.body }
              : {}
          const note = await createNote({
            sourceId: bookId,
            kind: opts.kind ?? 'free',
            pageStart,
            pageEnd,
            collectionIds: opts.collectionIds ?? [],
            ...initialPayload,
          })
          navigate(`/notes/${note.id}`)
        } catch (e) {
          toast.error(isQuotaError(e) ? STORAGE_FULL_MESSAGE : 'Not oluşturulamadı. Lütfen tekrar deneyin.')
        } finally {
          busy.current = false
        }
      })()
    },
    [navigate, toast],
  )
  const api = useMemo(() => ({ open }), [open])
  return <ComposerContext.Provider value={api}>{children}</ComposerContext.Provider>
}

export function useNoteComposer(): ComposerApi {
  const ctx = useContext(ComposerContext)
  if (!ctx) throw new Error('useNoteComposer must be used inside NoteComposerProvider')
  return ctx
}

/**
 * Batch-imports Markdown files as standalone notes.
 * Intentional exception to the composer's single-note open-and-edit flow.
 */
export async function importMarkdownFiles(files: File[]): Promise<{ created: number; skipped: string[] }> {
  let created = 0
  const skipped: string[] = []
  for (const file of files) {
    if (file.size > MARKDOWN_MAX_BYTES) {
      skipped.push(file.name)
      continue
    }
    try {
      const text = await file.text()
      const { title, content, plainText } = markdownNote(text, file.name)
      await createNote({
        sourceId: null,
        kind: 'free',
        collectionIds: [],
        title,
        content,
        plainText,
      })
      created++
    } catch {
      skipped.push(file.name)
    }
  }
  return { created, skipped }
}
