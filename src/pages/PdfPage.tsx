import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  ArrowLeftIcon,
  Breadcrumbs,
  Button,
  ButtonLink,
  EmptyState,
  FileTextIcon,
  Page,
  Skeleton,
  FocusIcon,
  StickyNoteIcon,
  useToast,
} from '../components/ui'
import {
  createNote,
  setReadingStatus,
  sourceStatus,
  updateReadingProgress,
  updateSource,
  usePdfHighlights,
  useSourceByPdfFileId,
  type PdfAnchor,
  type Source,
} from '../data'
import { SideNotePanel, SplitView, type QuoteRequest } from '../components/split'
import { usePortrait } from '../components/shell/useViewportMode'
import { ReadingSessionControl } from '../components/reading'
import { PdfViewer } from '../features/pdf'
import { parsePositiveInt } from '../lib/format'
import styles from './PdfPage.module.css'

const PROGRESS_WRITE_INTERVAL_MS = 3000

function PdfReader({ source, fileId, pageParam }: { source: Source; fileId: string; pageParam: number | undefined }) {
  const navigate = useNavigate()
  const toast = useToast()
  const highlights = usePdfHighlights(source.id)
  const portrait = usePortrait()
  const panelKey = `akademik-not:pdf-panel:${source.id}`
  const [panelOpen, setPanelOpenState] = useState(() => {
    try {
      return localStorage.getItem(panelKey) === '1'
    } catch {
      return false
    }
  })
  const setPanelOpen = useCallback(
    (next: boolean | ((o: boolean) => boolean)) => {
      setPanelOpenState((o) => {
        const v = typeof next === 'function' ? next(o) : next
        try {
          localStorage.setItem(panelKey, v ? '1' : '0')
        } catch {
          /* ignore */
        }
        return v
      })
    },
    [panelKey],
  )
  const [focus, setFocus] = useState(false)
  const [jump, setJump] = useState<{ id: number; page: number } | null>(null)
  const jumpSeq = useRef(0)
  const jumpToPage = useCallback((page: number) => {
    jumpSeq.current += 1
    setJump({ id: jumpSeq.current, page })
  }, [])
  const [quote, setQuote] = useState<QuoteRequest | null>(null)
  const quoteSeq = useRef(0)
  const addQuote = useCallback((page: number, text: string) => {
    quoteSeq.current += 1
    setPanelOpen(true)
    setQuote({ id: quoteSeq.current, page, text })
  }, [setPanelOpen])

  // N toggles the note panel, Esc leaves focus mode (not while typing).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const t = e.target as HTMLElement | null
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return
      if (e.key === 'n' || e.key === 'N') {
        e.preventDefault()
        setPanelOpen((o) => !o)
      } else if (e.key === 'Escape') setFocus(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [setPanelOpen])
  const quoteDone = useCallback((id: number) => setQuote((q) => (q && q.id === id ? null : q)), [])
  // Resume where the reader left off unless the URL asks for a page; fixed for this visit.
  const [initialPage] = useState(() => pageParam ?? (source.currentPage && source.currentPage > 0 ? source.currentPage : undefined))

  const sourceRef = useRef(source)
  useEffect(() => {
    sourceRef.current = source
  })
  const latest = useRef<{ page: number; count: number } | null>(null)
  const pageRef = useRef<number | undefined>(undefined)
  const getPage = useCallback(() => pageRef.current, [])
  const lastWrite = useRef(0)
  const timer = useRef<number | undefined>(undefined)

  const flush = useCallback(() => {
    window.clearTimeout(timer.current)
    timer.current = undefined
    const l = latest.current
    const s = sourceRef.current
    latest.current = null
    if (!l) return
    lastWrite.current = Date.now()
    void (async () => {
      try {
        if (s.currentPage !== l.page) await updateReadingProgress(s.id, l.page)
        if (sourceStatus(s) === 'abandoned') await setReadingStatus(s.id, 'reading')
        if (!s.totalPages && l.count > 0) await updateSource(s.id, { totalPages: l.count })
      } catch {
        /* progress is best-effort; never interrupt reading */
      }
    })()
  }, [])

  const onPageChange = useCallback(
    (page: number, count: number) => {
      pageRef.current = page
      latest.current = { page, count }
      if (timer.current !== undefined) return
      const wait = Math.max(0, PROGRESS_WRITE_INTERVAL_MS - (Date.now() - lastWrite.current))
      timer.current = window.setTimeout(flush, wait)
    },
    [flush],
  )
  // Save the last page when leaving the reader.
  useEffect(() => flush, [flush])

  async function onCreateHighlight(anchor: PdfAnchor) {
    const text = anchor.selectedText.trim()
    try {
      await createNote({
        sourceId: source.id,
        kind: 'quote',
        title: text.length > 80 ? `${text.slice(0, 80)}…` : text,
        plainText: text,
        content: { type: 'plain', text },
        pageStart: anchor.page,
        pdfAnchor: anchor,
      })
      toast.success('Alıntı notu oluşturuldu. Açık nota da eklemek ister misiniz?', {
        action: { label: 'Nota ekle', onClick: () => addQuote(anchor.page, text) },
      })
    } catch {
      toast.error('Alıntı notu kaydedilemedi. Depolama alanını kontrol edip yeniden deneyin.')
    }
  }

  return (
    <div className={focus ? `${styles.shell} ${styles.focus}` : styles.shell}>
      {!focus && (
      <div className={styles.bar}>
        <ButtonLink to={`/sources/${source.id}`} variant="ghost" size="sm" icon={<ArrowLeftIcon size={16} />}>
          Kaynak sayfası
        </ButtonLink>
        <div className={styles.crumbs}>
          <Breadcrumbs
            items={[
              { label: 'Kitaplık', to: '/sources' },
              { label: source.title, to: `/sources/${source.id}` },
              { label: 'PDF' },
            ]}
          />
        </div>
        <ReadingSessionControl source={source} getPage={getPage} />
        <Button variant="secondary" size="lg" icon={<FocusIcon size={16} />} onClick={() => setFocus(true)}>
          Odak
        </Button>
        <Button
          variant={panelOpen ? 'primary' : 'secondary'}
          size="lg"
          icon={<StickyNoteIcon size={16} />}
          aria-pressed={panelOpen}
          onClick={() => setPanelOpen((o) => !o)}
        >
          Not paneli
        </Button>
      </div>
      )}
      <SplitView
        open={panelOpen}
        portrait={portrait}
        storageKey={source.id}
        panel={
          <SideNotePanel
            sourceId={source.id}
            request={quote}
            onRequestDone={quoteDone}
            onClose={() => setPanelOpen(false)}
            onJumpToPage={jumpToPage}
          />
        }
        main={
      <div className={styles.viewer}>
        <PdfViewer
          fileId={fileId}
          initialPage={initialPage}
          highlights={highlights ?? []}
          onCreateHighlight={onCreateHighlight}
          onHighlightClick={(noteId) => navigate(`/notes/${noteId}`)}
          onPageChange={onPageChange}
          focusMode={focus}
          onToggleFocus={() => setFocus((f) => !f)}
          compact={panelOpen}
          fitKey={panelOpen}
          jumpRequest={jump}
          onQuote={addQuote}
        />
      </div>
        }
      />
    </div>
  )
}

export function PdfPage() {
  const { fileId = '' } = useParams()
  const [search] = useSearchParams()
  const source = useSourceByPdfFileId(fileId)

  if (source === undefined) {
    return (
      <Page>
        <Skeleton height={320} />
      </Page>
    )
  }
  if (source === null || source.deletedAt) {
    return (
      <Page width="narrow">
        <EmptyState
          icon={FileTextIcon}
          title={source ? 'Bu PDF çöp kutusunda' : 'PDF bulunamadı'}
          text={
            source
              ? 'PDF’i okumak için önce kaynağı çöp kutusundan geri yükleyin.'
              : 'Bu PDF silinmiş ya da bağlantı hatalı olabilir.'
          }
          action={
            <ButtonLink to={source ? `/sources/${source.id}` : '/sources'} variant="primary">
              {source ? 'Kaynak sayfasına git' : 'Kitaplığa dön'}
            </ButtonLink>
          }
        />
      </Page>
    )
  }
  return <PdfReader key={source.id} source={source} fileId={fileId} pageParam={parsePositiveInt(search.get('page') ?? '')} />
}
