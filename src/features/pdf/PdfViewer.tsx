import type { ReactNode } from 'react'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent } from 'react'
import { flushSync } from 'react-dom'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { getPageInk, getPdfFile, savePageInk } from '../../data'
import type { Note, PdfAnchor } from '../../data'
import { Button, CloseIcon, Icon, IconButton, SearchIcon, usePrompt, useToast } from '../../components/ui'
import { HIGHLIGHT_COLORS } from './colors'
import { distance, isDoubleTap, midpoint, pinchRatio, placeFloatingBar, wheelZoomRatio, type Point, type Tap } from './gesture'
import { getPdfIndexStatus, indexPdfText, subscribePdfIndexProgress } from './indexPdfText'
import type { PdfIndexStatus } from './indexStatus'
import { clampPage, classifySwipe, edgeZone, pagedFitScale, pagedWindow } from './paged'
import { attachPenSelection } from './penSelect'
import { canSpread, spreadFitDims, spreadLabel, spreadPages, spreadStart, spreadWindow, turnSpread } from './spread'
import { useWakeLock } from './wakeLock'
import { PdfPageView } from './PdfPageView'
import { cancelOcr, getOcrState, ocrBook, ocrPage, subscribeOcr, type OcrState } from './ocrJob'
import type { InkContext } from './InkLayer'
import { InkToolbar } from './InkToolbar'
import { isInkColor, type InkColor, type InkMode } from './ink'
import { InkStore } from './inkStore'
import { penActive, penPressed, penReleased } from './penGuard'
import { PdfSidebar, type SidebarTab } from './PdfSidebar'
import { ContentsIcon, FullscreenExitIcon, FullscreenIcon, NotePanelIcon, PenIcon, ViewOptionsIcon } from './pdfIcons'
import { loadSavedView, saveView } from './savedView'
import { typicalPageWidth } from './pageWidth'
import { markSelectingLayers, placeEndOfContent, readSelection, type ReadSelection } from './selection'
import { usePdfSearch } from './usePdfSearch'
import { ReaderBottomBar } from './ReaderBottomBar'
import { ReaderSearchBar } from './ReaderSearchBar'
import { ReaderViewMenu, type ReadMode } from './ReaderViewMenu'
import { SelectionBar } from './SelectionBar'
import pageStyles from './PdfViewer.module.css'
import styles from './Reader.module.css'

export interface PdfViewerProps {
  fileId: string
  /** Book title shown in the top bar. */
  title?: string
  initialPage?: number
  highlights: Note[]
  /** `comment` is the optional text typed with the "yorumlu vurgu" action. */
  onCreateHighlight: (anchor: PdfAnchor, comment?: string) => void
  onHighlightClick?: (noteId: string) => void
  /** Called (debounced) when the visible page changes; use it to update reading progress. */
  onPageChange?: (page: number, pageCount: number) => void
  /** Note panel toggle in the top bar, shown when given. */
  panelOpen?: boolean
  /**
   * Landscape with the note panel open: keep the two-page spread, sized to the full height, and
   * report its width so the panel can take the rest of the screen.
   */
  spreadBesidePanel?: boolean
  /** The reader fixed the panel's share of the width: the page(s) then follow the room they get. */
  panelSized?: boolean
  onSpreadWidth?: (width: number | null) => void
  onTogglePanel?: () => void
  /** Full screen: top and bottom bars hide; a tap in the middle of the page shows them. */
  fullscreen?: boolean
  onToggleFullscreen?: () => void
  /** Goes to `page` whenever `id` changes. */
  jumpRequest?: { id: number; page: number } | null
  /** "Alıntı" in the selection bar: selection text and the page it starts on. */
  onQuote?: (page: number, text: string) => void
  /** Top bar slot, far left (e.g. a back link). */
  leading?: ReactNode
  /** Extra controls at the bottom of the "Görünüm" popover (e.g. the reading session). */
  menuExtra?: ReactNode
}

/** Padding around the fitted page(s) in Sayfa mode, CSS px. */
const PAGE_PAD = 14
/** Padding around the column in Kaydırma mode, CSS px. */
const SCROLL_PAD = 16
/** Widest a page gets in Kaydırma mode (CSS px). */
const MAX_READ_WIDTH = 900

/**
 * Drops a text selection on the page, but never while the user types in a field (the search box):
 * on Android Chrome removeAllRanges() also takes the caret out of the focused input, so the next
 * keys of a search query went nowhere.
 */
function clearPageSelection(): void {
  const a = document.activeElement
  if (a instanceof HTMLInputElement || a instanceof HTMLTextAreaElement || (a instanceof HTMLElement && a.isContentEditable)) return
  window.getSelection()?.removeAllRanges()
}
/** Zoom is a multiple of the fitted size; it never goes below fit. */
const MAX_ZOOM = 4
const DOUBLE_TAP_ZOOM = 2
/** Taps in the outer quarter on each side turn the page. */
const EDGE = 0.25
const COLOR_KEY = 'pdf-highlight-color'
const NIGHT_KEY = 'akademik-not:pdf-night'
const HLMODE_KEY = 'akademik-not:pdf-highlight-mode'
const SHEET_KEY = 'akademik-not:pdf-sheet-tab'
const MODE_KEY = 'akademik-not:pdf-mode'
/** A spread narrower than this beside the panel is not readable: one page is shown instead. */
const SPREAD_READABLE_WIDTH = 560
/** The least the note panel needs beside a single page. */
const PANEL_FIT_MIN = 240
const SPREAD_KEY = 'akademik-not:pdf-spread'
const INK_KEY = 'akademik-not:pdf-ink'
const EMPTY_NOTES: Note[] = []
const COLORS = HIGHLIGHT_COLORS.map((c) => c.color)
const DEFAULT_SIZE = { w: 595, h: 842 }

interface PageSize {
  w: number
  h: number
}

interface PendingSelection extends ReadSelection {
  x: number
  y: number
}

function readKey(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function writeKey(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    /* ignore */
  }
}

function loadColor(): string {
  const c = readKey(COLOR_KEY)
  return c && COLORS.includes(c) ? c : COLORS[0]
}

function loadInkSettings(): { mode: InkMode; color: InkColor } {
  try {
    const raw = JSON.parse(readKey(INK_KEY) ?? '{}') as { mode?: unknown; color?: unknown }
    const mode: InkMode = raw.mode === 'highlighter' || raw.mode === 'eraser' ? raw.mode : 'pen'
    return { mode, color: isInkColor(raw.color) ? raw.color : 'ink' }
  } catch {
    return { mode: 'pen', color: 'ink' }
  }
}

function loadSheetTab(): SidebarTab {
  const t = readKey(SHEET_KEY)
  return t === 'thumbs' || t === 'highlights' ? t : 'outline'
}

const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(1, z))

/** Remounts the inner viewer per file so all state resets cleanly. */
export function PdfViewer(props: PdfViewerProps) {
  return <PdfViewerInner key={props.fileId} {...props} />
}

