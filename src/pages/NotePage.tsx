import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { isQuotaError, STORAGE_FULL_MESSAGE } from '../components/shell/storageFull'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { NoteMetaPanel, NoteMetaSummary } from '../components/notes/NoteMetaPanel'
import { readMetaOpen, writeMetaOpen } from '../components/notes/metaOpen'
import { decideExternalChange } from '../components/notes/externalChange'
import { OcrCaptureDialog } from '../features/ocr'
import { noteToMarkdown, plainTextToDoc } from '../components/notes/content'
import { useAutosave, type SaveStatus } from '../components/notes/useAutosave'
import { journalEdit, settleJournal } from '../components/notes/draftJournal'
import { validatePageRange } from '../components/notes/pageRange'
import { PinIcon, PinOffIcon, RestoreIcon } from '../components/notes/icons'
import { QuoteCardDialog } from '../components/share/QuoteCardDialog'
import { MovePageDialog, Subpages, TemplatePicker, useCreatePage, type AppliedTemplate } from '../components/pages'
import {
  Breadcrumbs,
  Button,
  CopyIcon,
  EmptyState,
  FileTextIcon,
  IconButton,
  DropdownMenu,
  Icon,
  ButtonLink,
  NotesIcon,
  Skeleton,
  TrashIcon,
  ChevronLeftIcon,
  BranchIcon,
  ChevronRightIcon,
  AlertIcon,
  useToast,
  type BreadcrumbItem,
  type MenuItem,
  PlusIcon,
} from '../components/ui'
import { Backlinks, NoteEditor, type NoteEditorHandle } from '../features/editor'
import {
  createNote,
  db,
  discardNoteIfEmpty,
  extractLinkedNoteIds,
  getNote,
  restoreNote,
  togglePinNote,
  trashNote,
  useNote,
  useNotesForSourceOrdered,
  useSource,
  type Note,
  type NoteKind,
} from '../data'
import { formatPages } from '../lib/format'
import { pageLabel, useAncestors, useSubpages } from '../data'
import { PrintNoteDialog } from '../features/export/PrintNoteDialog'
import styles from './NotePage.module.css'

type Patch = Partial<Omit<Note, 'id' | 'createdAt'>>

class NoteMissingError extends Error {
  constructor() {
    super('note-missing')
    this.name = 'NoteMissingError'
  }
}

export function NotePage() {
  const { id } = useParams()
  const note = useNote(id)
  // The live query keeps the previous note until the new one loads: never show (and edit) it under the new URL.
  if (note === undefined || (note && note.id !== id)) {
    return (
      <div className={styles.page}>
        <Skeleton height={28} width="40%" />
        <div style={{ height: 'var(--space-4)' }} />
        <Skeleton height={44} />
        <div style={{ height: 'var(--space-4)' }} />
        <Skeleton height={260} />
      </div>
    )
  }
  if (note === null) {
    return (
      <div className={styles.page}>
        <EmptyState
          icon={NotesIcon}
          title="Not bulunamadı"
          text="Bu not silinmiş ya da hiç var olmamış olabilir."
          action={
            <ButtonLink to="/notes" variant="primary">
              Tüm notlara dön
            </ButtonLink>
          }
        />
      </div>
    )
  }
  // key => fresh local state when navigating between notes
  return <NoteForm key={note.id} initial={note} pinned={!!note.pinned} trashedAt={note.deletedAt ?? null} />
}

function statusText(status: SaveStatus): string {
  switch (status) {
    case 'saving':
      return 'Kaydediliyor…'
    case 'saved':
      return 'Kaydedildi'
    case 'error':
      return 'Kaydedilemedi'
    default:
      return ''
  }
}

