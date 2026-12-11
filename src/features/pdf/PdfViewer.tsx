import type { ReactNode } from 'react'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from 'react'
import { flushSync } from 'react-dom'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { getPdfFile } from '../../data'
import type { Note, PdfAnchor } from '../../data'
import {
  BookOpenIcon,
  ChevronDownIcon,
  MoreIcon,
  CloseIcon,
  Icon,
  IconButton,
  PlusIcon,
  SearchIcon,
  usePrompt,
  useToast,
} from '../../components/ui'
import { HIGHLIGHT_COLORS } from './colors'
import {
  clampRatio,
  distance,
  doubleTapTarget,
  isDoubleTap,
  midpoint,
  pinchRatio,
  placeFloatingBar,
  wheelZoomRatio,
  type Point,
  type Tap,
} from './gesture'
import { getPdfIndexStatus, indexPdfText, subscribePdfIndexProgress } from './indexPdfText'
import type { PdfIndexStatus } from './indexStatus'
import { clampPage, classifySwipe, edgeZone, pagedFitScale, pagedWindow } from './paged'
import { attachPenSelection } from './penSelect'
import { canSpread, spreadFitDims, spreadLabel, spreadPages, spreadStart, spreadWindow, turnSpread } from './spread'
import { useWakeLock } from './wakeLock'
import { PdfPageView } from './PdfPageView'
import { PdfSidebar, type SidebarTab } from './PdfSidebar'
import { ChevronUpIcon, CommentHighlightIcon, FillIcon, FocusIcon, HighlightModeIcon, NotePanelIcon, MinusIcon, NightIcon, SidebarIcon } from './pdfIcons'
import { loadSavedView, saveView } from './savedView'
import { markSelectingLayers, placeEndOfContent, readSelection, type ReadSelection } from './selection'
import { usePdfSearch } from './usePdfSearch'
import styles from './PdfViewer.module.css'

export interface PdfViewerProps {
  fileId: string
  initialPage?: number
  highlights: Note[]
  /** `comment` is the optional text typed with the "yorumlu vurgu" action (ignored by older callers). */
  onCreateHighlight: (anchor: PdfAnchor, comment?: string) => void
  onHighlightClick?: (noteId: string) => void
  /** Called (debounced) when the visible page changes; use it to update reading progress. */
  onPageChange?: (page: number, pageCount: number) => void
  /** Reading-first mode: toolbar starts hidden (tap the top edge or scroll up to bring it back). */
  focusMode?: boolean
  onToggleFocus?: () => void
  /** Fill the screen: the page spans the reading area's width (one page, scroll within it). */
  fillMode?: boolean
  onToggleFill?: () => void
  /** Note panel toggle, shown in the toolbar when given. */
  panelOpen?: boolean
  onTogglePanel?: () => void
  /** Fewer toolbar controls (narrow pane next to the note panel). */
  compact?: boolean
  /** When this turns true the zoom switches to fit-width (e.g. the note panel opened). */
  fitKey?: boolean
  /** Scrolls to `page` whenever `id` changes. */
  jumpRequest?: { id: number; page: number } | null
  /** "Alıntı" in the selection bar: selection text and the page it starts on. */
  onQuote?: (page: number, text: string) => void
  /** Toolbar slot, far left (e.g. a back link). */
  leading?: ReactNode
  /** Toolbar slot on the right, before the overflow menu (e.g. the note panel toggle). */
  trailing?: ReactNode
  /** Extra items at the top of the overflow menu (e.g. the reading timer). */
  menuExtra?: ReactNode
}

const ZOOM_STEPS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4]
const MIN_SCALE = 0.25
const MAX_SCALE = 4
const PAGE_PADDING = 24
const COLOR_KEY = 'pdf-highlight-color'
const NIGHT_KEY = 'akademik-not:pdf-night'
const HLMODE_KEY = 'akademik-not:pdf-highlight-mode'
const SIDEBAR_KEY = 'akademik-not:pdf-sidebar'
const PAGED_KEY = 'akademik-not:pdf-paged'
const SPREAD_KEY = 'akademik-not:pdf-spread'
const CHROME_IDLE_MS = 4000
/** Widest a page gets in scroll mode at 'fit' (CSS px). */
const MAX_READ_WIDTH = 900
const PAGED_PADDING = 12
const EMPTY_NOTES: Note[] = []
const COLORS = HIGHLIGHT_COLORS.map((c) => c.color)

type ZoomMode = 'fit' | number

interface PageSize {
  w: number
  h: number
}

interface PendingSelection extends ReadSelection {
  x: number
  y: number
}

function getScrollParent(el: HTMLElement | null): HTMLElement | null {
  let node = el?.parentElement ?? null
  while (node) {
    const oy = getComputedStyle(node).overflowY
    if (oy === 'auto' || oy === 'scroll') return node
    node = node.parentElement
  }
  return null
}

function readFlag(key: string): boolean {
  try {
    return localStorage.getItem(key) === '1'
  } catch {
    return false
  }
}

function writeFlag(key: string, value: boolean) {
  try {
    localStorage.setItem(key, value ? '1' : '0')
  } catch {
    /* ignore */
  }
}

function loadColor(): string {
  try {
    const c = localStorage.getItem(COLOR_KEY)
    if (c && COLORS.includes(c)) return c
  } catch {
    /* ignore */
  }
  return COLORS[0]
}

function loadSidebar(): { open: boolean; tab: SidebarTab } {
  try {
    const raw = localStorage.getItem(SIDEBAR_KEY)
    if (raw) {
      const v = JSON.parse(raw) as { open?: boolean; tab?: SidebarTab }
      const tab = v.tab === 'outline' || v.tab === 'highlights' ? v.tab : 'thumbs'
      return { open: Boolean(v.open) && window.matchMedia('(min-width: 721px)').matches, tab }
    }
  } catch {
    /* ignore */
  }
  return { open: false, tab: 'thumbs' }
}

/** Remounts the inner viewer per file so all state resets cleanly. */
export function PdfViewer(props: PdfViewerProps) {
  return <PdfViewerInner key={props.fileId} {...props} />
}

