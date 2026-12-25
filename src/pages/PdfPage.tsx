import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation, useParams, useSearchParams } from 'react-router-dom'
import {
  ArrowLeftIcon,
  ButtonLink,
  EmptyState,
  FileTextIcon,
  Page,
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
  type NoteKind,
  type PdfAnchor,
  type Source,
} from '../data'
import { SideNotePanel, SplitView, readLegacyPanelPx, readPanelFraction, writePanelFraction, type QuoteRequest } from '../components/split'
import { usePortrait } from '../components/shell/useViewportMode'
import { ReadingSessionControl } from '../components/reading'
import { PdfViewer } from '../features/pdf'
import { parsePositiveInt } from '../lib/format'
import styles from './PdfPage.module.css'

const PROGRESS_WRITE_INTERVAL_MS = 3000

function requestFullscreen() {
  if (!document.fullscreenElement) void document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => undefined)
}

function exitFullscreen() {
  if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined)
}

function PdfReader({ source, fileId, pageParam }: { source: Source; fileId: string; pageParam: number | undefined }) {
  const toast = useToast()
  const highlights = usePdfHighlights(source.id)
  const portrait = usePortrait()
  // Width of the page(s) beside the open note panel (spread or single page); the panel takes the rest.
  const [spreadWidth, setSpreadWidth] = useState<number | null>(null)
  // Landscape only: the share of the width the reader gave the panel in resize mode (null = default layout).
  const [panelFraction, setPanelFractionState] = useState<number | null>(readPanelFraction)
  // An old pixel width, converted by the split view once it knows its width.
  const [legacyPanelPx, setLegacyPanelPx] = useState<number | null>(readLegacyPanelPx)
  const [resizing, setResizing] = useState(false)
  const setPanelFraction = useCallback((f: number | null) => {
    setPanelFractionState(f)
    setLegacyPanelPx(null)
    writePanelFraction(f)
  }, [])
  // New highlights are filed under the note open in the panel (remembered; on by default).
  const underKey = 'akademik-not:reader-highlights-under'
  const [highlightsUnder, setHighlightsUnderState] = useState(() => {
    try {
      return localStorage.getItem(underKey) !== '0'
    } catch {
      return true
    }
  })
  const setHighlightsUnder = useCallback((on: boolean) => {
    setHighlightsUnderState(on)
    try {
      localStorage.setItem(underKey, on ? '1' : '0')
    } catch {
      /* ignore */
    }
  }, [])
  const [openNote, setOpenNote] = useState<{ id: string; kind: NoteKind } | null>(null)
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
  // Tam ekran: the reader covers the whole window (app chrome included) and asks the browser for
  // real full screen, which also hides Android's bars. Leaving full screen any way (back gesture,
  // Esc, system UI) leaves the mode too. If the browser refuses, the reader still covers the window.
  const [fullscreen, setFullscreen] = useState(false)
  const toggleFullscreen = useCallback(() => {
    if (fullscreen) exitFullscreen()
    else requestFullscreen()
    setFullscreen(!fullscreen)
  }, [fullscreen])
  useEffect(() => {
    const onChange = () => {
      if (!document.fullscreenElement) setFullscreen(false)
    }
    document.addEventListener('fullscreenchange', onChange)
    return () => {
      document.removeEventListener('fullscreenchange', onChange)
      exitFullscreen()
    }
  }, [])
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

  const resizeActive = resizing && panelOpen && !portrait
  // N toggles the note panel, Esc leaves full screen (not while typing).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return
      const t = e.target as HTMLElement | null
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return
      if (e.key === 'n' || e.key === 'N') {
        e.preventDefault()
        setPanelOpen((o) => !o)
      } else if (e.key === 'Escape') {
        setFullscreen(false)
        exitFullscreen()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [setPanelOpen])
  const [openReq, setOpenReq] = useState<{ id: number; noteId: string } | null>(null)
  const openReqSeq = useRef(0)
  const openHighlight = useCallback(
    (noteId: string) => {
      openReqSeq.current += 1
      setPanelOpen(true)
      setOpenReq({ id: openReqSeq.current, noteId })
    },
    [setPanelOpen],
  )
  const quoteDone = useCallback((id: number) => setQuote((q) => (q && q.id === id ? null : q)), [])
  // Resume where the reader left off unless the URL asks for a page; fixed for this visit.
  // Crash guard: a mark is kept while a resumed page is opening. If it is still there on the next
  // open, the last attempt froze the app (or the tablet), so the book opens at the start instead.
  const openingKey = `akademik-not:pdf-opening:${source.id}`
  const [stuckPage] = useState<number | null>(() => {
    try {
      const v = Number(localStorage.getItem(openingKey))
      return Number.isFinite(v) && v > 0 ? v : null
    } catch {
      return null
    }
  })
  const [initialPage] = useState(() =>
    stuckPage && (!pageParam || pageParam === stuckPage)
      ? 1
      : (pageParam ?? (source.currentPage && source.currentPage > 0 ? source.currentPage : undefined)),
  )
  const { key: navKey } = useLocation()
  const firstNavKey = useRef(navKey)
  useEffect(() => {
    if (firstNavKey.current === navKey) return
    firstNavKey.current = navKey
    if (pageParam) jumpToPage(pageParam)
  }, [navKey, pageParam, jumpToPage])
  useEffect(() => {
    try {
      localStorage.setItem(openingKey, String(initialPage ?? 1))
    } catch {
      /* ignore */
    }
    const t = window.setTimeout(() => {
      try {
        localStorage.removeItem(openingKey)
      } catch {
        /* ignore */
      }
    }, 10_000)
    // Closing or reloading the app is not a freeze either (a real freeze never fires this).
    const onHide = () => {
      try {
        localStorage.removeItem(openingKey)
      } catch {
        /* ignore */
      }
    }
    window.addEventListener('pagehide', onHide)
    return () => {
      window.removeEventListener('pagehide', onHide)
      window.clearTimeout(t)
      // Leaving normally is not a freeze.
      try {
        localStorage.removeItem(openingKey)
      } catch {
        /* ignore */
      }
    }
  }, [openingKey, initialPage])
  useEffect(() => {
    if (stuckPage && stuckPage > 1 && (!pageParam || pageParam === stuckPage))
      toast.info(`Son açılışta s. ${stuckPage} açılırken uygulama takıldı; kitap baştan açıldı.`)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const sourceRef = useRef(source)
  useEffect(() => {
    sourceRef.current = source
  })
  const latest = useRef<{ page: number; count: number } | null>(null)
  const pageRef = useRef<number | undefined>(undefined)
  const getPage = useCallback(() => pageRef.current, [])
  // The page on screen right now (the reader reports it a moment after a turn), for new notes.
  const getNotePage = useCallback(() => pageRef.current ?? initialPage ?? 1, [initialPage])
  const lastWrite = useRef(0)
  const moved = useRef(false)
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
        if (l.count > 0 && (!s.totalPages || l.page > s.totalPages)) await updateSource(s.id, { totalPages: l.count })
        if (s.currentPage !== l.page) await updateReadingProgress(s.id, l.page)
        if (sourceStatus(s) === 'abandoned') await setReadingStatus(s.id, 'reading')
      } catch {
        /* progress is best-effort; never interrupt reading */
      }
    })()
  }, [])

  const onPageChange = useCallback(
    (page: number, count: number) => {
      // Keep an existing ?page= in step with reading so Back/reload resumes here instead of jumping back.
      const url = new URL(window.location.href)
      if (url.searchParams.has('page') && url.searchParams.get('page') !== String(page)) {
        url.searchParams.set('page', String(page))
        window.history.replaceState(window.history.state, '', url)
      }
      // Just opening a book (still on the page it opened at) is not reading progress.
      if (!moved.current && page === (initialPage ?? 1)) {
        pageRef.current = page
        return
      }
      moved.current = true
      pageRef.current = page
      latest.current = { page, count }
      if (timer.current !== undefined) return
      const wait = Math.max(0, PROGRESS_WRITE_INTERVAL_MS - (Date.now() - lastWrite.current))
      timer.current = window.setTimeout(flush, wait)
    },
    [flush, initialPage],
  )
  // Save the last page when leaving the reader.
  useEffect(() => flush, [flush])

  // A multi-page selection arrives as one call per page: the comment goes on the first part only.
  const lastToast = useRef<{ id: string; at: number; count: number } | null>(null)
  const lastComment = useRef<{ text: string; at: number } | null>(null)
  async function onCreateHighlight(anchor: PdfAnchor, comment?: string) {
    const text = anchor.selectedText.trim()
    let remark = comment?.trim() || ''
    if (remark) {
      const prev = lastComment.current
      if (prev && prev.text === remark && Date.now() - prev.at < 1500) remark = ''
      else lastComment.current = { text: remark, at: Date.now() }
    }
    const para = (t: string) => ({ type: 'paragraph', content: t ? [{ type: 'text', text: t }] : [] })
    try {
      const under = panelOpen && highlightsUnder && openNote && openNote.kind !== 'quote' ? openNote.id : null
      await createNote({
        sourceId: source.id,
        kind: 'quote',
        title: text.length > 80 ? `${text.slice(0, 80)}…` : text,
        plainText: remark ? `${text}\n\n${remark}` : text,
        content: remark
          ? { type: 'doc', content: [{ type: 'blockquote', content: [para(text)] }, ...remark.split(/\n+/).map(para)] }
          : { type: 'plain', text },
        pageStart: anchor.page,
        pdfAnchor: anchor,
        ...(under ? { parentId: under, position: Date.now() } : {}),
      })
      // One notice per highlight (a selection over several pages is one burst): it replaces the last one.
      const now = Date.now()
      const burst = lastToast.current && now - lastToast.current.at < 800 ? lastToast.current.count + 1 : 1
      if (lastToast.current) toast.dismiss(lastToast.current.id)
      // Already filed under the open note: one short notice, nothing left to add.
      const message =
        burst > 1
          ? `Seçim ${burst} sayfaya yayıldı; her sayfa için vurgu ve not oluşturuldu.`
          : under
            ? 'Vurgu nota eklendi'
            : 'Vurgu eklendi ve not olarak kaydedildi.'
      const id = under
        ? toast.success(message)
        : toast.success(message, { action: { label: 'Nota ekle', onClick: () => addQuote(anchor.page, text) } })
      lastToast.current = { id, at: now, count: burst }
    } catch {
      toast.error('Alıntı notu kaydedilemedi. Depolama alanını kontrol edip yeniden deneyin.')
    }
  }

  return (
    <div className={fullscreen ? `${styles.shell} ${styles.fullscreen}` : styles.shell}>
      <SplitView
        open={panelOpen}
        portrait={portrait}
        mainWidth={panelOpen && !portrait ? spreadWidth : null}
        panelFraction={portrait ? null : panelFraction}
        legacyPanelPx={portrait ? null : legacyPanelPx}
        resizing={resizeActive}
        onPanelWidth={setPanelFraction}
        onResetPanelWidth={() => setPanelFraction(null)}
        onResizeDone={() => setResizing(false)}
        panel={
          <SideNotePanel
            sourceId={source.id}
            request={quote}
            openRequest={openReq}
            onRequestDone={quoteDone}
            onClose={() => setPanelOpen(false)}
            onJumpToPage={jumpToPage}
            onNoteChange={setOpenNote}
            getPage={getNotePage}
            onToggleResize={portrait ? undefined : () => setResizing((r) => !r)}
            resizing={resizeActive}
            highlightsUnder={highlightsUnder}
            onHighlightsUnderChange={setHighlightsUnder}
          />
        }
        main={
      <div className={styles.viewer}>
        <PdfViewer
          fileId={fileId}
          initialPage={initialPage}
          highlights={highlights ?? []}
          onCreateHighlight={onCreateHighlight}
          onHighlightClick={openHighlight}
          onPageChange={onPageChange}
          title={source.title}
          fullscreen={fullscreen}
          onToggleFullscreen={toggleFullscreen}
          jumpRequest={jump}
          onQuote={addQuote}
          leading={
            <ButtonLink to={`/sources/${source.id}`} variant="ghost" size="sm" className={styles.back} aria-label="Kaynak sayfası" title="Kaynak sayfası" icon={<ArrowLeftIcon size={20} />} />
          }
          panelOpen={panelOpen}
          spreadBesidePanel={panelOpen && !portrait}
          panelSized={panelFraction != null || legacyPanelPx != null}
          onSpreadWidth={setSpreadWidth}
          onTogglePanel={() => setPanelOpen((o) => !o)}
          menuExtra={<ReadingSessionControl source={source} getPage={getPage} />}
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

  // A plain surface while the source loads (a page-sized skeleton read as a broken pill).
  if (source === undefined) return <div aria-busy="true" style={{ minHeight: '100%' }} />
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
