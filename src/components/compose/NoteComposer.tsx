import { createContext, useCallback, useContext, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { NOTE_KIND_LABELS, createNote, useSource, type NoteKind } from '../../data'
import { OcrCaptureDialog } from '../../features/ocr'
import { plainTextToDoc } from '../notes/content'
import { parsePage } from '../notes/pageRange'
import { SourcePicker } from '../notes/SourcePicker'
import styles from './NoteComposer.module.css'
import { Button, Dialog, Field, Input, SegmentedControl, Textarea, useToast } from '../ui'

/** Options for opening the single, app-wide "+ Not" composer. */
export interface ComposeOptions {
  sourceId?: string | null
  pageStart?: number
  kind?: NoteKind
  collectionIds?: string[]
}

interface ComposerApi {
  open: (opts?: ComposeOptions) => void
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
  const [sourceId, setSourceId] = useState<string | null>(opts.sourceId ?? null)
  const source = useSource(sourceId ?? undefined)
  const [pageEdit, setPageEdit] = useState<string | null>(null)
  const [kindEdit, setKindEdit] = useState<NoteKind | null>(null)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [ocrOpen, setOcrOpen] = useState(false)

  const initialPage = opts.pageStart ?? source?.currentPage
  const page = pageEdit ?? (initialPage ? String(initialPage) : '')
  const kind = kindEdit ?? opts.kind ?? (sourceId ? 'quote' : 'free')
  const pageParsed = parsePage(page)
  const body = text.trim()

  async function save(openFullscreen: boolean) {
    if (busy || pageParsed.error) return
    if (!openFullscreen && !body) return
    setBusy(true)
    try {
      const note = await createNote({
        sourceId,
        kind,
        pageStart: sourceId ? pageParsed.value : undefined,
        collectionIds: opts.collectionIds ?? [],
        ...(body ? { content: plainTextToDoc(body), plainText: body } : {}),
      })
      onClose()
      if (openFullscreen) navigate(`/notes/${note.id}`)
      else toast.success('Not kaydedildi', { action: { label: 'Aç', onClick: () => navigate(`/notes/${note.id}`) } })
    } catch {
      toast.error('Not kaydedilemedi. Lütfen tekrar deneyin.')
      setBusy(false)
    }
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault()
      void save(false)
    }
  }

  return (
    <>
      <Dialog
        open={!ocrOpen}
        onClose={onClose}
        title="Yeni not"
        size="md"
        footer={
          <>
            <Button variant="ghost" onClick={onClose}>
              Vazgeç
            </Button>
            <Button onClick={() => void save(true)} disabled={busy || !!pageParsed.error}>
              Tam ekranda aç
            </Button>
            <Button variant="primary" onClick={() => void save(false)} disabled={busy || !body || !!pageParsed.error}>
              Kaydet
            </Button>
          </>
        }
      >
        <div onKeyDown={onKeyDown} className={styles.form}>
          <div className={styles.row}>
            <Field label="Kaynak" className={styles.source}>
              <SourcePicker value={sourceId} onChange={setSourceId} />
            </Field>
            {sourceId && (
              <Field label="Sayfa" error={pageParsed.error} className={styles.page}>
                <Input inputMode="numeric" value={page} onChange={(e) => setPageEdit(e.target.value)} />
              </Field>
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
