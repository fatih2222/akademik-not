import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { isQuotaError, STORAGE_FULL_MESSAGE } from '../shell/storageFull'
import { useNavigate } from 'react-router-dom'
import { NOTE_KIND_LABELS, createNote, useAllTags, useSource, type NoteKind } from '../../data'
import { OcrCaptureDialog } from '../../features/ocr'
import { plainTextToDoc } from '../notes/content'
import { splitTitleBody } from '../notes/autoTitle'
import { activeHashtag, completeHashtag, parseHashtags, suggestTags } from '../notes/hashtags'
import { PageRangeInput } from '../notes/PageRangeInput'
import { formatPageRange, parsePageRange } from '../notes/pageRange'
import { SourcePicker } from '../notes/SourcePicker'
import styles from './NoteComposer.module.css'
import { Button, Dialog, Field, SegmentedControl, Textarea, useConfirm, useToast } from '../ui'

/** Options for opening the single, app-wide "+ Not" composer. */
export interface ComposeOptions {
  sourceId?: string | null
  pageStart?: number
  pageEnd?: number
  kind?: NoteKind
  collectionIds?: string[]
  /** Prefilled note body (e.g. text shared from another app). */
  initialText?: string
}

interface ComposerApi {
  open: (opts?: ComposeOptions) => void
}

const LAST_KEY = 'akademik-not:composerLast'
const LAST_TTL = 30 * 60 * 1000

interface LastUsed {
  sourceId: string | null
  kind: NoteKind
  page: string
  at: number
}

/** Last used source/kind/page, kept for 30 minutes so consecutive quotes need no re-selection. */
function readLast(): LastUsed | null {
  try {
    const v = JSON.parse(localStorage.getItem(LAST_KEY) ?? 'null') as LastUsed | null
    return v && Date.now() - v.at < LAST_TTL ? v : null
  } catch {
    return null
  }
}

function writeLast(v: Omit<LastUsed, 'at'>) {
  try {
    localStorage.setItem(LAST_KEY, JSON.stringify({ ...v, at: Date.now() }))
  } catch {
    /* ignore */
  }
}

const ComposerContext = createContext<ComposerApi | null>(null)

const KIND_OPTIONS = (['quote', 'thought', 'summary', 'free'] as NoteKind[]).map((k) => ({
  value: k,
  label: NOTE_KIND_LABELS[k],
}))

/**
 * CONTRACT (stable): `NoteComposerProvider` is mounted once in AppProviders; anything calls
 * `useNoteComposer().open({ sourceId, pageStart, kind, collectionIds })`.
 * Nothing is written to the DB until the user saves.
 */
export function NoteComposerProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<{ id: number; opts: ComposeOptions } | null>(null)
  const counter = useRef(0)
  const open = useCallback((opts: ComposeOptions = {}) => {
    counter.current += 1
    setSession({ id: counter.current, opts })
  }, [])
  const api = useMemo(() => ({ open }), [open])
  return (
    <ComposerContext.Provider value={api}>
      {children}
      {session && <ComposerDialog key={session.id} opts={session.opts} onClose={() => setSession(null)} />}
    </ComposerContext.Provider>
  )
}