function NoteForm({ initial, pinned, trashedAt }: { initial: Note; pinned: boolean; trashedAt: number | null }) {
  const navigate = useNavigate()
  const toast = useToast()
  const uid = useId()
  const noteId = initial.id

  // Local draft: the source of truth while editing. DB is written via the autosave hook.
  const [title, setTitle] = useState(initial.title)
  // Browser tab / task switcher shows the page's own name.
  useEffect(() => {
    document.title = `${pageLabel({ title, plainText: initial.plainText })} · Şerh`
  }, [title, initial.plainText])
  const [kind, setKind] = useState<NoteKind>(initial.kind)
  const [sourceId, setSourceId] = useState<string | null>(initial.sourceId)
  const [pageStart, setPageStart] = useState(initial.pageStart?.toString() ?? '')
  const [pageEnd, setPageEnd] = useState(initial.pageEnd?.toString() ?? '')
  const [pageError, setPageError] = useState(false)
  const [collectionIds, setCollectionIds] = useState(initial.collectionIds)
  const [metaOpen, setMetaOpen] = useState(readMetaOpen)
  const [quoteOpen, setQuoteOpen] = useState(false)
  const [moveOpen, setMoveOpen] = useState(false)
  const ancestors = useAncestors(noteId)
  const subpages = useSubpages(noteId)
  const [printOpen, setPrintOpen] = useState(false)
  const [templatesOpen, setTemplatesOpen] = useState(false)
  const [ocrOpen, setOcrOpen] = useState(false)
  const createSubpage = useCreatePage()
  const [quoteText, setQuoteText] = useState('')
  const editorHandle = useRef<NoteEditorHandle | null>(null)
  const knownUpdatedAt = useRef(initial.updatedAt)
  const [conflict, setConflict] = useState<Note | null>(null)
  // Template picker: offered while the page is completely blank; applying it remounts the editor.
  const [blank, setBlank] = useState(() => !initial.title.trim() && !initial.plainText.trim() && !initial.pdfAnchor)
  // The row stays (invisible) once typing starts, so the editor below never jumps up.
  const [templatesOffered] = useState(blank)
  const [editorDoc, setEditorDoc] = useState<unknown>(initial.content)
  const [editorRev, setEditorRev] = useState(0)
  const latest = useRef({ title, kind, sourceId, collectionIds, pageStart, pageEnd, content: initial.content, plainText: initial.plainText })
  useEffect(() => {
    latest.current = { ...latest.current, title, kind, sourceId, collectionIds, pageStart, pageEnd }
  })

  const mounted = useRef(true)
  const lastEditAt = useRef(0)
  const errorToast = useRef<string | null>(null)
  const write = useCallback(async (patch: Patch) => {
    // A page that was left while its saves kept failing must not overwrite what was written since.
    if (!mounted.current && errorToast.current && ((await db.notes.get(noteId))?.updatedAt ?? 0) > lastEditAt.current) return
    const startedAt = Date.now()
    knownUpdatedAt.current = Math.max(knownUpdatedAt.current, startedAt)
    const updated = await db.notes.update(noteId, { ...patch, updatedAt: startedAt })
    if (updated === 0) throw new NoteMissingError()
    settleJournal(noteId, startedAt)
  }, [noteId])
  const autosave = useAutosave<Patch>(write, {
    isFatal: (e) => e instanceof NoteMissingError,
    onStatus: (status, error) => {
      if (status === 'error') {
        if (error instanceof NoteMissingError) {
          toast.error('Bu not başka bir yerde silinmiş; değişiklikler kaydedilemedi.', { duration: 0 })
        } else if (!errorToast.current) {
          errorToast.current = toast.error(isQuotaError(error) ? STORAGE_FULL_MESSAGE : 'Not kaydedilemedi — tekrar deneniyor', { duration: 0 })
        }
      } else if (status === 'saved' && errorToast.current) {
        toast.dismiss(errorToast.current)
        errorToast.current = null
        toast.success('Not kaydedildi.')
      }
    },
  })
  const { flush, status } = autosave
  const autosaveSave = autosave.save
  // Every edit also goes to a synchronous localStorage journal: survives an abrupt close/reload.
  const save = useCallback(
    (patch: Patch) => {
      lastEditAt.current = Date.now()
      journalEdit(noteId, patch)
      autosaveSave(patch)
    },
    [noteId, autosaveSave],
  )

  // Same note changed in another tab/window: reload it, or ask when this tab has unsaved edits.
  const { hasPending, discard } = autosave
  const applyExternal = useCallback(
    (n: Note) => {
      knownUpdatedAt.current = n.updatedAt
      latest.current = {
        ...latest.current,
        title: n.title,
        kind: n.kind,
        sourceId: n.sourceId,
        collectionIds: n.collectionIds,
        pageStart: n.pageStart?.toString() ?? '',
        pageEnd: n.pageEnd?.toString() ?? '',
        content: n.content,
        plainText: n.plainText,
      }
      setTitle(n.title)
      setKind(n.kind)
      setSourceId(n.sourceId)
      setCollectionIds(n.collectionIds)
      setPageStart(n.pageStart?.toString() ?? '')
      setPageEnd(n.pageEnd?.toString() ?? '')
      editorHandle.current?.setContent(n.content)
      setConflict(null)
    },
    [],
  )
  useEffect(() => {
    const differs =
      initial.title !== latest.current.title || JSON.stringify(initial.content) !== JSON.stringify(latest.current.content)
    const action = decideExternalChange({
      dbUpdatedAt: initial.updatedAt,
      knownUpdatedAt: knownUpdatedAt.current,
      differs,
      hasPending: hasPending(),
    })
    if (action === 'reload') applyExternal(initial)
    else if (action === 'conflict') setConflict((c) => (c && c.updatedAt === initial.updatedAt ? c : initial))
    else if (initial.updatedAt > knownUpdatedAt.current && !hasPending()) knownUpdatedAt.current = initial.updatedAt
  }, [initial, hasPending, applyExternal])

  function loadTheirs() {
    if (!conflict) return
    discard()
    settleJournal(noteId, Date.now())
    applyExternal(conflict)
    // This page's own autosave has usually run by now: store what the user just chose.
    const { title, kind, sourceId, collectionIds, content, plainText, pageStart, pageEnd } = conflict
    save({ title, kind, sourceId, collectionIds, content, plainText, pageStart, pageEnd, linkedNoteIds: extractLinkedNoteIds(content) })
  }
  function keepMine() {
    if (!conflict) return
    knownUpdatedAt.current = conflict.updatedAt
    setConflict(null)
    const l = latest.current
    const r = validatePageRange(l.pageStart, l.pageEnd)
    save({
      title: l.title,
      kind: l.kind,
      sourceId: l.sourceId,
      collectionIds: l.collectionIds,
      content: l.content,
      plainText: l.plainText,
      linkedNoteIds: extractLinkedNoteIds(l.content),
      pageStart: r.start.error ? undefined : r.start.value,
      pageEnd: r.end.error ? undefined : r.end.value,
    })
  }

  // Leaving an untouched note: remove it so empty notes do not pile up. (Deferred by a microtask so
  // React StrictMode's simulated unmount/remount in development does not delete a fresh note.)
  const keep = useRef(false) // set when the note is deliberately trashed (undo must still find it)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      void Promise.resolve()
        .then(() => (mounted.current ? false : flush()))
        // discardNoteIfEmpty keeps an empty page that holds sub-pages.
        .then((ok) => (ok && !mounted.current && !keep.current ? discardNoteIfEmpty(noteId) : false))
        .catch(() => undefined)
    }
  }, [flush, noteId])

  // "Kaydedildi" fades after a moment.
  const [showSaved, setShowSaved] = useState(false)
  useEffect(() => {
    if (status !== 'saved') return
    const show = setTimeout(() => setShowSaved(true), 0)
    const hide = setTimeout(() => setShowSaved(false), 2500)
    return () => {
      clearTimeout(show)
      clearTimeout(hide)
    }
  }, [status])
  const label = status === 'saved' ? (showSaved ? 'Kaydedildi' : '') : statusText(status)

  const source = useSource(sourceId ?? undefined)
  const siblings = useNotesForSourceOrdered(sourceId ?? undefined)

  function updatePages(nextStart: number | undefined, nextEnd: number | undefined, error: string | null) {
    setPageError(!!error)
    if (error) return // never store half-typed text; the field shows the message
    setPageStart(nextStart?.toString() ?? '')
    setPageEnd(nextEnd?.toString() ?? '')
    save({ pageStart: nextStart, pageEnd: nextEnd })
  }

  const range = validatePageRange(pageStart, pageEnd)

  const nav = useMemo(() => {
    if (!siblings || siblings.length < 2) return null
    const i = siblings.findIndex((n) => n.id === noteId)
    if (i < 0) return null
    return { prev: siblings[i - 1], next: siblings[i + 1], index: i + 1, total: siblings.length }
  }, [siblings, noteId])

  const sourceLink = sourceId && source ? `/sources/${sourceId}` : null
  const crumbs: BreadcrumbItem[] = ancestors && ancestors.length > 0
    ? [...ancestors.map((a) => ({ label: pageLabel(a), to: `/notes/${a.id}` })), { label: title.trim() || 'Başlıksız not' }]
    : sourceLink
    ? [
        { label: 'Kitaplık', to: '/sources' },
        { label: source!.title, to: sourceLink },
        { label: title.trim() || 'Başlıksız not' },
      ]
    : [{ label: 'Tüm Notlar', to: '/notes' }, { label: title.trim() || 'Başlıksız not' }]

  const pdfPage = initial.pdfAnchor?.page ?? (source?.pdfFileId ? range.start.value : undefined)
  const pdfLink = source?.pdfFileId && pdfPage ? `/pdf/${source.pdfFileId}?page=${pdfPage}` : null

  function applyTemplate(t: AppliedTemplate) {
    setBlank(false)
    // An own template loads asynchronously: never overwrite text typed in the meantime.
    if (latest.current.title.trim() || latest.current.plainText.trim()) return
    if (t.title) setTitle(t.title)
    setKind(t.kind)
    setEditorDoc(t.content)
    setEditorRev((r) => r + 1)
    latest.current = { ...latest.current, title: t.title || latest.current.title, kind: t.kind, content: t.content, plainText: t.plainText }
    save({
      ...(t.title ? { title: t.title } : {}),
      kind: t.kind,
      content: t.content,
      plainText: t.plainText,
      linkedNoteIds: extractLinkedNoteIds(t.content),
    })
  }

  async function addSubpage() {
    await flush()
    await createSubpage(noteId)
  }

  async function addSibling() {
    await flush()
    await createSubpage(initial.parentId ?? null)
  }

  // Ctrl+Alt+N: sub-note, Ctrl+Alt+Shift+N: sibling note (same parent). Capture phase: works inside the editor too.
  const shortcutRef = useRef({ addSubpage, addSibling })
  useEffect(() => {
    shortcutRef.current = { addSubpage, addSibling }
  })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || !e.altKey || e.code !== 'KeyN') return
      e.preventDefault()
      e.stopPropagation()
      // Keys typed while the new note loads must not land in this note's title or body.
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
      void (e.shiftKey ? shortcutRef.current.addSibling() : shortcutRef.current.addSubpage())
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  // A brand-new blank note (new sub-note, new page) starts with the cursor in its title.
  const titleRef = useRef<HTMLTextAreaElement>(null)
  // The title is a one-row textarea that grows with its text, so long titles wrap instead of clipping.
  useLayoutEffect(() => {
    const el = titleRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [title])
  useEffect(() => {
    if (!initial.title.trim() && !initial.plainText.trim() && !initial.pdfAnchor) titleRef.current?.focus()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  async function duplicate() {
    await flush()
    const current = await getNote(noteId)
    if (!current) return
    const copy = await createNote({
      sourceId: current.sourceId,
      kind: current.kind,
      title: current.title.trim() ? `${current.title.trim()} (kopya)` : '',
      content: current.content,
      plainText: current.plainText,
      pageStart: current.pageStart,
      pageEnd: current.pageEnd,
      collectionIds: current.collectionIds,
    })
    toast.success('Not çoğaltıldı.')
    navigate(`/notes/${copy.id}`)
  }

  async function copyMarkdown() {
    const md = noteToMarkdown({
      title,
      content: latest.current.content,
      plainText: latest.current.plainText,
      sourceTitle: source?.title,
      pages: formatPages(range.start.value, range.end.value) || undefined,
    })
    try {
      await navigator.clipboard.writeText(md)
      toast.success('Markdown olarak panoya kopyalandı.')
    } catch {
      toast.error('Panoya kopyalanamadı. Tarayıcı izinlerini kontrol edin.')
    }
  }

  async function moveToTrash() {
    const ok = await flush()
    if (!ok) {
      toast.error('Not kaydedilemediği için çöp kutusuna taşınamadı. Biraz sonra yeniden deneyin.')
      return
    }
    keep.current = true
    await trashNote(noteId)
    toast.info('Not çöp kutusuna taşındı.', {
      action: {
        label: 'Geri al',
        onClick: () =>
          void restoreNote(noteId)
            .then(() => navigate(`/notes/${noteId}`))
            .catch(() => toast.error('Geri alınamadı.')),
      },
    })
    navigate(sourceLink ?? '/notes', { replace: true })
  }

  async function printAsPdf() {
    const ok = await flush()
    if (!ok) {
      toast.error('Not kaydedilemediği için yazdırılamadı. Biraz sonra yeniden deneyin.')
      return
    }
    // Notes with sub-notes ask whether to include them.
    if (subpages && subpages.length > 0) {
      setPrintOpen(true)
      return
    }
    try {
      // Lazy: keeps the print renderer out of the main bundle.
      const { printNote } = await import('../features/export/printNote')
      await printNote(noteId)
    } catch {
      toast.error('Yazdırma ekranı açılamadı. Lütfen tekrar deneyin.')
    }
  }

  // Text read from a photo is appended to the end of the page.
  function appendOcrText(text: string) {
    setOcrOpen(false)
    const paragraphs = plainTextToDoc(text) as { content?: unknown[] }
    const raw = latest.current.content as { type?: string; text?: string; content?: unknown[] } | null
    const cur = raw?.type === 'plain' ? (plainTextToDoc(raw.text ?? '') as { content?: unknown[] }) : raw
    const content = { type: 'doc', content: [...(cur?.content ?? []), ...(paragraphs.content ?? [])] }
    const plain = [latest.current.plainText.trim(), text.trim()].filter(Boolean).join('\n\n')
    latest.current = { ...latest.current, content, plainText: plain }
    setBlank(false)
    editorHandle.current?.setContent(content)
    save({ content, plainText: plain, linkedNoteIds: extractLinkedNoteIds(content) })
  }

  function openQuoteCard() {
    const plain = latest.current.plainText.trim()
    if (!plain) {
      toast.info('Alıntı kartı için notta metin olmalı.')
      return
    }
    setQuoteText(plain)
    setQuoteOpen(true)
  }

  const menu: MenuItem[] = [
    { label: 'Taşı…', icon: <FileTextIcon size={16} />, onSelect: () => setMoveOpen(true) },
    { label: 'Alt sayfa ekle', icon: <PlusIcon size={16} />, onSelect: () => void addSubpage() },
    { label: 'Çoğalt', icon: <CopyIcon size={16} />, onSelect: () => void duplicate() },
    { label: 'Markdown olarak kopyala', icon: <FileTextIcon size={16} />, onSelect: () => void copyMarkdown() },
    { label: 'Alıntı kartı oluştur', icon: <FileTextIcon size={16} />, onSelect: openQuoteCard },
    { label: 'Fotoğraftan ekle', icon: <FileTextIcon size={16} />, onSelect: () => setOcrOpen(true) },
    { label: 'PDF olarak kaydet', icon: <FileTextIcon size={16} />, onSelect: () => void printAsPdf() },
    { type: 'separator' },
    { label: 'Çöp kutusuna taşı', icon: <TrashIcon size={16} />, danger: true, onSelect: () => void moveToTrash() },
  ]

  return (
    <div className={styles.page}>
      {trashedAt && (
        <div className={styles.trashBanner} role="status">
          <Icon icon={AlertIcon} size={18} />
          <span className={styles.trashText}>Bu not çöp kutusunda.</span>
          <Button
            size="sm"
            variant="secondary"
            icon={<RestoreIcon size={16} />}
            onClick={() =>
              void restoreNote(noteId)
                .then(() => toast.success('Not geri yüklendi.'))
                .catch(() => toast.error('Geri alınamadı.'))
            }
          >
            Geri yükle
          </Button>
        </div>
      )}

      <div className={styles.topline}>
        <Breadcrumbs items={crumbs} />
        <div className={styles.tools}>
          <span
            className={`${styles.status} ${status === 'error' ? styles.statusError : ''}`}
            aria-live="polite"
          >
            {label}
          </span>
          {status === 'error' && (
            <Button size="sm" variant="secondary" onClick={() => void flush()}>
              Yeniden dene
            </Button>
          )}
          <IconButton
            label={pinned ? 'Sabitlemeyi kaldır' : 'Notu sabitle'}
            icon={pinned ? <PinOffIcon size={20} /> : <PinIcon size={20} />}
            pressed={pinned}
            onClick={() => void flush().then(() => togglePinNote(noteId))}
          />
          <DropdownMenu label="Not işlemleri" items={menu} />
        </div>
      </div>

      <OcrCaptureDialog open={ocrOpen} onClose={() => setOcrOpen(false)} onUse={appendOcrText} />
      <PrintNoteDialog open={printOpen} onClose={() => setPrintOpen(false)} noteId={noteId} />
      <MovePageDialog
        noteId={noteId}
        currentParentId={ancestors?.at(-1)?.id ?? null}
        open={moveOpen}
        onClose={() => setMoveOpen(false)}
      />
      <QuoteCardDialog
        open={quoteOpen}
        onClose={() => setQuoteOpen(false)}
        text={quoteText}
        bookTitle={source?.title}
        authors={source?.authors}
        page={range.start.value}
      />

      {conflict && (
        <div className={styles.trashBanner} role="alert">
          <Icon icon={AlertIcon} size={18} />
          <span className={styles.trashText}>Bu not başka bir pencerede değiştirildi</span>
          <Button size="sm" variant="secondary" onClick={loadTheirs}>
            Onları yükle
          </Button>
          <Button size="sm" variant="secondary" onClick={keepMine}>
            Benimkini koru
          </Button>
        </div>
      )}

      {ancestors && ancestors.length > 0 && (
        <Link to={`/notes/${ancestors[ancestors.length - 1].id}`} className={styles.branch}>
          <BranchIcon size={15} aria-hidden="true" />
          <span>
            <strong>{pageLabel(ancestors[ancestors.length - 1])}</strong> notunun alt notu
          </span>
        </Link>
      )}
      <textarea
        ref={titleRef}
        rows={1}
        className={styles.title}
        placeholder="Başlıksız not"
        aria-label="Başlık"
        value={title}
        enterKeyHint="next"
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return
          const atEnd = e.currentTarget.selectionStart === e.currentTarget.value.length && e.currentTarget.selectionEnd === e.currentTarget.value.length
          if (e.key === 'Enter') {
            e.preventDefault()
            if (!e.shiftKey) editorHandle.current?.focusStart()
          } else if (e.key === 'ArrowDown' && atEnd && !e.shiftKey) {
            e.preventDefault()
            editorHandle.current?.focusStart()
          }
        }}
        onChange={(e) => {
          const next = e.target.value.replace(/\s*[\r\n]+\s*/g, ' ')
          setTitle(next)
          save({ title: next })
        }}
      />

      <NoteMetaSummary
        sourceId={sourceId}
        sourceTitle={source?.title}
        pageStart={pageStart}
        pageEnd={pageEnd}
        pageError={pageError}
        collectionIds={collectionIds}
        onPages={updatePages}
        open={metaOpen}
        controlsId={`${uid}-meta`}
        onToggle={() => {
          writeMetaOpen(!metaOpen)
          setMetaOpen(!metaOpen)
        }}
      />

      <div className={`${styles.layout} ${metaOpen ? styles.layoutOpen : ''}`}>
        {metaOpen && <NoteMetaPanel
          idPrefix={uid}
          kind={kind}
          onKind={(k) => {
            setKind(k)
            save({ kind: k })
          }}
          sourceId={sourceId}
          onSource={(s) => {
            setSourceId(s)
            save({ sourceId: s })
          }}
          pageStart={pageStart}
          pageEnd={pageEnd}
          onPages={updatePages}
          collectionIds={collectionIds}
          onCollections={(c) => {
            setCollectionIds(c)
            save({ collectionIds: c })
          }}
        />}

        <div className={styles.editorCol} onBlur={() => void flush()}>
          {pdfLink && (
            <Link to={pdfLink} className={styles.pdfLink}>
              PDF'te göster (s. {pdfPage})
            </Link>
          )}
          <div className={styles.editorWrap}>
            {templatesOffered && (
              <div className={styles.templates} data-gone={blank && !title.trim() ? undefined : ''} aria-hidden={blank && !title.trim() ? undefined : true} inert={!(blank && !title.trim())}>
                <button type="button" className={styles.templateLink} aria-expanded={templatesOpen} onClick={() => setTemplatesOpen((o) => !o)}>
                  Şablon seç
                </button>
                {templatesOpen && <TemplatePicker noteId={noteId} onApply={applyTemplate} />}
              </div>
            )}
            <NoteEditor
              key={editorRev}
              editorRef={editorHandle}
              value={editorDoc}
              noteId={noteId}
              placeholder="Notunuzu buraya yazın…"
              onChange={(content, plainText) => {
                latest.current = { ...latest.current, content, plainText }
                if (blank && plainText.trim()) setBlank(false)
                save({ content, plainText, linkedNoteIds: extractLinkedNoteIds(content) })
              }}
            />
          </div>


          <Subpages noteId={noteId} />

          <Backlinks noteId={noteId} />

          {nav && (
            <nav className={styles.siblings} aria-label="Aynı kaynağın notları">
              {nav.prev ? (
                <Link to={`/notes/${nav.prev.id}`} className={styles.sibling} rel="prev">
                  <ChevronLeftIcon size={18} aria-hidden="true" />
                  <span>
                    <small>Önceki{nav.prev.pageStart ? ` · s. ${nav.prev.pageStart}` : ''}</small>
                    {nav.prev.title.trim() || 'Başlıksız not'}
                  </span>
                </Link>
              ) : (
                <span />
              )}
              <span className={styles.position}>
                {nav.index} / {nav.total}
              </span>
              {nav.next ? (
                <Link to={`/notes/${nav.next.id}`} className={`${styles.sibling} ${styles.next}`} rel="next">
                  <span>
                    <small>Sonraki{nav.next.pageStart ? ` · s. ${nav.next.pageStart}` : ''}</small>
                    {nav.next.title.trim() || 'Başlıksız not'}
                  </span>
                  <ChevronRightIcon size={18} aria-hidden="true" />
                </Link>
              ) : (
                <span />
              )}
            </nav>
          )}
        </div>
      </div>
    </div>
  )
}