function PdfViewerInner({
  fileId,
  title,
  initialPage,
  highlights,
  onCreateHighlight,
  onHighlightClick,
  onPageChange,
  panelOpen,
  spreadBesidePanel,
  panelSized,
  onSpreadWidth,
  onTogglePanel,
  fullscreen = false,
  onToggleFullscreen,
  jumpRequest,
  onQuote,
  leading,
  menuExtra,
}: PdfViewerProps) {
  const toast = useToast()
  const prompt = usePrompt()
  const rootRef = useRef<HTMLDivElement>(null)
  const stageWrapRef = useRef<HTMLDivElement>(null)
  const pagesRef = useRef<HTMLDivElement>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)
  // The scrolling element of the current mode: state for effects, ref for imperative scrolling.
  const stageRef = useRef<HTMLDivElement | null>(null)
  const [stage, setStageState] = useState<HTMLDivElement | null>(null)
  const setStage = useCallback((el: HTMLDivElement | null) => {
    stageRef.current = el
    setStageState(el)
  }, [])
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [sizes, setSizes] = useState<PageSize[]>([])
  // Sizes of the pages on screen, read first: the background scan reaches a late page only after a
  // while, and guessing its size from page 1 renders a landscape page (a rotated table) enormously.
  const [onScreenSizes, setOnScreenSizes] = useState<Record<number, PageSize>>({})
  const knownSize = (p: number): PageSize | undefined => sizes[p - 1] ?? onScreenSizes[p]
  const [sizesDone, setSizesDone] = useState(false)
  const [area, setArea] = useState({ w: 0, h: 0 })
  const [saved] = useState(() => loadSavedView(fileId))
  const [mode, setMode] = useState<ReadMode>(() => (readKey(MODE_KEY) === 'scroll' ? 'scroll' : 'page'))
  const [spreadPref, setSpreadPref] = useState(() => readKey(SPREAD_KEY) !== '0')
  const [zoom, setZoom] = useState(1)
  const startPage = initialPage ?? saved?.page
  const [currentPage, setCurrentPage] = useState(() => Math.max(1, startPage ?? 1))
  const [turnDir, setTurnDir] = useState<-1 | 0 | 1>(0)
  const [color, setColor] = useState(loadColor)
  const [pending, setPending] = useState<PendingSelection | null>(null)
  const [highlightMode, setHighlightMode] = useState(() => readKey(HLMODE_KEY) === '1')
  const [night, setNight] = useState(() => readKey(NIGHT_KEY) === '1')
  const [viewMenu, setViewMenu] = useState(false)
  const [inkOn, setInkOn] = useState(false)
  const [inkSettings, setInkSettings] = useState(loadInkSettings)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [sheetTab, setSheetTab] = useState<SidebarTab>(loadSheetTab)
  const [searchOpen, setSearchOpen] = useState(false)
  // Bars in full screen: hidden on entry (state is keyed by the full screen flag, no effect needed).
  const [bars, setBars] = useState({ fullscreen, shown: false })
  const barsShown = !fullscreen || (bars.fullscreen === fullscreen && bars.shown)
  const setBarsShown = useCallback((shown: boolean | ((s: boolean) => boolean)) => {
    setBars((b) => {
      const cur = b.fullscreen === fullscreen && b.shown
      return { fullscreen, shown: typeof shown === 'function' ? shown(cur) : shown }
    })
  }, [fullscreen])
  const [interacted, setInteracted] = useState(false)
  const [indexInfo, setIndexInfo] = useState<{ progress: [number, number] | null; status: PdfIndexStatus | null }>({
    progress: null,
    status: null,
  })

  const numPages = doc?.numPages ?? 0
  const userMoved = useRef(false)
  const pointerDown = useRef(false)
  const selecting = useRef<Set<Element>>(new Set())
  const selRange = useRef<Range | null>(null)
  const lastAnchor = useRef({ page: 1, frac: 0 })
  const skipAnchorRestore = useRef(false)

  // Text recognition of scanned pages: job state, pages finished since opening (their text layers are
  // rebuilt) and a counter that makes the in-reader search re-read the stored texts.
  const [ocr, setOcr] = useState<OcrState>(getOcrState)
  const [ocrStamps, setOcrStamps] = useState<Record<number, number>>({})
  const [textRev, setTextRev] = useState(0)
  const search = usePdfSearch(doc, fileId, currentPage, textRev)

  // ---- Load the document ----
  useEffect(() => {
    let cancelled = false
    let task: { destroy: () => Promise<void> } | null = null
    void (async () => {
      try {
        const file = await getPdfFile(fileId)
        if (!file) throw Object.assign(new Error('missing'), { code: 'missing' })
        const { openPdfBlob } = await import('./pdfjs')
        const t = await openPdfBlob(file.blob)
        task = t
        const loaded = await t.promise
        if (cancelled) return
        setDoc(loaded)
      } catch (err) {
        if (cancelled) return
        const e = err as { name?: string; code?: string }
        console.error('PDF load failed', err)
        if (e.code === 'missing') setError('PDF dosyası bulunamadı.')
        else if (e.name === 'PasswordException') setError('Bu PDF parola korumalı; açılamıyor.')
        else setError('PDF açılamadı. Dosya bozuk olabilir.')
      }
    })()
    return () => {
      cancelled = true
      void task?.destroy().catch(() => undefined)
    }
  }, [fileId])

  // ---- Page sizes at scale 1 (background, in chunks) ----
  useEffect(() => {
    if (!doc) return
    let cancelled = false
    void (async () => {
      const acc: PageSize[] = []
      for (let p = 1; p <= doc.numPages; p++) {
        let size = acc[acc.length - 1] ?? DEFAULT_SIZE
        try {
          const page = await doc.getPage(p)
          const vp = page.getViewport({ scale: 1 })
          size = { w: vp.width, h: vp.height }
          page.cleanup()
        } catch (err) {
          if (cancelled) return
          console.error('PDF page size failed', p, err)
        }
        acc.push(size)
        if (cancelled) return
        if (p === 1 || p % 25 === 0) setSizes(acc.slice())
        if (p % 10 === 0) await new Promise((r) => setTimeout(r, 0))
      }
      if (cancelled) return
      setSizes(acc.slice())
      setSizesDone(true)
    })()
    return () => {
      cancelled = true
    }
  }, [doc])

  // The current page and its neighbours: read their sizes now if the scan has not reached them.
  useEffect(() => {
    if (!doc) return
    const want = [currentPage - 1, currentPage, currentPage + 1].filter(
      (p) => p >= 1 && p <= doc.numPages && !sizes[p - 1] && !onScreenSizes[p],
    )
    if (want.length === 0) return
    let cancelled = false
    void (async () => {
      const found: Record<number, PageSize> = {}
      for (const p of want) {
        try {
          const page = await doc.getPage(p)
          const vp = page.getViewport({ scale: 1 })
          found[p] = { w: vp.width, h: vp.height }
          page.cleanup()
        } catch {
          /* ignore: the scan will get it */
        }
      }
      if (!cancelled && Object.keys(found).length) setOnScreenSizes((m) => ({ ...m, ...found }))
    })()
    return () => {
      cancelled = true
    }
  }, [doc, currentPage, sizes, onScreenSizes])

  // ---- Text recognition progress; a run never outlives the open document ----
  useEffect(() => {
    if (!doc) return
    let alive = true
    const unsub = subscribeOcr((state, finished) => {
      if (!alive) return
      setOcr(state)
      if (finished && finished.fileId === fileId) {
        setOcrStamps((m) => ({ ...m, [finished.page]: (m[finished.page] ?? 0) + 1 }))
        setTextRev((r) => r + 1)
        void getPdfIndexStatus(fileId)
          .then((status) => {
            if (alive) setIndexInfo((i) => ({ ...i, status }))
          })
          .catch(() => undefined)
      }
    })
    return () => {
      alive = false
      unsub()
      cancelOcr()
    }
  }, [doc, fileId])

  // ---- Resumable text indexing (only missing pages), reported as progress ----
  useEffect(() => {
    if (!doc || !sizesDone) return
    const ctrl = new AbortController()
    let alive = true
    const refreshStatus = () => {
      void getPdfIndexStatus(fileId)
        .then((status) => {
          if (alive) setIndexInfo((s) => ({ ...s, status }))
        })
        .catch(() => undefined)
    }
    const unsub = subscribePdfIndexProgress((p) => {
      if (p.fileId !== fileId || !alive) return
      setIndexInfo((s) => ({ ...s, progress: p.done ? null : [p.indexedPages, p.pageCount] }))
      if (p.done) refreshStatus()
    })
    refreshStatus()
    void indexPdfText(fileId, { doc, signal: ctrl.signal }).then(refreshStatus)
    return () => {
      alive = false
      ctrl.abort()
      unsub()
    }
  }, [doc, sizesDone, fileId])

  // ---- The reading area: every size change (rotation, note panel, full screen, search bar) re-fits ----
  useLayoutEffect(() => {
    const el = stageWrapRef.current
    if (!el) return
    const measure = () => {
      const w = el.clientWidth
      const h = el.clientHeight
      setArea((a) => (a.w === w && a.h === h ? a : { w, h }))
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // ---- Layout: fit scale, spread ----
  const paged = mode === 'page'
  const pagedW = area.w - PAGE_PAD * 2
  const pagedH = area.h - PAGE_PAD * 2
  const firstSize = sizes[0]
  const spreadAvailable = canSpread(pagedW, pagedH, firstSize)
  const portraitPages = !!firstSize && firstSize.h >= firstSize.w
  const besideSpread = paged && spreadPref && !!spreadBesidePanel && portraitPages && numPages > 1
  // Beside the panel, by default: two pages at full height when the panel still gets at least
  // max(20% of the width, 250px) and the spread is readable; otherwise one page at full height
  // when the panel still fits; otherwise (very narrow) nothing is forced and the page just fits.
  const [splitW, setSplitW] = useState(0)
  useLayoutEffect(() => {
    const splitRoot = stageWrapRef.current?.closest<HTMLElement>('[data-split-root]')
    if (!splitRoot) return
    const measure = () => setSplitW(splitRoot.clientWidth)
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(splitRoot)
    return () => ro.disconnect()
  }, [])
  const sizeOf = (p: number) => knownSize(p) ?? firstSize ?? DEFAULT_SIZE
  const widthAtHeight = (d: { w: number; h: number }) => (d.h > 0 && pagedH > 0 ? Math.ceil((pagedH / d.h) * d.w + PAGE_PAD * 2 + 2) : 0)
  const spreadW = widthAtHeight(spreadFitDims(spreadPages(spreadStart(currentPage, numPages), numPages).map(sizeOf)))
  const singleW = widthAtHeight(sizeOf(currentPage))
  const panelNeed = Math.max(splitW * 0.2, 250)
  const besidePlan: 'spread' | 'single' | 'none' =
    !besideSpread || panelSized || splitW <= 0 || spreadW <= 0
      ? 'spread'
      : spreadW >= SPREAD_READABLE_WIDTH && splitW - spreadW >= panelNeed
        ? 'spread'
        : splitW - singleW >= PANEL_FIT_MIN
          ? 'single'
          : 'none'
  const spreadOn =
    paged &&
    spreadPref &&
    numPages > 0 &&
    (besideSpread && !panelSized ? besidePlan === 'spread' : spreadAvailable || (besideSpread && pagedW >= 520))
  const shownPages = useMemo(
    () => (spreadOn ? spreadPages(spreadStart(currentPage, numPages), numPages) : [currentPage]),
    [spreadOn, currentPage, numPages],
  )
  const curSize = knownSize(currentPage) ?? firstSize ?? DEFAULT_SIZE
  const fitDims = spreadOn ? spreadFitDims(shownPages.map((p) => knownSize(p) ?? curSize)) : curSize
  // Uses the pages actually on screen (a cover is often narrower than the text pages).
  const besideWidth =
    besideSpread && !panelSized && besidePlan !== 'none' && fitDims.h > 0 && pagedH > 0
      ? Math.ceil((pagedH / fitDims.h) * fitDims.w + PAGE_PAD * 2 + 2)
      : null
  // Height-fitted, so it does not depend on the panel width (no feedback loop).
  useEffect(() => {
    onSpreadWidth?.(besideWidth)
  }, [besideWidth, onSpreadWidth])
  useEffect(() => () => onSpreadWidth?.(null), [onSpreadWidth])
  // Kaydırma fits the book's typical page width, not page 1: a small cover (or title page) would
  // otherwise blow every other page up past the screen edges.
  const scrollRefWidth = useMemo(
    () => typicalPageWidth([...sizes, ...Object.values(onScreenSizes)]) ?? firstSize?.w ?? DEFAULT_SIZE.w,
    [sizes, onScreenSizes, firstSize],
  )
  const fitScale = paged
    ? pagedFitScale(area.w, area.h, fitDims.w, fitDims.h, PAGE_PAD, 0.1, 8)
    : Math.max(0.1, Math.min(area.w - SCROLL_PAD * 2, MAX_READ_WIDTH) / scrollRefWidth)
  const scale = fitScale * zoom
  const zoomed = zoom > 1.01
  const ready = !!doc && sizes.length > 0 && area.w > 0 && area.h > 0

  useWakeLock(interacted && !!doc)

  // ---- Pen ink: one store per file; unsaved strokes are flushed on hide and unmount ----
  const inkStore = useMemo(
    () =>
      new InkStore({
        load: async (p) => (await getPageInk(fileId, p))?.strokes ?? [],
        save: (p, strokes) => savePageInk(fileId, p, strokes),
      }),
    [fileId],
  )
  useEffect(() => {
    const flush = () => void inkStore.flush()
    const onHide = () => {
      if (document.visibilityState === 'hidden') flush()
    }
    window.addEventListener('pagehide', flush)
    document.addEventListener('visibilitychange', onHide)
    return () => {
      window.removeEventListener('pagehide', flush)
      document.removeEventListener('visibilitychange', onHide)
      flush()
    }
  }, [inkStore])
  const ink = useMemo<InkContext>(
    () => ({ store: inkStore, active: inkOn, mode: inkSettings.mode, color: inkSettings.color, night }),
    [inkStore, inkOn, inkSettings, night],
  )
  const changeInk = (patch: Partial<{ mode: InkMode; color: InkColor }>) => {
    const next = { ...inkSettings, ...patch }
    setInkSettings(next)
    writeKey(INK_KEY, JSON.stringify(next))
  }

  // Pen drags select text (see penSelect.ts).
  useEffect(() => {
    const root = rootRef.current
    return root ? attachPenSelection(root) : undefined
  }, [])

  // Keyboard shortcuts work right away (a physical keyboard cover is common on the tablet).
  useEffect(() => {
    if (!doc) return
    const a = document.activeElement
    if (!a || a === document.body) rootRef.current?.focus({ preventScroll: true })
  }, [doc])

  // Closing a menu/sheet or the page-number field removes the focused element; focus then falls to
  // <body> and the arrow/PageDown keys would silently stop working. Hand it back to the reader.
  const refocusReader = useCallback(() => {
    window.requestAnimationFrame(() => {
      const a = document.activeElement
      if (!a || a === document.body) rootRef.current?.focus({ preventScroll: true })
    })
  }, [])
  useEffect(() => {
    if (!viewMenu && !sheetOpen) refocusReader()
  }, [viewMenu, sheetOpen, refocusReader])

  const pageEl = useCallback(
    (n: number) => pagesRef.current?.querySelector<HTMLElement>(`[data-page-number="${n}"]`) ?? null,
    [],
  )

  // ---- Navigation ----
  const currentPageRef = useRef(currentPage)
  useEffect(() => {
    currentPageRef.current = currentPage
  }, [currentPage])
  const spreadOnRef = useRef(spreadOn)
  useEffect(() => {
    spreadOnRef.current = spreadOn
  }, [spreadOn])

  const clearSelection = () => {
    clearPageSelection()
    setPending(null)
  }

  /** Sayfa mode: show `n` (fit again, no zoom carried over). */
  const goToPage = useCallback(
    (n: number) => {
      const target = clampPage(n, numPages)
      const cur = currentPageRef.current
      userMoved.current = true
      if (target === cur) return
      clearPageSelection()
      setPending(null)
      setTurnDir(target > cur ? 1 : -1)
      setZoom(1)
      setCurrentPage(target)
      stageRef.current?.scrollTo(0, 0)
    },
    [numPages],
  )

  /** Kaydırma mode: put the top of page `n` at the top of the reading area. */
  const scrollToPageTop = useCallback(
    (n: number) => {
      const el = pageEl(clampPage(n, numPages))
      const st = stageRef.current
      if (!el || !st) return
      st.scrollBy(0, el.getBoundingClientRect().top - st.getBoundingClientRect().top - SCROLL_PAD)
    },
    [numPages, pageEl],
  )

  const showPage = useCallback(
    (n: number) => {
      if (paged) goToPage(n)
      else scrollToPageTop(n)
    },
    [paged, goToPage, scrollToPageTop],
  )

  const turnPage = useCallback(
    (delta: -1 | 1) => {
      const cur = currentPageRef.current
      if (paged) {
        goToPage(spreadOnRef.current ? turnSpread(cur, delta, numPages) : cur + delta)
      } else {
        scrollToPageTop(cur + delta)
      }
    },
    [paged, goToPage, scrollToPageTop, numPages],
  )

  // The saved/requested page may exceed the real page count.
  useEffect(() => {
    if (numPages > 0 && currentPage > numPages) setCurrentPage(numPages) // eslint-disable-line react-hooks/set-state-in-effect -- page count arrives late
  }, [numPages, currentPage])

  // In a spread the left page is the current page (progress, saved view, contents all follow it).
  useEffect(() => {
    if (!spreadOn) return
    const start = spreadStart(currentPage, numPages)
    if (start !== currentPage) setCurrentPage(start) // eslint-disable-line react-hooks/set-state-in-effect -- spread can turn on later (resize)
  }, [spreadOn, currentPage, numPages])

  // ---- Kaydırma: current page from the scroll position (binary search over page boxes) ----
  const updateCurrent = useCallback(() => {
    const pages = pagesRef.current
    if (paged || !pages || !stage || pages.children.length === 0) return
    const line = stage.getBoundingClientRect().top + Math.min(stage.clientHeight / 3, 120)
    const kids = pages.children
    let lo = 0
    let hi = kids.length - 1
    let found = 0
    while (lo <= hi) {
      const mid = (lo + hi) >> 1
      if (kids[mid].getBoundingClientRect().top <= line) {
        found = mid
        lo = mid + 1
      } else hi = mid - 1
    }
    const r = kids[found].getBoundingClientRect()
    const frac = r.height > 0 ? (line - r.top) / r.height : 0
    lastAnchor.current = { page: found + 1, frac: Math.min(1, Math.max(0, frac)) }
    setCurrentPage(found + 1)
  }, [paged, stage])

  // ---- Selection -> floating bar / highlight mode ----
  const updateSelection = useCallback(() => {
    const root = rootRef.current
    if (!root) return
    const read = readSelection(root)
    if (!read) {
      setPending(null)
      return
    }
    const { x, y } = placeFloatingBar({
      selTop: read.top,
      selBottom: read.bottom,
      selCenterX: read.centerX,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      coarse: window.matchMedia('(pointer: coarse)').matches,
      barHalfWidth: 170,
    })
    setPending({ ...read, x, y })
  }, [])

  useEffect(() => {
    let timer: number | undefined
    const onChange = () => {
      const root = rootRef.current
      if (root) {
        selecting.current = markSelectingLayers(root, pageStyles.selecting, selecting.current)
        selRange.current = placeEndOfContent(root, pageStyles.endOfContent, selRange.current)
      }
      window.clearTimeout(timer)
      timer = window.setTimeout(updateSelection, 250)
    }
    const onPointer = (down: boolean) => () => {
      pointerDown.current = down
      if (!down) window.setTimeout(updateSelection, 80)
    }
    const onDown = onPointer(true)
    const onUp = onPointer(false)
    document.addEventListener('selectionchange', onChange)
    document.addEventListener('pointerdown', onDown, true)
    document.addEventListener('pointerup', onUp, true)
    document.addEventListener('pointercancel', onUp, true)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('selectionchange', onChange)
      document.removeEventListener('pointerdown', onDown, true)
      document.removeEventListener('pointerup', onUp, true)
      document.removeEventListener('pointercancel', onUp, true)
    }
  }, [updateSelection])

  // ---- Kaydırma: scroll tracking ----
  useEffect(() => {
    if (paged || !stage) return
    let raf = 0
    const onScroll = () => {
      if (raf) return
      raf = requestAnimationFrame(() => {
        raf = 0
        updateCurrent()
        if (window.getSelection()?.isCollapsed === false) updateSelection()
      })
    }
    stage.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      stage.removeEventListener('scroll', onScroll)
      if (raf) cancelAnimationFrame(raf)
    }
  }, [paged, stage, updateCurrent, updateSelection])

  // Kaydırma: keep the reading position when the scale changes (resize, panel, zoom).
  const prevScale = useRef<number | null>(null)
  useLayoutEffect(() => {
    if (!ready) return
    if (!paged && prevScale.current !== null && prevScale.current !== scale && stage) {
      if (skipAnchorRestore.current) {
        skipAnchorRestore.current = false
      } else {
        const { page, frac } = lastAnchor.current
        const el = pageEl(page)
        if (el) {
          const r = el.getBoundingClientRect()
          const line = stage.getBoundingClientRect().top + Math.min(stage.clientHeight / 3, 120)
          stage.scrollBy(0, r.top + frac * r.height - line)
        }
      }
    }
    prevScale.current = scale
  }, [scale, ready, paged, stage, pageEl])

  // ---- Opening position (Kaydırma scrolls there once sizes are known, then re-aligns once) ----
  const handledInitial = useRef<number | undefined>(undefined)
  useEffect(() => {
    if (paged || !ready || !startPage) return
    const key = startPage + (sizesDone ? 0.5 : 0)
    if (handledInitial.current === key) return
    handledInitial.current = key
    if (sizesDone && userMoved.current) return
    const raf = requestAnimationFrame(() => {
      lastAnchor.current = { page: startPage, frac: 0 }
      scrollToPageTop(startPage)
    })
    return () => cancelAnimationFrame(raf)
  }, [paged, ready, sizesDone, startPage, scrollToPageTop])

  // ---- Mode switch keeps the page ----
  const prevMode = useRef(mode)
  useLayoutEffect(() => {
    if (prevMode.current === mode || !ready) return
    prevMode.current = mode
    userMoved.current = true
    const page = currentPageRef.current
    if (mode === 'scroll') {
      lastAnchor.current = { page, frac: 0 }
      const raf = requestAnimationFrame(() => scrollToPageTop(page))
      return () => cancelAnimationFrame(raf)
    }
  }, [mode, ready, scrollToPageTop])

  // ---- Remember the page (never the zoom), report progress ----
  useEffect(() => {
    if (!doc) return
    const t = window.setTimeout(() => saveView(fileId, { page: currentPage }), 400)
    return () => window.clearTimeout(t)
  }, [doc, fileId, currentPage])

  useEffect(() => {
    if (!doc || !onPageChange) return
    const t = window.setTimeout(() => onPageChange(currentPage, doc.numPages), 300)
    return () => window.clearTimeout(t)
  }, [doc, currentPage, onPageChange])

  const jumpId = jumpRequest?.id
  const jumpPage = jumpRequest?.page
  useEffect(() => {
    if (jumpId !== undefined && jumpPage && ready) showPage(jumpPage)
    // Only a new request jumps (not a mode or size change).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jumpId, jumpPage, ready])

  // ---- Zoom (temporary: pinch, double tap, Ctrl +/-/0, Ctrl+wheel) ----
  const live = useRef({ zoom, paged, fullscreen, turnPage, setBarsShown })
  useEffect(() => {
    live.current = { zoom, paged, fullscreen, turnPage, setBarsShown }
  })

  /** Sets the zoom keeping the point (cx, cy) on screen where it was. */
  const commitZoom = useCallback(
    (next: number, cx: number, cy: number) => {
      const pages = pagesRef.current
      const st = stageRef.current
      const z = clampZoom(next)
      const prev = live.current.zoom
      if (!pages || !st || Math.abs(z - prev) < 0.005) return
      const before = pages.getBoundingClientRect()
      const ox = cx - before.left
      const oy = cy - before.top
      if (!live.current.paged) skipAnchorRestore.current = true
      flushSync(() => setZoom(z))
      live.current.zoom = z
      userMoved.current = true
      const after = pages.getBoundingClientRect()
      if (z <= 1.001 && live.current.paged) st.scrollTo(0, 0)
      else st.scrollBy(z <= 1.001 ? 0 : after.left + ox * (z / prev) - cx, after.top + oy * (z / prev) - cy)
    },
    [],
  )

  const zoomAtCentre = (next: number) => {
    const st = stageRef.current
    if (!st) return
    const r = st.getBoundingClientRect()
    commitZoom(next, r.left + r.width / 2, r.top + r.height / 2)
  }

  // ---- Touch / pen / mouse on the page area: swipe, edge taps, centre tap, double tap, pinch ----
  useEffect(() => {
    const pages = pagesRef.current
    if (!stage || !pages || !ready) return

    // Live preview while pinching: a CSS transform, committed as a real re-render at the end.
    let preview: { cx: number; cy: number; ratio: number; raw: number } | null = null
    const beginPreview = (cx: number, cy: number) => {
      const r = pages.getBoundingClientRect()
      preview = { cx, cy, ratio: 1, raw: 1 }
      pages.style.transformOrigin = `${cx - r.left}px ${cy - r.top}px`
      pages.style.willChange = 'transform'
    }
    const updatePreview = (raw: number) => {
      if (!preview) return
      preview.raw = raw
      preview.ratio = clampZoom(live.current.zoom * raw) / live.current.zoom
      pages.style.transform = `scale(${preview.ratio})`
    }
    const endPreview = () => {
      const p = preview
      preview = null
      pages.style.transform = ''
      pages.style.transformOrigin = ''
      pages.style.willChange = ''
      if (p && Math.abs(p.ratio - 1) > 0.01) commitZoom(live.current.zoom * p.ratio, p.cx, p.cy)
    }

    const pointers = new Map<number, Point>()
    let gesture: { id: number; x: number; y: number; t: number; type: string; bad: boolean } | null = null
    let pinchStart = 0
    let lastTap: Tap | null = null
    let singleTimer: number | undefined
    const hasSelection = () => window.getSelection()?.isCollapsed === false

    const onDown = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return
      // Palm rejection: touches while the pen is down (or just lifted) are ignored.
      if (e.pointerType === 'touch' && penActive()) return
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (e.pointerType === 'pen') penPressed()
      if (pointers.size === 1) {
        gesture = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), type: e.pointerType, bad: hasSelection() }
        return
      }
      if (gesture) gesture.bad = true
      if (pointers.size === 2 && e.pointerType === 'touch' && !preview) {
        const [a, b] = Array.from(pointers.values())
        pinchStart = distance(a, b)
        const m = midpoint(a, b)
        beginPreview(m.x, m.y)
      }
    }
    const onMove = (e: PointerEvent) => {
      if (!pointers.has(e.pointerId)) return
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (preview && pointers.size >= 2) {
        const [a, b] = Array.from(pointers.values())
        updatePreview(pinchRatio(pinchStart, distance(a, b)))
      }
    }
    const onUp = (e: PointerEvent) => {
      if (!pointers.has(e.pointerId)) return
      pointers.delete(e.pointerId)
      if (e.pointerType === 'pen') penReleased()
      if (preview) {
        if (pointers.size < 2) endPreview()
        lastTap = null
        gesture = null
        return
      }
      const g = gesture
      if (!g || g.id !== e.pointerId) return
      gesture = null
      if (e.type !== 'pointerup' || g.bad) return
      const dx = e.clientX - g.x
      const dy = e.clientY - g.y
      const dt = performance.now() - g.t
      const L = live.current
      // A pen drag selects text or draws; it never turns pages (finger swipes do).
      if (g.type !== 'mouse' && g.type !== 'pen' && L.paged) {
        const dir = classifySwipe({ dx, dy, dt, hasSelection: hasSelection(), zoomed: L.zoom > 1.01, multiTouch: false })
        if (dir) {
          lastTap = null
          L.turnPage(dir)
          return
        }
      }
      // Taps only: short, still, not on a control, never while text is selected.
      if (g.type === 'mouse' || Math.hypot(dx, dy) > 10 || dt > 350 || hasSelection()) return
      if ((e.target as Element | null)?.closest('button, a, input, select, textarea')) return
      const r = stage.getBoundingClientRect()
      const zone = edgeZone(e.clientX, r.left, r.width, EDGE)
      if (zone && L.zoom <= 1.01) {
        lastTap = null
        window.clearTimeout(singleTimer)
        if (L.paged) L.turnPage(zone)
        else stage.scrollBy({ top: zone * stage.clientHeight * 0.85, behavior: 'smooth' })
        return
      }
      const tap: Tap = { t: performance.now(), x: e.clientX, y: e.clientY }
      if (isDoubleTap(lastTap, tap)) {
        lastTap = null
        window.clearTimeout(singleTimer)
        commitZoom(L.zoom > 1.01 ? 1 : DOUBLE_TAP_ZOOM, tap.x, tap.y)
        return
      }
      lastTap = tap
      window.clearTimeout(singleTimer)
      // A single centre tap shows / hides the bars, in full screen only.
      singleTimer = window.setTimeout(() => {
        lastTap = null
        if (live.current.fullscreen) live.current.setBarsShown((s) => !s)
      }, 300)
    }

    // Trackpad pinch on desktop arrives as ctrl+wheel.
    let wheelTimer: number | undefined
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return
      e.preventDefault()
      if (!preview) beginPreview(e.clientX, e.clientY)
      updatePreview((preview?.raw ?? 1) * wheelZoomRatio(e.deltaY, e.deltaMode))
      window.clearTimeout(wheelTimer)
      wheelTimer = window.setTimeout(endPreview, 160)
    }

    stage.addEventListener('pointerdown', onDown)
    stage.addEventListener('pointermove', onMove)
    stage.addEventListener('pointerup', onUp)
    stage.addEventListener('pointercancel', onUp)
    stage.addEventListener('wheel', onWheel, { passive: false })
    return () => {
      window.clearTimeout(singleTimer)
      window.clearTimeout(wheelTimer)
      stage.removeEventListener('pointerdown', onDown)
      stage.removeEventListener('pointermove', onMove)
      stage.removeEventListener('pointerup', onUp)
      stage.removeEventListener('pointercancel', onUp)
      stage.removeEventListener('wheel', onWheel)
      pages.style.transform = ''
    }
  }, [stage, ready, commitZoom])

  // ---- Highlights ----
  const createFrom = useCallback(
    (sel: PendingSelection, c: string, comment?: string) => {
      for (const part of sel.parts) {
        onCreateHighlight({ page: part.page, rects: part.rects, selectedText: part.text, color: c }, comment)
      }
      clearPageSelection()
      setPending(null)
      // The page reports the result with a single notice (see PdfPage.onCreateHighlight).
    },
    [onCreateHighlight],
  )

  const createHighlight = (c: string) => {
    if (!pending) return
    setColor(c)
    writeKey(COLOR_KEY, c)
    createFrom(pending, c)
  }

  const createCommented = async () => {
    const sel = pending
    if (!sel) return
    const text = await prompt({
      title: 'Yorumlu vurgu',
      message: sel.parts.map((p) => p.text).join(' … ').slice(0, 200),
      label: 'Yorum (isteğe bağlı)',
      multiline: true,
      allowEmpty: true,
      confirmLabel: 'Vurgula',
    })
    if (text === null) return
    createFrom(sel, color, text.trim() || undefined)
  }

  // "Vurgulama modu": a stable selection becomes a highlight right away.
  useEffect(() => {
    if (!highlightMode || !pending) return
    const t = window.setTimeout(() => {
      if (pointerDown.current) return
      createFrom(pending, color)
    }, 450)
    return () => window.clearTimeout(t)
  }, [highlightMode, pending, color, createFrom])

  const selectionText = () => (pending ? pending.parts.map((p) => p.text.trim()).join(' ') : '')
  const quoteSelection = () => {
    if (!pending || !onQuote) return
    onQuote(pending.parts[0].page, selectionText())
    clearSelection()
    toast.success('Nota eklendi')
  }
  const copySelection = () => {
    const text = selectionText()
    if (!text) return
    void navigator.clipboard?.writeText(text).then(
      () => toast.success('Kopyalandı'),
      () => toast.error('Kopyalanamadı'),
    )
    clearSelection()
  }

  // ---- View options ----
  const changeMode = (next: ReadMode) => {
    if (next === mode) return
    writeKey(MODE_KEY, next)
    setZoom(1)
    setTurnDir(0)
    setMode(next)
  }
  const changeSpread = (on: boolean) => {
    setSpreadPref(on)
    writeKey(SPREAD_KEY, on ? '1' : '0')
  }
  const changeNight = (on: boolean) => {
    setNight(on)
    writeKey(NIGHT_KEY, on ? '1' : '0')
  }
  const changeHighlightMode = (on: boolean) => {
    setHighlightMode(on)
    writeKey(HLMODE_KEY, on ? '1' : '0')
    if (on) toast.info('Vurgulama modu açık: seçtiğiniz metin otomatik vurgulanır.')
  }

  // Popover: closes on a tap elsewhere or Esc.
  useEffect(() => {
    if (!viewMenu) return
    const close = (e: Event) => {
      if ((e.target as HTMLElement | null)?.closest('[data-reader-menu]')) return
      setViewMenu(false)
    }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [viewMenu])

  // ---- Contents sheet ----
  const changeSheetTab = (tab: SidebarTab) => {
    setSheetTab(tab)
    writeKey(SHEET_KEY, tab)
  }
  const jumpFromSheet = (page: number) => {
    setSheetOpen(false)
    showPage(page)
  }

  // ---- Search ----
  const openSearch = () => {
    setSearchOpen(true)
    setViewMenu(false)
    if (fullscreen) setBarsShown(true)
    window.setTimeout(() => {
      searchInputRef.current?.focus()
      searchInputRef.current?.select()
    }, 0)
  }
  const closeSearch = () => {
    setSearchOpen(false)
    rootRef.current?.focus({ preventScroll: true })
  }

  const activePage = search.active?.page
  const followedSerial = useRef(-1)
  useEffect(() => {
    if (!searchOpen || !activePage) return
    if (followedSerial.current === search.serial) return
    followedSerial.current = search.serial
    // Jumping to a match must never take the cursor out of the search field: the user is still
    // typing ("h" finds matches before "ello" arrives). Keep it there through the page change.
    const input = searchInputRef.current
    const typing = !!input && document.activeElement === input
    showPage(activePage)
    if (!typing) return
    const keep = () => {
      if (input.isConnected && document.activeElement !== input) input.focus({ preventScroll: true })
    }
    keep()
    const raf = window.requestAnimationFrame(keep)
    const t = window.setTimeout(keep, 120)
    return () => {
      window.cancelAnimationFrame(raf)
      window.clearTimeout(t)
    }
    // Follow the active match only (not mode/size changes).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchOpen, activePage, search.serial])

  // ---- Keyboard ----
  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const mod = e.ctrlKey || e.metaKey
    if (mod && e.key.toLowerCase() === 'f') {
      e.preventDefault()
      openSearch()
      return
    }
    if (e.key === 'Escape') {
      if (viewMenu || sheetOpen || searchOpen || inkOn || zoomed) {
        e.preventDefault()
        e.stopPropagation()
        if (viewMenu) setViewMenu(false)
        else if (sheetOpen) setSheetOpen(false)
        else if (searchOpen) closeSearch()
        else if (inkOn) setInkOn(false)
        else zoomAtCentre(1)
      }
      return
    }
    const t = e.target as HTMLElement
    if (t.isContentEditable || /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName)) return
    if (mod && (e.key === '=' || e.key === '+')) {
      e.preventDefault()
      zoomAtCentre(zoom * 1.25)
      return
    }
    if (mod && (e.key === '-' || e.key === '_')) {
      e.preventDefault()
      zoomAtCentre(zoom / 1.25)
      return
    }
    if (mod && e.key === '0') {
      e.preventDefault()
      zoomAtCentre(1)
      return
    }
    if (mod || e.altKey || !ready) return
    const next = e.key === 'PageDown' || (e.key === ' ' && !e.shiftKey)
    const prev = e.key === 'PageUp' || (e.key === ' ' && e.shiftKey)
    if (paged) {
      // Arrow keys pan a zoomed page instead of turning it.
      if (next || prev || (!zoomed && (e.key === 'ArrowRight' || e.key === 'ArrowLeft'))) {
        e.preventDefault()
        turnPage(next || e.key === 'ArrowRight' ? 1 : -1)
      }
      return
    }
    const st = stageRef.current
    if (!st) return
    if (next || prev) {
      e.preventDefault()
      st.scrollBy({ top: (next ? 1 : -1) * st.clientHeight * 0.85, behavior: 'smooth' })
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      st.scrollBy({ top: e.key === 'ArrowDown' ? 64 : -64 })
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault()
      turnPage(e.key === 'ArrowRight' ? 1 : -1)
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault()
      scrollToPageTop(e.key === 'Home' ? 1 : numPages)
    }
  }

  const byPage = useMemo(() => {
    const map = new Map<number, Note[]>()
    for (const n of highlights) {
      const p = n.pdfAnchor?.page
      if (!p) continue
      const list = map.get(p)
      if (list) list.push(n)
      else map.set(p, [n])
    }
    return map
  }, [highlights])

  const searchQuery = searchOpen ? search.query : ''
  const scanned = indexInfo.status?.scannedLikely === true || indexInfo.status?.ocrIncomplete === true
  const ocrHere = ocr.fileId === fileId
  const ocrRunning = ocr.running && ocrHere
  const ocrFailed = !ocr.running && ocrHere && ocr.error !== null
  const recognizePage = () => {
    if (doc) ocrPage(fileId, doc, currentPage)
  }
  const recognizeBook = () => {
    if (doc) void ocrBook(fileId, doc, currentPage)
  }
  const searchNote = ocrRunning
    ? `Metin tanınıyor: ${Math.min(ocr.done, ocr.total)} / ${ocr.total} sayfa`
    : ocrFailed
      ? ocr.error === 'network'
        ? 'Metin tanınamadı: ilk kullanımda dil verisi için internet gerekir.'
        : 'Metin tanınamadı. Yeniden deneyin.'
      : indexInfo.status?.ocrIncomplete
        ? 'Bu PDF’nin bazı sayfalarının metni henüz tanınmadı; arama yalnızca tanınan sayfalarda çalışır.'
        : scanned
          ? 'Bu PDF taranmış görünüyor; içinde arama yapılamaz.'
          : indexInfo.progress
            ? `Metin dizinleniyor: ${indexInfo.progress[0]} / ${indexInfo.progress[1]}`
            : null
  const searchNoteActions =
    ocrRunning ? (
      <Button size="sm" onClick={cancelOcr}>
        Durdur
      </Button>
    ) : scanned || ocrFailed ? (
      <>
        <Button size="sm" onClick={recognizePage}>
          Metni tanı
        </Button>
        <Button size="sm" onClick={recognizeBook}>
          Tüm kitabı tanı
        </Button>
      </>
    ) : null
  const label = numPages === 0 ? '– / –' : spreadOn ? spreadLabel(shownPages, numPages) : `${currentPage} / ${numPages}`
  const lastShown = shownPages[shownPages.length - 1] ?? currentPage

  const renderPage = (p: number, eager: boolean) => {
    const size = knownSize(p) ?? curSize
    return (
      <PdfPageView
        key={p}
        doc={doc!}
        pageNumber={p}
        baseWidth={size.w}
        baseHeight={size.h}
        scale={scale}
        scrollRoot={stage}
        eager={eager}
        highlights={byPage.get(p) ?? EMPTY_NOTES}
        onHighlightClick={onHighlightClick}
        ink={ink}
        searchQuery={searchQuery}
        activeMatch={search.active?.page === p ? search.active.index : -1}
        activeSerial={search.serial}
        fileId={fileId}
        ocrStamp={ocrStamps[p] ?? 0}
      />
    )
  }

  return (
    <div
      ref={rootRef}
      className={styles.root}
      data-theme={night ? 'dark' : undefined}
      data-fullscreen={fullscreen ? '' : undefined}
      data-bars={barsShown ? 'shown' : 'hidden'}
      data-mode={mode}
      data-ink={inkOn ? '' : undefined}
      data-current-page={currentPage}
      tabIndex={0}
      aria-label="PDF okuyucu"
      onKeyDown={onKeyDown}
      onPointerDown={() => {
        userMoved.current = true
        if (!interacted) setInteracted(true)
      }}
      onWheel={() => {
        userMoved.current = true
      }}
    >
      <header className={styles.top} inert={!barsShown || undefined}>
        <div className={styles.topBar} role="toolbar" aria-label="PDF araç çubuğu">
          {leading}
          <h1 className={styles.title} title={title}>
            {title}
          </h1>
          <div className={styles.actions}>
            <IconButton
              label="Ara"
              icon={<Icon icon={SearchIcon} />}
              pressed={searchOpen}
              disabled={!doc}
              onClick={() => (searchOpen ? closeSearch() : openSearch())}
            />
            <IconButton
              label="İçindekiler"
              icon={<Icon icon={ContentsIcon} />}
              pressed={sheetOpen}
              disabled={!doc}
              onClick={() => {
                setViewMenu(false)
                setSheetOpen((o) => !o)
              }}
            />
            <IconButton
              label="Kalem"
              icon={<Icon icon={PenIcon} />}
              pressed={inkOn}
              disabled={!doc}
              onClick={() => {
                setViewMenu(false)
                setInkOn((o) => !o)
              }}
            />
            {onTogglePanel && (
              <IconButton label="Not paneli" icon={<Icon icon={NotePanelIcon} />} pressed={!!panelOpen} onClick={onTogglePanel} />
            )}
            {onToggleFullscreen && (
              <IconButton
                label={fullscreen ? 'Tam ekrandan çık' : 'Tam ekran'}
                icon={<Icon icon={fullscreen ? FullscreenExitIcon : FullscreenIcon} />}
                pressed={fullscreen}
                onClick={onToggleFullscreen}
              />
            )}
            <span className={styles.menuAnchor} data-reader-menu="">
              <IconButton
                label="Görünüm"
                icon={<Icon icon={ViewOptionsIcon} size={24} strokeWidth={2} />}
                pressed={viewMenu}
                aria-expanded={viewMenu}
                onClick={() => setViewMenu((o) => !o)}
              />
              {viewMenu && (
                <ReaderViewMenu
                  mode={mode}
                  onMode={changeMode}
                  spread={spreadPref}
                  spreadAvailable={spreadAvailable}
                  onSpread={changeSpread}
                  night={night}
                  onNight={changeNight}
                  highlightMode={highlightMode}
                  onHighlightMode={changeHighlightMode}
                  extra={menuExtra}
                  ocr={
                    scanned || ocrRunning || ocrFailed
                      ? { running: ocrRunning, label: searchNote, onPage: recognizePage, onBook: recognizeBook, onStop: cancelOcr }
                      : undefined
                  }
                />
              )}
            </span>
          </div>
        </div>
        {searchOpen && <ReaderSearchBar search={search} inputRef={searchInputRef} onClose={closeSearch} note={searchNote} noteActions={searchNoteActions} />}
      </header>

      <div ref={stageWrapRef} className={styles.stageWrap}>
        {error ? (
          <div className={`${styles.status} ${styles.statusError}`} role="alert">
            {error}
          </div>
        ) : !ready ? (
          <div className={styles.status}>PDF yükleniyor…</div>
        ) : paged ? (
          <div
            ref={setStage}
            className={styles.pagedStage}
            data-paged-stage=""
            data-spread={spreadOn ? '' : undefined}
            data-zoomed={zoomed ? '' : undefined}
          >
            <div ref={pagesRef} className={`${styles.pagedPages} ${night ? pageStyles.night : ''}`}>
              {(spreadOn ? spreadWindow(spreadStart(currentPage, numPages), numPages) : pagedWindow(currentPage, numPages)).map((p) => {
                const isCurrent = shownPages.includes(p)
                return (
                  <div
                    key={p}
                    className={`${isCurrent ? styles.slot : styles.slotHidden} ${
                      isCurrent && turnDir !== 0 ? (turnDir > 0 ? styles.enterNext : styles.enterPrev) : ''
                    }`}
                    aria-hidden={isCurrent ? undefined : true}
                    data-side={shownPages.length === 2 && isCurrent ? (p === shownPages[0] ? 'left' : 'right') : undefined}
                  >
                    {renderPage(p, true)}
                  </div>
                )
              })}
            </div>
          </div>
        ) : (
          <div ref={setStage} className={styles.scrollStage} data-scroll-stage="" data-zoomed={zoomed ? '' : undefined}>
            <div ref={pagesRef} className={`${styles.scrollPages} ${night ? pageStyles.night : ''}`}>
              {Array.from({ length: numPages }, (_, i) => renderPage(i + 1, false))}
            </div>
          </div>
        )}
        {inkOn && ready && (
          <InkToolbar
            store={inkStore}
            mode={inkSettings.mode}
            color={inkSettings.color}
            onMode={(m) => changeInk({ mode: m })}
            onColor={(c) => changeInk({ color: c })}
            onClose={() => setInkOn(false)}
          />
        )}
        {fullscreen && !barsShown && ready && (
          <span className={styles.quietLabel} aria-hidden="true">
            {label}
          </span>
        )}
      </div>

      <footer className={styles.bottom} inert={!barsShown || undefined}>
        <ReaderBottomBar
          page={currentPage}
          numPages={numPages}
          label={label}
          canPrev={ready && currentPage > 1}
          canNext={ready && lastShown < numPages}
          onPrev={() => turnPage(-1)}
          onNext={() => turnPage(1)}
          onGoTo={(p) => {
            showPage(p)
            refocusReader()
          }}
        />
      </footer>

      {sheetOpen && doc && (
        <>
          <button type="button" className={styles.sheetBackdrop} aria-label="İçindekileri kapat" onClick={() => setSheetOpen(false)} />
          <aside className={styles.sheet} aria-label="İçindekiler">
            <div className={styles.sheetHead}>
              <h2 className={styles.sheetTitle}>{title || 'İçindekiler'}</h2>
              <IconButton label="Kapat" icon={<Icon icon={CloseIcon} />} onClick={() => setSheetOpen(false)} />
            </div>
            <PdfSidebar
              doc={doc}
              numPages={numPages}
              sizes={sizes}
              currentPage={currentPage}
              highlights={highlights}
              tab={sheetTab}
              onTabChange={changeSheetTab}
              onJump={jumpFromSheet}
              onOpenNote={onHighlightClick}
            />
          </aside>
        </>
      )}

      {pending && !highlightMode && (
        <SelectionBar
          x={pending.x}
          y={pending.y}
          color={color}
          onHighlight={createHighlight}
          onComment={() => void createCommented()}
          onCopy={copySelection}
          onQuote={onQuote ? quoteSelection : undefined}
        />
      )}
    </div>
  )
}