function ComposerDialog({ opts, onClose }: { opts: ComposeOptions; onClose: () => void }) {
  const navigate = useNavigate()
  const toast = useToast()
  // Only fall back to the remembered values when the caller did not choose a source itself.
  const [last] = useState(() => (opts.sourceId === undefined ? readLast() : null))
  const [sourceId, setSourceId] = useState<string | null>(opts.sourceId ?? last?.sourceId ?? null)
  const source = useSource(sourceId ?? undefined)
  const [pageEdit, setPageEdit] = useState<{ start: number | undefined; end: number | undefined } | null>(() => {
    if (opts.pageStart !== undefined || !last?.sourceId) return null
    const r = parsePageRange(last.page)
    return r.error ? null : { start: r.start, end: r.end }
  })
  const [pageError, setPageError] = useState<string | null>(null)
  // "Kaydet ve yenisi" clears the page; it then follows the reader's current page (or the opening page).
  const [pageCleared, setPageCleared] = useState(false)
  const [kindEdit, setKindEdit] = useState<NoteKind | null>(opts.kind ? null : (last?.kind ?? null))
  const formRef = useRef<HTMLDivElement>(null)
  const [text, setText] = useState(opts.initialText ?? '')
  const [busy, setBusy] = useState(false)
  const [ocrOpen, setOcrOpen] = useState(false)

  // A remembered source may have been deleted meanwhile.
  const gone = sourceId !== null && source !== undefined && (source === null || !!source.deletedAt)
  useEffect(() => {
    if (gone) setSourceId(null)
  }, [gone])

  const initialPage = pageCleared ? (source?.currentPage ?? opts.pageStart) : (opts.pageStart ?? source?.currentPage)
  const pageStart = pageEdit ? pageEdit.start : initialPage || undefined
  const pageEnd = pageEdit ? pageEdit.end : pageCleared ? undefined : opts.pageEnd
  const kind = kindEdit ?? opts.kind ?? (sourceId ? 'quote' : 'free')
  const body = text.trim()
  const confirm = useConfirm()
  // Closing with typed text asks first (a stray Esc / Vazgeç must not lose a long quote).
  async function requestClose() {
    if (body && !busy) {
      const ok = await confirm({
        title: 'Not kaydedilmedi',
        message: 'Yazdığınız metin silinecek. Kaydetmeden kapatılsın mı?',
        tone: 'danger',
        confirmLabel: 'Kaydetmeden kapat',
      })
      if (!ok) return
    }
    onClose()
  }
  const noteText = splitTitleBody(body)
  const allTags = useAllTags()
  const partial = activeHashtag(text)
  const suggestions = partial === null ? [] : suggestTags((allTags ?? []).map((t) => t.tag), partial)

  async function save(openFullscreen: boolean, again = false) {
    if (busy || pageError) return
    if (!openFullscreen && !body) return
    setBusy(true)
    try {
      const note = await createNote({
        sourceId,
        kind,
        pageStart: sourceId ? pageStart : undefined,
        pageEnd: sourceId ? pageEnd : undefined,
        collectionIds: opts.collectionIds ?? [],
        ...(body ? { title: noteText.title, tags: parseHashtags(body), content: plainTextToDoc(noteText.body), plainText: noteText.body } : {}),
      })
      writeLast({ sourceId, kind, page: formatPageRange(pageStart, pageEnd) })
      if (again) {
        setText('')
        setPageEdit(null)
        setPageError(null)
        setPageCleared(true)
        setBusy(false)
        toast.success('Not kaydedildi')
        formRef.current?.querySelector('textarea')?.focus()
        return
      }
      onClose()
      if (openFullscreen) navigate(`/notes/${note.id}`)
      else toast.success('Not kaydedildi', { action: { label: 'Aç', onClick: () => navigate(`/notes/${note.id}`) } })
    } catch (e) {
      toast.error(isQuotaError(e) ? STORAGE_FULL_MESSAGE : 'Not kaydedilemedi. Lütfen tekrar deneyin.')
      setBusy(false)
    }
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault()
      void save(false, e.shiftKey)
    }
  }

  return (
    <>
      <Dialog
        open={!ocrOpen}
        onClose={() => void requestClose()}
        title="Yeni not"
        size="lg"
        footer={
          <>
            <Button variant="ghost" onClick={() => void requestClose()}>
              Vazgeç
            </Button>
            <Button onClick={() => void save(false, true)} disabled={busy || !body || !!pageError}>
              Kaydet ve yenisi
            </Button>
            <Button onClick={() => void save(true)} disabled={busy || !!pageError}>
              Tam ekranda aç
            </Button>
            <Button variant="primary" onClick={() => void save(false)} disabled={busy || !body || !!pageError}>
              Kaydet
            </Button>
          </>
        }
      >
        <div ref={formRef} onKeyDown={onKeyDown} className={styles.form} data-composer="">
          <div className={styles.row}>
            <Field label="Kaynak" className={styles.source}>
              <SourcePicker value={sourceId} onChange={setSourceId} />
            </Field>
            {sourceId && (
              <PageRangeInput
                className={styles.page}
                start={pageStart}
                end={pageEnd}
                onChange={(start, end, error) => {
                  setPageError(error)
                  if (!error) setPageEdit({ start, end })
                }}
              />
            )}
          </div>
          <SegmentedControl aria-label="Not türü" size="sm" options={KIND_OPTIONS} value={kind} onChange={setKindEdit} block />
          <Field label="Not" hideLabel>
            <Textarea
              data-autofocus
              rows={6}
              value={text}
              placeholder="Alıntıyı ya da düşünceyi yazın…"
              onChange={(e) => setText(e.target.value)}
            />
          </Field>
          {suggestions.length > 0 && (
            <div className={styles.suggest} aria-label="Etiket önerileri">
              {suggestions.map((t) => (
                <Button key={t} size="sm" variant="secondary" onClick={() => setText((p) => completeHashtag(p, t))}>
                  #{t}
                </Button>
              ))}
            </div>
          )}
          <div>
            <Button size="sm" variant="secondary" onClick={() => setOcrOpen(true)}>
              Fotoğraftan
            </Button>
          </div>
        </div>
      </Dialog>
      <OcrCaptureDialog
        open={ocrOpen}
        onClose={() => setOcrOpen(false)}
        onUse={(t) => {
          setText((prev) => (prev.trim() ? `${prev.trimEnd()}\n\n${t}` : t))
          setKindEdit('quote')
          setOcrOpen(false)
        }}
      />
    </>
  )
}

export function useNoteComposer(): ComposerApi {
  const ctx = useContext(ComposerContext)
  if (!ctx) throw new Error('useNoteComposer must be used inside NoteComposerProvider')
  return ctx
}