function PdfViewerInner({
  fileId,
  initialPage,
  highlights,
  onCreateHighlight,
  onHighlightClick,
  onPageChange,
  focusMode,
  onToggleFocus,
  fillMode,
  onToggleFill,
  panelOpen,
  onTogglePanel,
  compact,
  fitKey,
  jumpRequest,
  onQuote,
  leading,
  trailing,
  menuExtra,
}: PdfViewerProps) {
  const toast = useToast()
  const prompt = usePrompt()
  const rootRef = useRef<HTMLDivElement>(null)
  const chromeRef = useRef<HTMLDivElement>(null)
  const viewRef = useRef<HTMLDivElement>(null)
  const pagesRef = useRef<HTMLDivElement>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)
  const [scrollRoot, setScrollRoot] = useState<HTMLElement | null>(null)
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [sizes, setSizes] = useState<PageSize[]>([])
  const [sizesDone, setSizesDone] = useState(false)
  const [containerWidth, setContainerWidth] = useState(0)
  const [saved] = useState(() => loadSavedView(fileId))
  const [zoom, setZoom] = useState<ZoomMode>(saved?.zoom ?? 'fit')
  const [paged, setPaged] = useState(() => readFlag(PAGED_KEY))
  const [stageHeight, setStageHeight] = useState(0)
  // Two-page spread preference (on by default; only applies when the area is landscape and wide).
  const [spreadPref, setSpreadPref] = useState(() => {
    try {
      return localStorage.getItem(SPREAD_KEY) !== '0'
    } catch {
      return true
    }
  })
  const [chromeTick, setChromeTick] = useState(0)
  const [interacted, setInteracted] = useState(false)
  const [turnDir, setTurnDir] = useState<-1 | 0 | 1>(0)
  // Paged mode starts on the requested page right away (continuous mode scrolls there once sizes are known).
  const [currentPage, setCurrentPage] = useState(() => (readFlag(PAGED_KEY) ? Math.max(1, (initialPage ?? saved?.page) || 1) : 1))
  const [pageDraft, setPageDraft] = useState<string | null>(null)
  const [color, setColor] = useState(loadColor)
  const [pending, setPending] = useState<PendingSelection | null>(null)
  const [highlightMode, setHighlightMode] = useState(() => readFlag(HLMODE_KEY))
  const [menuOpen, setMenuOpen] = useState(false)
  const [colorMenu, setColorMenu] = useState(false)
  useEffect(() => {
    if (!menuOpen) return
    const close = (e: Event) => {
      const t = e.target as HTMLElement | null
      if (t?.closest('[data-pdf-menu]')) return
      setMenuOpen(false)
    }
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setMenuOpen(false)
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', esc)
    }
  }, [menuOpen])
  const [night, setNight] = useState(() => readFlag(NIGHT_KEY))
  const [sidebar, setSidebar] = useState(loadSidebar)
  const [searchOpen, setSearchOpen] = useState(false)
  const [chromeHidden, setChromeHidden] = useState(!!focusMode)
  const focusRef = useRef(!!focusMode)
  const syncVarsRef = useRef<(() => void) | null>(null)
  useEffect(() => {
    focusRef.current = !!focusMode
    syncVarsRef.current?.()
  }, [focusMode])
  const [indexInfo, setIndexInfo] = useState<{ progress: [number, number] | null; status: PdfIndexStatus | null }>({
    progress: null,
    status: null,
  })

  const startPage = initialPage ?? saved?.page
  const lastAnchor = useRef({ page: 1, frac: 0 })
  const prevScale = useRef<number | null>(null)
  const userMoved = useRef(false)
  const skipAnchorRestore = useRef(false)
  const pointerDown = useRef(false)
  const selecting = useRef<Set<Element>>(new Set())
  const selRange = useRef<Range | null>(null)
  const numPages = doc?.numPages ?? 0
  const lastTop = useRef(0)
  const programmaticUntil = useRef(0)
  const keepChrome = useRef(false)
  const tapStart = useRef<{ x: number; y: number; t: number } | null>(null)
  const stageRef = useRef<HTMLDivElement>(null)

  const search = usePdfSearch(doc, fileId, currentPage)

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
      try {
        for (let p = 1; p <= doc.numPages; p++) {
          const page = await doc.getPage(p)
          const vp = page.getViewport({ scale: 1 })
          acc.push({ w: vp.width, h: vp.height })
          page.cleanup()
          if (cancelled) return
          if (p === 1 || p % 25 === 0) setSizes(acc.slice())
          if (p % 10 === 0) await new Promise((r) => setTimeout(r, 0))
        }
        if (cancelled) return
        setSizes(acc.slice())
        setSizesDone(true)
      } catch (err) {
        if (!cancelled) console.error('PDF size scan failed', err)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [doc])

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

  // ---- Scroll parent, container width, chrome height ----
  useLayoutEffect(() => {
    const root = rootRef.current
    const view = viewRef.current
    if (!root || !view) return
    const sr = getScrollParent(root)
    setScrollRoot(sr)
    let timer: number | undefined
    const ro = new ResizeObserver(() => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => setContainerWidth(view.clientWidth), 120)
    })
    setContainerWidth(view.clientWidth)
    ro.observe(view)

    const syncVars = () => {
      root.style.setProperty('--pdf-chrome-h', `${chromeRef.current?.offsetHeight ?? 56}px`)
      root.style.setProperty('--pdf-viewport-h', `${sr?.clientHeight ?? window.innerHeight}px`)
      // In focus mode the toolbar floats over the page, so the page gets the full height.
      const chromeH = focusRef.current ? 0 : (chromeRef.current?.offsetHeight ?? 56)
      setStageHeight(Math.max(0, (sr?.clientHeight ?? window.innerHeight) - chromeH))
    }
    syncVars()
    syncVarsRef.current = syncVars
    const ro2 = new ResizeObserver(syncVars)
    if (chromeRef.current) ro2.observe(chromeRef.current)
    ro2.observe(sr ?? document.documentElement)
    return () => {
      window.clearTimeout(timer)
      ro.disconnect()
      ro2.disconnect()
    }
  }, [])

  const firstWidth = sizes[0]?.w ?? 595
  // Scroll mode fits the width, but never wider than a comfortable reading column.
  const widthFitScale =
    containerWidth > 0 ? Math.max(MIN_SCALE, Math.min(containerWidth - PAGE_PADDING * 2, MAX_READ_WIDTH) / firstWidth) : 1
  const spreadAvailable = canSpread(containerWidth, stageHeight, sizes[0])
  const spreadOn = paged && !fillMode && spreadPref && spreadAvailable && numPages > 0
  const spreadOnRef = useRef(spreadOn)
  // The pages on screen in paged mode: one, or a spread whose left page is the current page.
  const shownPages = useMemo(
    () => (spreadOn ? spreadPages(spreadStart(currentPage, numPages), numPages) : [currentPage]),
    [spreadOn, currentPage, numPages],
  )
  const curSize = sizes[currentPage - 1] ?? sizes[0]
  const fitDims = spreadOn ? spreadFitDims(shownPages.map((p) => sizes[p - 1] ?? sizes[0])) : curSize
  const fitScale =
    paged && fillMode && curSize && containerWidth > 0
      ? Math.min(MAX_SCALE, Math.max(MIN_SCALE, (containerWidth - (PAGED_PADDING + 12) * 2) / curSize.w))
      : paged && fitDims && containerWidth > 0 && stageHeight > 0
      ? pagedFitScale(containerWidth, stageHeight, fitDims.w, fitDims.h, PAGED_PADDING + 12, MIN_SCALE, MAX_SCALE)
      : widthFitScale
  const scale = Math.min(MAX_SCALE, zoom === 'fit' ? Math.min(fitScale, MAX_SCALE) : zoom)
  const scaleRef = useRef(scale)
  const fitScaleRef = useRef(fitScale)
  useEffect(() => {
    scaleRef.current = scale
    fitScaleRef.current = fitScale
    spreadOnRef.current = spreadOn
  }, [scale, fitScale, spreadOn])

  useWakeLock(interacted && !!doc)

  // Pen drags select text (see penSelect.ts).
  useEffect(() => {
    const root = rootRef.current
    return root ? attachPenSelection(root) : undefined
  }, [])

  // Focus mode: the toolbar fades away after a few idle seconds; a tap at the top brings it back.
  useEffect(() => {
    if (!focusMode || chromeHidden || menuOpen || searchOpen || pageDraft !== null || pending) return
    const t = window.setTimeout(() => setChromeHidden(true), CHROME_IDLE_MS)
    return () => window.clearTimeout(t)
  }, [focusMode, chromeHidden, menuOpen, searchOpen, pageDraft, pending, currentPage, chromeTick])

  const chromeHeight = () => chromeRef.current?.offsetHeight ?? 56

  const pageEl = useCallback(
    (n: number) => pagesRef.current?.querySelector<HTMLElement>(`[data-page-number="${n}"]`) ?? null,
    [],
  )

  const scrollToPage = useCallback(
    (n: number, behavior: ScrollBehavior = 'auto') => {
      const target = Math.min(Math.max(1, n), Math.max(1, numPages))
      if (paged) {
        setTurnDir(0)
        setCurrentPage(target)
        return
      }
      programmaticUntil.current = Date.now() + 900
      pageEl(target)?.scrollIntoView({ block: 'start', behavior })
    },
    [numPages, pageEl, paged],
  )

  // Current page + anchor (page and fraction) from the scroll position: binary search over the
  // page boxes (O(log n) layout reads, fine for 300+ pages).
  const updateCurrent = useCallback(() => {
    const pages = pagesRef.current
    if (paged || !pages || pages.children.length === 0) return
    const top = scrollRoot ? scrollRoot.getBoundingClientRect().top : 0
    const line = top + chromeHeight() + 24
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
    const page = found + 1
    lastAnchor.current = { page, frac: Math.min(1, Math.max(0, frac)) }
    setCurrentPage(page)
  }, [scrollRoot, paged])

  // ---- Selection -> floating highlight bar / highlight mode ----
  const updateSelection = useCallback(() => {
    const root = rootRef.current
    if (!root) return
    const read = readSelection(root)
    if (!read) {
      setPending(null)
      return
    }
    const coarse = window.matchMedia('(pointer: coarse)').matches
    const { x, y } = placeFloatingBar({
      selTop: read.top,
      selBottom: read.bottom,
      selCenterX: read.centerX,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      coarse,
    })
    setPending({ ...read, x, y })
  }, [])

  useEffect(() => {
    let timer: number | undefined
    const onChange = () => {
      const root = rootRef.current
      if (root) {
        selecting.current = markSelectingLayers(root, styles.selecting, selecting.current)
        selRange.current = placeEndOfContent(root, styles.endOfContent, selRange.current)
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

  // ---- Scroll tracking ----
  useEffect(() => {
    const target: HTMLElement | Window = scrollRoot ?? window
    let raf = 0
    const onScroll = () => {
      if (raf) return
      raf = requestAnimationFrame(() => {
        raf = 0
        updateCurrent()
        // Auto-hide the toolbar while reading down, bring it back on scroll up.
        const top = scrollRoot ? scrollRoot.scrollTop : window.scrollY
        const d = top - lastTop.current
        if (Date.now() < programmaticUntil.current) lastTop.current = top
        else if (Math.abs(d) > 14) {
          lastTop.current = top
          // Never toggle the toolbar mid-selection: the layout shift moves text under the handle.
          const selActive = window.getSelection()?.isCollapsed === false
          if (selActive) {
            /* keep as is */
          } else if (d < 0 || top < 80) setChromeHidden(false)
          else if (focusRef.current && !keepChrome.current) setChromeHidden(true)
        }
        if (window.getSelection()?.isCollapsed === false) updateSelection()
      })
    }
    target.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      target.removeEventListener('scroll', onScroll)
      if (raf) cancelAnimationFrame(raf)
    }
  }, [scrollRoot, updateCurrent, updateSelection])

  // Restore position when the scale changes (zoom / fit-width resize).
  useLayoutEffect(() => {
    if (!doc) return
    if (prevScale.current !== null && prevScale.current !== scale) {
      if (paged) {
        /* paged mode has no scroll position to keep */
      } else if (skipAnchorRestore.current) {
        skipAnchorRestore.current = false
      } else {
        const { page, frac } = lastAnchor.current
        const el = pageEl(page)
        if (el && scrollRoot) {
          const line = scrollRoot.getBoundingClientRect().top + chromeHeight() + 24
          scrollRoot.scrollBy(0, el.getBoundingClientRect().top + frac * el.getBoundingClientRect().height - line)
        }
      }
    }
    prevScale.current = scale
  }, [scale, doc, pageEl, scrollRoot, paged])

  // ---- initialPage / remembered page ----
  const handledInitial = useRef<number | undefined>(undefined)
  useEffect(() => {
    if (!doc || sizes.length === 0 || !startPage) return
    const key = startPage + (sizesDone ? 0.5 : 0)
    if (handledInitial.current === key) return
    // First jump as soon as page 1's size is known, re-align once all sizes are known.
    if (sizesDone && userMoved.current) {
      handledInitial.current = key
      return
    }
    handledInitial.current = key
    requestAnimationFrame(() => scrollToPage(startPage))
  }, [doc, sizes.length, sizesDone, startPage, scrollToPage])

  useEffect(() => {
    handledInitial.current = undefined
    userMoved.current = false
  }, [startPage])

  // ---- Remember page + zoom, report progress ----
  useEffect(() => {
    if (!doc) return
    const t = window.setTimeout(() => saveView(fileId, { page: currentPage, zoom }), 400)
    return () => window.clearTimeout(t)
  }, [doc, fileId, currentPage, zoom])

  useEffect(() => {
    if (!doc || !onPageChange) return
    const t = window.setTimeout(() => onPageChange(currentPage, doc.numPages), 300)
    return () => window.clearTimeout(t)
  }, [doc, currentPage, onPageChange])

  useEffect(() => {
    setChromeHidden(!!focusMode)
  }, [focusMode])
  useEffect(() => {
    keepChrome.current = searchOpen || pageDraft !== null
    if (keepChrome.current) setChromeHidden(false)
  }, [searchOpen, pageDraft])
  // Opening the note panel / toggling fill mode lands on the matching fit. The first run is the
  // initial mount, which must keep the zoom restored from the saved view.
  const prevFit = useRef({ fitKey: !!fitKey, fill: !!fillMode })
  useEffect(() => {
    const prev = prevFit.current
    prevFit.current = { fitKey: !!fitKey, fill: !!fillMode }
    if ((fitKey && !prev.fitKey) || !!fillMode !== prev.fill) setZoom('fit')
  }, [fitKey, fillMode])
  const jumpId = jumpRequest?.id
  const jumpPage = jumpRequest?.page
  useEffect(() => {
    if (jumpId !== undefined && jumpPage && doc) scrollToPage(jumpPage)
  }, [jumpId, jumpPage, doc, scrollToPage])

  // ---- Paged mode: page turns, mode switch ----
  const currentPageRef = useRef(currentPage)
  useEffect(() => {
    currentPageRef.current = currentPage
  }, [currentPage])

  // The saved/requested page may exceed the real page count.
  useEffect(() => {
    if (paged && numPages > 0 && currentPage > numPages) setCurrentPage(numPages)
  }, [paged, numPages, currentPage])

  // In a spread the left page is the current page (progress, saved view, sidebar all follow it).
  useEffect(() => {
    if (!spreadOn) return
    const start = spreadStart(currentPage, numPages)
    if (start !== currentPage) setCurrentPage(start)
  }, [spreadOn, currentPage, numPages])

  const goToPage = useCallback(
    (n: number, dir: -1 | 0 | 1) => {
      const target = clampPage(n, numPages)
      if (target === currentPageRef.current) return
      userMoved.current = true
      window.getSelection()?.removeAllRanges()
      setPending(null)
      setTurnDir(dir)
      setCurrentPage(target)
      stageRef.current?.scrollTo(0, 0)
    },
    [numPages],
  )
  const turnPage = useCallback(
    (delta: -1 | 1) => {
      const cur = currentPageRef.current
      goToPage(spreadOnRef.current ? turnSpread(cur, delta, numPages) : cur + delta, delta)
    },
    [goToPage, numPages],
  )

  const prevPaged = useRef(paged)
  useLayoutEffect(() => {
    if (prevPaged.current === paged) return
    prevPaged.current = paged
    if (!doc) return
    userMoved.current = true
    const page = currentPageRef.current
    if (paged) {
      setTurnDir(0)
    } else {
      lastAnchor.current = { page, frac: 0 }
      const raf = requestAnimationFrame(() => scrollToPage(page))
      return () => cancelAnimationFrame(raf)
    }
  }, [paged, doc, scrollToPage])

  const toggleSpread = () => {
    const next = !spreadPref
    setSpreadPref(next)
    try {
      localStorage.setItem(SPREAD_KEY, next ? '1' : '0')
    } catch {
      /* ignore */
    }
  }

  const togglePaged = () => {
    const next = !paged
    setPaged(next)
    writeFlag(PAGED_KEY, next)
    setChromeHidden(!!focusMode)
  }

  // Swipe (touch / pen) on the page stage; never while text is selected or a second finger is down.
  const swipe = useRef<{ id: number; x: number; y: number; t: number; bad: boolean } | null>(null)
  const hasSelection = () => window.getSelection()?.isCollapsed === false
  const onStageDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse') return
    if (swipe.current) {
      swipe.current.bad = true
      return
    }
    swipe.current = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), bad: hasSelection() }
  }
  const onStageUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const s = swipe.current
    if (!s || s.id !== e.pointerId) return
    swipe.current = null
    if (e.type !== 'pointerup') return
    const dir = classifySwipe({
      dx: e.clientX - s.x,
      dy: e.clientY - s.y,
      dt: performance.now() - s.t,
      hasSelection: s.bad || hasSelection(),
      zoomed: scale > fitScale * 1.02,
      multiTouch: false,
    })
    if (dir) turnPage(dir)
  }

  // ---- Zoom (buttons, pinch, double tap, ctrl+wheel) ----
  const setZoomMode = (next: ZoomMode) => {
    setZoom(typeof next === 'number' ? Math.min(MAX_SCALE, Math.max(MIN_SCALE, next)) : next)
  }
  const zoomBy = (dir: 1 | -1) => {
    const cur = scale
    const next =
      dir > 0
        ? (ZOOM_STEPS.find((s) => s > cur + 0.01) ?? MAX_SCALE)
        : ([...ZOOM_STEPS].reverse().find((s) => s < cur - 0.01) ?? MIN_SCALE)
    setZoomMode(next)
  }

  const gestureRef = useRef<{ startScale: number; raw: number; ratio: number; ox: number; oy: number; cx: number; cy: number } | null>(null)

  useEffect(() => {
    const pages = pagesRef.current
    if (!pages || !doc) return

    const begin = (clientX: number, clientY: number) => {
      const r = pages.getBoundingClientRect()
      gestureRef.current = { startScale: scaleRef.current, raw: 1, ratio: 1, ox: clientX - r.left, oy: clientY - r.top, cx: clientX, cy: clientY }
    }
    const update = (raw: number) => {
      const g = gestureRef.current
      if (!g) return
      g.raw = raw
      g.ratio = clampRatio(g.startScale, raw, MIN_SCALE, MAX_SCALE)
      pages.style.transformOrigin = `${g.ox}px ${g.oy}px`
      pages.style.transform = `scale(${g.ratio})`
      pages.style.willChange = 'transform'
    }
    const end = () => {
      const g = gestureRef.current
      gestureRef.current = null
      pages.style.transform = ''
      pages.style.transformOrigin = ''
      pages.style.willChange = ''
      if (!g || Math.abs(g.ratio - 1) < 0.01) return
      if (!paged) skipAnchorRestore.current = true
      flushSync(() => setZoom(g.startScale * g.ratio))
      // Keep the pinch point under the fingers: compare where it landed with where it was.
      const after = pages.getBoundingClientRect()
      const dx = after.left + g.ox * g.ratio - g.cx
      const dy = after.top + g.oy * g.ratio - g.cy
      const scroller = paged ? stageRef.current : scrollRoot
      if (scroller) {
        scroller.scrollLeft += dx
        scroller.scrollTop += dy
      } else {
        window.scrollBy(dx, dy)
      }
      userMoved.current = true
    }

    // Safari (iPad/iPhone/macOS trackpad): gesture events carry the pinch scale.
    const hasGestureEvents = 'ongesturestart' in window
    const onGestureStart = (e: Event) => {
      e.preventDefault()
      const g = e as unknown as { clientX?: number; clientY?: number }
      const r = pages.getBoundingClientRect()
      begin(g.clientX ?? r.left + r.width / 2, g.clientY ?? r.top + window.innerHeight / 2)
    }
    const onGestureChange = (e: Event) => {
      e.preventDefault()
      update((e as unknown as { scale: number }).scale)
    }
    const onGestureEnd = (e: Event) => {
      e.preventDefault()
      end()
    }

    // Everyone else: two touch pointers.
    const pointers = new Map<number, Point>()
    const downAt = new Map<number, Tap>()
    let startDist = 0
    let pinching = false
    let lastTap: Tap | null = null
    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType !== 'touch') return
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
      downAt.set(e.pointerId, { t: performance.now(), x: e.clientX, y: e.clientY })
      if (!hasGestureEvents && pointers.size === 2 && !pinching) {
        const [a, b] = Array.from(pointers.values())
        startDist = distance(a, b)
        const m = midpoint(a, b)
        begin(m.x, m.y)
        pinching = true
      }
    }
    const onPointerMove = (e: PointerEvent) => {
      if (!pointers.has(e.pointerId)) return
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (pinching && pointers.size >= 2) {
        const [a, b] = Array.from(pointers.values())
        update(pinchRatio(startDist, distance(a, b)))
      }
    }
    const onPointerUp = (e: PointerEvent) => {
      if (!pointers.has(e.pointerId)) return
      pointers.delete(e.pointerId)
      const down = downAt.get(e.pointerId)
      downAt.delete(e.pointerId)
      if (pinching) {
        if (pointers.size < 2) {
          pinching = false
          end()
        }
        lastTap = null
        return
      }
      // Double tap on blank page area toggles fit-width / 150%.
      if (e.type !== 'pointerup' || !down || pointers.size > 0) return
      const tap: Tap = { t: performance.now(), x: e.clientX, y: e.clientY }
      const moved = Math.hypot(tap.x - down.x, tap.y - down.y)
      if (moved > 10 || tap.t - down.t > 300) {
        lastTap = null
        return
      }
      if ((e.target as Element | null)?.closest('[data-text-layer] span')) {
        lastTap = null
        return
      }
      if (isDoubleTap(lastTap, tap)) {
        lastTap = null
        const target = doubleTapTarget(scaleRef.current, fitScaleRef.current)
        if (target === 'fit') {
          setZoom('fit')
        } else {
          begin(tap.x, tap.y)
          const g = gestureRef.current
          if (g) {
            g.ratio = clampRatio(g.startScale, target / g.startScale, MIN_SCALE, MAX_SCALE)
            end()
          }
        }
      } else {
        lastTap = tap
      }
    }

    // Trackpad pinch on desktop arrives as ctrl+wheel.
    let wheelTimer: number | undefined
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return
      e.preventDefault()
      if (!gestureRef.current) begin(e.clientX, e.clientY)
      update((gestureRef.current?.raw ?? 1) * wheelZoomRatio(e.deltaY, e.deltaMode))
      window.clearTimeout(wheelTimer)
      wheelTimer = window.setTimeout(end, 160)
    }

    pages.addEventListener('wheel', onWheel, { passive: false })
    pages.addEventListener('pointerdown', onPointerDown)
    pages.addEventListener('pointermove', onPointerMove)
    pages.addEventListener('pointerup', onPointerUp)
    pages.addEventListener('pointercancel', onPointerUp)
    if (hasGestureEvents) {
      pages.addEventListener('gesturestart', onGestureStart)
      pages.addEventListener('gesturechange', onGestureChange)
      pages.addEventListener('gestureend', onGestureEnd)
    }
    return () => {
      window.clearTimeout(wheelTimer)
      pages.removeEventListener('wheel', onWheel)
      pages.removeEventListener('pointerdown', onPointerDown)
      pages.removeEventListener('pointermove', onPointerMove)
      pages.removeEventListener('pointerup', onPointerUp)
      pages.removeEventListener('pointercancel', onPointerUp)
      if (hasGestureEvents) {
        pages.removeEventListener('gesturestart', onGestureStart)
        pages.removeEventListener('gesturechange', onGestureChange)
        pages.removeEventListener('gestureend', onGestureEnd)
      }
      gestureRef.current = null
    }
  }, [doc, scrollRoot, paged])

  // ---- Highlights ----
  const pickColor = (c: string) => {
    setColor(c)
    try {
      localStorage.setItem(COLOR_KEY, c)
    } catch {
      /* ignore */
    }
  }

  const createFrom = useCallback(
    (sel: PendingSelection, c: string, comment?: string) => {
      for (const part of sel.parts) {
        onCreateHighlight({ page: part.page, rects: part.rects, selectedText: part.text, color: c }, comment)
      }
      window.getSelection()?.removeAllRanges()
      setPending(null)
      if (sel.parts.length > 1) {
        toast.info(`Seçim ${sel.parts.length} sayfaya yayıldı; her sayfa için ayrı vurgu oluşturuldu.`)
      } else {
        toast.success('Vurgu eklendi')
      }
    },
    [onCreateHighlight, toast],
  )

  const createHighlight = (c: string) => {
    if (!pending) return
    pickColor(c)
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

  // "Vurgulama modu": a stable selection becomes a highlight right away (no bar to fight iOS callout).
  useEffect(() => {
    if (!highlightMode || !pending) return
    const t = window.setTimeout(() => {
      if (pointerDown.current) return
      createFrom(pending, color)
    }, 450)
    return () => window.clearTimeout(t)
  }, [highlightMode, pending, color, createFrom])

  const toggleHighlightMode = () => {
    const next = !highlightMode
    setHighlightMode(next)
    writeFlag(HLMODE_KEY, next)
    if (next) toast.info('Vurgulama modu açık: seçtiğiniz metin otomatik vurgulanır.')
  }

  const toggleNight = () => {
    const next = !night
    setNight(next)
    writeFlag(NIGHT_KEY, next)
  }

  // ---- Sidebar ----
  const updateSidebar = (patch: Partial<{ open: boolean; tab: SidebarTab }>) => {
    setSidebar((s) => {
      const next = { ...s, ...patch }
      try {
        localStorage.setItem(SIDEBAR_KEY, JSON.stringify(next))
      } catch {
        /* ignore */
      }
      return next
    })
  }

  const jumpTo = (page: number) => {
    scrollToPage(page)
    if (window.matchMedia('(max-width: 720px)').matches) updateSidebar({ open: false })
  }

  // ---- Search ----
  const openSearch = () => {
    setSearchOpen(true)
    window.setTimeout(() => {
      searchInputRef.current?.focus()
      searchInputRef.current?.select()
    }, 0)
  }
  const closeSearch = () => {
    setSearchOpen(false)
    rootRef.current?.focus()
  }

  const activePage = search.active?.page
  useEffect(() => {
    if (searchOpen && activePage) scrollToPage(activePage)
  }, [searchOpen, activePage, search.serial, scrollToPage])

  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
      e.preventDefault()
      openSearch()
      return
    }
    const t = e.target as HTMLElement
    if (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA') return
    if (paged && !e.ctrlKey && !e.metaKey && !e.altKey && (e.key === 'PageDown' || e.key === 'PageUp' || ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && scale <= fitScale * 1.02))) {
      e.preventDefault()
      turnPage(e.key === 'PageDown' || e.key === 'ArrowRight' ? 1 : -1)
    } else if (e.key === 'PageDown') {
      e.preventDefault()
      scrollToPage(currentPage + 1)
    } else if (e.key === 'PageUp') {
      e.preventDefault()
      scrollToPage(currentPage - 1)
    } else if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && !e.ctrlKey && !e.metaKey && !e.altKey && scale <= fitScale * 1.02) {
      e.preventDefault()
      scrollToPage(currentPage + (e.key === 'ArrowRight' ? 1 : -1))
    } else if ((e.ctrlKey || e.metaKey) && (e.key === '=' || e.key === '+')) {
      e.preventDefault()
      zoomBy(1)
    } else if ((e.ctrlKey || e.metaKey) && (e.key === '-' || e.key === '_')) {
      e.preventDefault()
      zoomBy(-1)
    } else if (e.key === 'Escape' && searchOpen) {
      closeSearch()
    }
  }

  const onTapDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    tapStart.current = { x: e.clientX, y: e.clientY, t: Date.now() }
  }
  // Touch/pen taps: top edge reveals the toolbar, left/right edges turn pages (continuous scroll: one viewport).
  const onTapUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const s = tapStart.current
    tapStart.current = null
    if (!s || e.pointerType === 'mouse') return
    if (Math.hypot(e.clientX - s.x, e.clientY - s.y) > 10 || Date.now() - s.t > 450) return
    if (window.getSelection()?.isCollapsed === false) return
    const t = e.target as HTMLElement
    if (t.closest('button, a, input, select, textarea, aside, [role="toolbar"], [role="search"]')) return
    // A short, still tap on text is not a selection gesture: in paged mode it may turn the page.
    if (!paged && t.closest('[data-text-layer] span')) return
    const r = (scrollRoot ?? document.documentElement).getBoundingClientRect()
    if (e.clientY - r.top < 64) {
      setChromeHidden(false)
      return
    }
    if (paged) {
      const sr = stageRef.current?.getBoundingClientRect() ?? r
      const z = edgeZone(e.clientX, sr.left, sr.width)
      if (z) turnPage(z)
      return
    }
    const edge = Math.max(44, r.width * 0.1)
    const dir = e.clientX - r.left < edge ? -1 : r.right - e.clientX < edge ? 1 : 0
    if (!dir || !scrollRoot) return
    programmaticUntil.current = Date.now() + 900
    scrollRoot.scrollBy({ top: dir * scrollRoot.clientHeight * 0.9, behavior: 'smooth' })
  }

  const selectionText = () => (pending ? pending.parts.map((p) => p.text.trim()).join(' ') : '')
  const quoteSelection = () => {
    if (!pending || !onQuote) return
    onQuote(pending.parts[0].page, selectionText())
    window.getSelection()?.removeAllRanges()
    setPending(null)
    toast.success('Nota eklendi')
  }
  const copySelection = () => {
    const text = selectionText()
    if (!text) return
    void navigator.clipboard?.writeText(text).then(
      () => toast.success('Kopyalandı'),
      () => toast.error('Kopyalanamadı'),
    )
    window.getSelection()?.removeAllRanges()
    setPending(null)
  }

  const commitPageDraft = () => {
    if (pageDraft !== null) {
      const n = parseInt(pageDraft, 10)
      if (Number.isFinite(n)) scrollToPage(n)
    }
    setPageDraft(null)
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

  const zoomValue = zoom === 'fit' ? 'fit' : ZOOM_STEPS.includes(zoom) ? String(zoom) : 'custom'
  const defaultSize = sizes[0] ?? { w: 595, h: 842 }
  const searchQuery = searchOpen ? search.query : ''
  const scanned = indexInfo.status?.scannedLikely === true

  return (
    <div
      ref={rootRef}
      className={styles.root}
      data-focus={focusMode ? '' : undefined}
      tabIndex={0}
      onKeyDown={onKeyDown}
      onPointerDown={(e) => {
        userMoved.current = true
        if (!interacted) setInteracted(true)
        onTapDown(e)
      }}
      onPointerUp={onTapUp}
      data-compact={compact ? '' : undefined}
      onWheel={() => {
        userMoved.current = true
      }}
      onTouchStart={() => {
        userMoved.current = true
      }}
    >
      <div
        ref={chromeRef}
        className={`${styles.chrome} ${chromeHidden ? styles.chromeHidden : ''}`}
        onPointerDown={() => paged && setChromeTick((n) => n + 1)}
      >
        <div className={styles.toolbar} role="toolbar" aria-label="PDF araç çubuğu">
          {leading}
          <IconButton
            label={sidebar.open ? 'Kenar çubuğunu gizle' : 'Sayfalar, içindekiler ve vurgular'}
            icon={<Icon icon={SidebarIcon} />}
            pressed={sidebar.open}
            disabled={!doc}
            onClick={() => updateSidebar({ open: !sidebar.open })}
          />
          <div className={styles.group}>
            <span className={styles.muted}>s.</span>
            <input
              className={styles.pageInput}
              type="text"
              inputMode="numeric"
              aria-label="Sayfa numarası"
              disabled={!doc}
              value={pageDraft ?? String(currentPage)}
              onChange={(e) => setPageDraft(e.target.value.replace(/\D/g, ''))}
              onFocus={(e) => e.target.select()}
              onBlur={commitPageDraft}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  commitPageDraft()
                  e.currentTarget.blur()
                } else if (e.key === 'Escape') {
                  setPageDraft(null)
                  e.currentTarget.blur()
                }
              }}
            />
            <span className={styles.muted}>/ {numPages || '–'}</span>
          </div>
          <div className={styles.spacer} />
          <IconButton
            label="PDF içinde ara (Ctrl F)"
            icon={<Icon icon={SearchIcon} />}
            pressed={searchOpen}
            disabled={!doc}
            onClick={() => (searchOpen ? closeSearch() : openSearch())}
          />
          <IconButton
            label={paged ? 'Kaydırarak oku' : 'Sayfa sayfa oku'}
            icon={<Icon icon={BookOpenIcon} />}
            pressed={paged}
            disabled={!doc}
            onClick={togglePaged}
          />
          {trailing}
          {onTogglePanel && (
            <button type="button" className={styles.barBtn} aria-pressed={!!panelOpen} onClick={onTogglePanel} aria-label="Not paneli" title="Not paneli (N)">
              <Icon icon={NotePanelIcon} size={17} />
              <span className={styles.barLabel}>Not paneli</span>
            </button>
          )}
          {onToggleFill && (
            <button type="button" className={styles.barIcon} aria-pressed={!!fillMode} onClick={onToggleFill} aria-label="Ekranı doldur" title={fillMode ? 'Eski haline döndür' : 'Ekranı doldur'}>
              <Icon icon={FillIcon} size={18} />
            </button>
          )}
          {onToggleFocus && (
            <button type="button" className={styles.barIcon} aria-pressed={!!focusMode} onClick={onToggleFocus} aria-label="Odak" title="Odak: yalnızca sayfa (Esc ile çık)">
              <Icon icon={FocusIcon} size={18} />
            </button>
          )}
          <div className={styles.menuWrap} data-pdf-menu>
            <IconButton
              label="Diğer seçenekler"
              icon={<Icon icon={MoreIcon} />}
              pressed={menuOpen}
              onClick={() => setMenuOpen((o) => !o)}
            />
            <div className={styles.menu} hidden={!menuOpen} role="group" aria-label="Diğer seçenekler">
              <div className={styles.menuRow}>
                <IconButton
                  label="Uzaklaştır (Ctrl −)"
                  icon={<Icon icon={MinusIcon} />}
                  disabled={!doc || scale <= MIN_SCALE + 0.01}
                  onClick={() => zoomBy(-1)}
                />
                <select
                  className={styles.zoomSelect}
                  aria-label="Yakınlaştırma"
                  disabled={!doc}
                  value={zoomValue}
                  onChange={(e) => setZoomMode(e.target.value === 'fit' ? 'fit' : Number(e.target.value))}
                >
                  <option value="fit">{fillMode ? 'Ekranı doldur' : 'Sayfaya sığdır'} ({Math.round(fitScale * 100)}%)</option>
                  {ZOOM_STEPS.map((z) => (
                    <option key={z} value={z}>
                      {Math.round(z * 100)}%
                    </option>
                  ))}
                  {zoomValue === 'custom' && <option value="custom">{Math.round(scale * 100)}%</option>}
                </select>
                <IconButton
                  label="Yakınlaştır (Ctrl +)"
                  icon={<Icon icon={PlusIcon} />}
                  disabled={!doc || scale >= MAX_SCALE - 0.01}
                  onClick={() => zoomBy(1)}
                />
              </div>
              <button type="button" className={styles.menuItem} aria-pressed={night} onClick={toggleNight}>
                <Icon icon={NightIcon} size={18} /> Gece okuma {night ? '(açık)' : ''}
              </button>
              <button type="button" className={styles.menuItem} aria-pressed={highlightMode} onClick={toggleHighlightMode}>
                <Icon icon={HighlightModeIcon} size={18} /> Vurgulama modu {highlightMode ? '(açık)' : ''}
              </button>
              {paged && spreadAvailable && (
                <button type="button" className={styles.menuItem} aria-pressed={spreadPref} onClick={toggleSpread}>
                  <Icon icon={BookOpenIcon} size={18} /> Çift sayfa {spreadPref ? '(açık)' : ''}
                </button>
              )}
              {menuExtra && <div className={styles.menuRow}>{menuExtra}</div>}
              <ul className={styles.legend} aria-label="Vurgu renkleri">
                {HIGHLIGHT_COLORS.map((c) => (
                  <li key={c.color}>
                    <span className={styles.legendDot} style={{ background: c.color }} />
                    {c.meaning}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
        {searchOpen && (
          <div className={styles.searchBar} role="search">
            <input
              ref={searchInputRef}
              className={styles.searchInput}
              type="search"
              aria-label="PDF içinde ara"
              placeholder="PDF içinde ara…"
              value={search.query}
              onChange={(e) => search.setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  if (e.shiftKey) search.prev()
                  else search.next()
                } else if (e.key === 'Escape') {
                  e.preventDefault()
                  closeSearch()
                }
              }}
            />
            <span className={styles.searchCount} aria-live="polite">
              {search.query.trim()
                ? search.searching && search.total === 0
                  ? 'Aranıyor…'
                  : search.total > 0
                    ? `${search.index + 1} / ${search.total}`
                    : 'Sonuç yok'
                : ''}
            </span>
            <IconButton
              label="Önceki sonuç (Shift Enter)"
              icon={<Icon icon={ChevronUpIcon} />}
              disabled={search.total === 0}
              onClick={search.prev}
            />
            <IconButton
              label="Sonraki sonuç (Enter)"
              icon={<Icon icon={ChevronDownIcon} />}
              disabled={search.total === 0}
              onClick={search.next}
            />
            <IconButton label="Aramayı kapat (Esc)" icon={<Icon icon={CloseIcon} />} onClick={closeSearch} />
            {(scanned || indexInfo.progress) && (
              <p className={styles.searchNote} role="status">
                {scanned
                  ? 'Bu PDF taranmış görünüyor; içinde arama yapılamaz.'
                  : `Metin dizinleniyor: ${indexInfo.progress?.[0]} / ${indexInfo.progress?.[1]}`}
              </p>
            )}
          </div>
        )}
      </div>

      <div className={styles.body}>
        {sidebar.open && doc && (
          <>
            <button
              type="button"
              className={styles.backdrop}
              aria-label="Kenar çubuğunu kapat"
              onClick={() => updateSidebar({ open: false })}
            />
            <aside className={styles.sidebarWrap} aria-label="PDF kenar çubuğu">
              <PdfSidebar
                doc={doc}
                numPages={numPages}
                sizes={sizes}
                currentPage={currentPage}
                highlights={highlights}
                tab={sidebar.tab}
                onTabChange={(tab) => updateSidebar({ tab })}
                onJump={jumpTo}
                onOpenNote={onHighlightClick}
              />
            </aside>
          </>
        )}
        <div ref={viewRef} className={styles.view}>
          {error ? (
            <div className={`${styles.status} ${styles.statusError}`} role="alert">
              {error}
            </div>
          ) : !doc ? (
            <div className={styles.status}>PDF yükleniyor…</div>
          ) : paged ? (
            <div
              ref={stageRef}
              className={styles.pagedStage}
              data-paged-stage=""
              data-spread={spreadOn ? '' : undefined}
              data-zoomed={scale > fitScale * 1.02 ? '' : undefined}
              onPointerDown={onStageDown}
              onPointerUp={onStageUp}
              onPointerCancel={onStageUp}
            >
              <div ref={pagesRef} className={`${styles.pagedPages} ${night ? styles.night : ''}`}>
                {(spreadOn ? spreadWindow(spreadStart(currentPage, numPages), numPages) : pagedWindow(currentPage, numPages)).map((p) => {
                  const size = sizes[p - 1] ?? defaultSize
                  const isCurrent = shownPages.includes(p)
                  return (
                    <div
                      key={p}
                      className={`${isCurrent ? styles.pagedSlot : styles.pagedSlotHidden} ${
                        isCurrent && turnDir !== 0 ? (turnDir > 0 ? styles.enterNext : styles.enterPrev) : ''
                      }`}
                      aria-hidden={isCurrent ? undefined : true}
                    >
                      <PdfPageView
                        doc={doc}
                        pageNumber={p}
                        baseWidth={size.w}
                        baseHeight={size.h}
                        scale={scale}
                        scrollRoot={scrollRoot}
                        eager
                        highlights={byPage.get(p) ?? EMPTY_NOTES}
                        onHighlightClick={onHighlightClick}
                        searchQuery={searchQuery}
                        activeMatch={search.active?.page === p ? search.active.index : -1}
                        activeSerial={search.serial}
                      />
                    </div>
                  )
                })}
              </div>
              <div className={styles.pageBadge} aria-hidden="true">
                {spreadOn ? spreadLabel(shownPages, numPages) : `${currentPage} / ${numPages}`}
              </div>
            </div>
          ) : (
            <div ref={pagesRef} className={`${styles.pages} ${night ? styles.night : ''}`}>
              {Array.from({ length: numPages }, (_, i) => {
                const size = sizes[i] ?? defaultSize
                return (
                  <PdfPageView
                    key={i}
                    doc={doc}
                    pageNumber={i + 1}
                    baseWidth={size.w}
                    baseHeight={size.h}
                    scale={scale}
                    scrollRoot={scrollRoot}
                    highlights={byPage.get(i + 1) ?? EMPTY_NOTES}
                    onHighlightClick={onHighlightClick}
                    searchQuery={searchQuery}
                    activeMatch={search.active?.page === i + 1 ? search.active.index : -1}
                    activeSerial={search.serial}
                  />
                )
              })}
            </div>
          )}
        </div>
      </div>

      {pending && !highlightMode && (
        <div
          className={styles.floating}
          style={{ left: pending.x, top: pending.y }}
          onMouseDown={(e) => e.preventDefault()}
          onPointerDown={(e) => e.preventDefault()}
        >
          {onQuote && (
            <button type="button" className={styles.floatBtn} onClick={quoteSelection}>
              Alıntı
            </button>
          )}
          <button type="button" className={onQuote ? styles.floatBtnAlt : styles.floatBtn} onClick={() => createHighlight(color)}>
            Vurgula
          </button>
          <button
            type="button"
            className={styles.floatChevron}
            aria-label="Vurgu rengini seç"
            aria-expanded={colorMenu}
            onClick={() => setColorMenu((o) => !o)}
          >
            <span className={styles.swatch} style={{ background: color, width: 14, height: 14 }} />
            <Icon icon={ChevronDownIcon} size={14} />
          </button>
          {colorMenu && (
            <div className={styles.colorMenu} role="menu">
              {HIGHLIGHT_COLORS.map((c) => (
                <button
                  key={c.color}
                  type="button"
                  role="menuitem"
                  className={styles.colorItem}
                  onClick={() => {
                    setColorMenu(false)
                    createHighlight(c.color)
                  }}
                >
                  <span className={styles.legendDot} style={{ background: c.color }} />
                  {c.meaning}
                </button>
              ))}
            </div>
          )}
          <button
            type="button"
            className={styles.floatIcon}
            aria-label="Yorumlu vurgu"
            title="Yorumlu vurgu"
            onClick={() => void createCommented()}
          >
            <Icon icon={CommentHighlightIcon} size={18} />
          </button>
          <button type="button" className={styles.floatBtnAlt} onClick={copySelection}>
            Kopyala
          </button>
        </div>
      )}
    </div>
  )
}
