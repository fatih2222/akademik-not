import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent } from 'react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { getPdfFile } from '../../data'
import type { Note, PdfAnchor, PdfRect } from '../../data'
import { clientRectsToPageRects } from './geometry'
import { PdfPageView } from './PdfPageView'
import styles from './PdfViewer.module.css'

export interface PdfViewerProps {
  fileId: string
  initialPage?: number
  highlights: Note[]
  onCreateHighlight: (anchor: PdfAnchor) => void
  onHighlightClick?: (noteId: string) => void
}

const COLORS = ['#ffe066', '#8ce99a', '#74c0fc', '#faa2c1', '#ffa94d']
const COLOR_NAMES = ['Sarı', 'Yeşil', 'Mavi', 'Pembe', 'Turuncu']
const ZOOM_STEPS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4]
const MIN_SCALE = 0.25
const MAX_SCALE = 4
const PAGE_PADDING = 24
const COLOR_KEY = 'pdf-highlight-color'
const EMPTY_NOTES: Note[] = []

type ZoomMode = 'fit' | number

interface PageSize {
  w: number
  h: number
}

interface PendingSelection {
  page: number
  rects: PdfRect[]
  text: string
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

function loadColor(): string {
  try {
    const c = localStorage.getItem(COLOR_KEY)
    if (c && COLORS.includes(c)) return c
  } catch {
    /* ignore */
  }
  return COLORS[0]
}

/** Remounts the inner viewer per file so all state resets cleanly. */
export function PdfViewer(props: PdfViewerProps) {
  return <PdfViewerInner key={props.fileId} {...props} />
}

function PdfViewerInner({ fileId, initialPage, highlights, onCreateHighlight, onHighlightClick }: PdfViewerProps) {
  const rootRef = useRef<HTMLDivElement>(null)
  const [scrollRoot, setScrollRoot] = useState<HTMLElement | null>(null)
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [sizes, setSizes] = useState<PageSize[]>([])
  const [sizesDone, setSizesDone] = useState(false)
  const [containerWidth, setContainerWidth] = useState(0)
  const [zoom, setZoom] = useState<ZoomMode>('fit')
  const [currentPage, setCurrentPage] = useState(1)
  const [pageDraft, setPageDraft] = useState<string | null>(null)
  const [color, setColor] = useState(loadColor)
  const [pending, setPending] = useState<PendingSelection | null>(null)

  const lastAnchor = useRef({ page: 1, frac: 0 })
  const prevScale = useRef<number | null>(null)
  const userMoved = useRef(false)
  const numPages = doc?.numPages ?? 0

  // ---- Load the document ----
  useEffect(() => {
    let cancelled = false
    let task: { destroy: () => Promise<void> } | null = null
    void (async () => {
      try {
        const file = await getPdfFile(fileId)
        if (!file) throw Object.assign(new Error('missing'), { code: 'missing' })
        const { pdfjs } = await import('./pdfjs')
        const data = new Uint8Array(await file.blob.arrayBuffer())
        const t = pdfjs.getDocument({ data })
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

  // ---- Scroll parent + container width ----
  useLayoutEffect(() => {
    const el = rootRef.current
    if (!el) return
    setScrollRoot(getScrollParent(el))
    let timer: number | undefined
    const ro = new ResizeObserver(() => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => setContainerWidth(el.clientWidth), 120)
    })
    setContainerWidth(el.clientWidth)
    ro.observe(el)
    return () => {
      window.clearTimeout(timer)
      ro.disconnect()
    }
  }, [])

  const firstWidth = sizes[0]?.w ?? 595
  const fitScale = containerWidth > 0 ? Math.max(MIN_SCALE, (containerWidth - PAGE_PADDING * 2) / firstWidth) : 1
  const scale = Math.min(MAX_SCALE, zoom === 'fit' ? Math.min(fitScale, MAX_SCALE) : zoom)

  const pageEl = useCallback(
    (n: number) => rootRef.current?.querySelector<HTMLElement>(`[data-page-number="${n}"]`) ?? null,
    [],
  )

  const scrollToPage = useCallback(
    (n: number, behavior: ScrollBehavior = 'auto') => {
      const target = Math.min(Math.max(1, n), Math.max(1, numPages))
      pageEl(target)?.scrollIntoView({ block: 'start', behavior })
    },
    [numPages, pageEl],
  )

  // Current page + anchor (page and fraction) from the scroll position.
  const updateCurrent = useCallback(() => {
    const root = rootRef.current
    if (!root) return
    const top = scrollRoot ? scrollRoot.getBoundingClientRect().top : 0
    const line = top + 48 + 40 // below the sticky toolbar
    const els = root.querySelectorAll<HTMLElement>('[data-page-number]')
    let found = 1
    let frac = 0
    for (const el of els) {
      const r = el.getBoundingClientRect()
      if (r.top <= line) {
        found = Number(el.dataset.pageNumber)
        frac = r.height > 0 ? (line - r.top) / r.height : 0
      } else break
    }
    lastAnchor.current = { page: found, frac: Math.min(1, Math.max(0, frac)) }
    setCurrentPage(found)
  }, [scrollRoot])

  // ---- Selection -> floating highlight button ----
  const updateSelection = useCallback(() => {
    const root = rootRef.current
    const sel = window.getSelection()
    if (!root || !sel || sel.rangeCount === 0 || sel.isCollapsed) {
      setPending(null)
      return
    }
    const range = sel.getRangeAt(0)
    const startEl = range.startContainer instanceof Element ? range.startContainer : range.startContainer.parentElement
    const textHost = startEl?.closest<HTMLElement>('[data-text-layer]')
    const pageDiv = textHost?.closest<HTMLElement>('[data-page-number]')
    if (!textHost || !pageDiv || !root.contains(pageDiv)) {
      setPending(null)
      return
    }
    // Multi-page selections: only the page where the selection starts is used.
    let r = range
    if (!textHost.contains(range.endContainer) && textHost.lastChild) {
      r = range.cloneRange()
      r.setEndAfter(textHost.lastChild)
    }
    const text = r.toString().replace(/\s+/g, ' ').trim()
    if (!text) {
      setPending(null)
      return
    }
    const pageBox = pageDiv.getBoundingClientRect()
    const clientRects = Array.from(r.getClientRects()).map((c) => ({
      left: c.left,
      top: c.top,
      width: c.width,
      height: c.height,
    }))
    const rects = clientRectsToPageRects(clientRects, pageBox)
    if (rects.length === 0) {
      setPending(null)
      return
    }
    const last = clientRects[clientRects.length - 1]
    const bar = 52
    const below = last.top + last.height + 10
    const y = below + bar > window.innerHeight ? Math.max(8, Math.min(...clientRects.map((c) => c.top)) - bar - 4) : below
    const x = Math.min(window.innerWidth - 120, Math.max(120, last.left + last.width / 2))
    setPending({ page: Number(pageDiv.dataset.pageNumber), rects, text, x, y })
  }, [])

  useEffect(() => {
    let timer: number | undefined
    const onChange = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(updateSelection, 250)
    }
    document.addEventListener('selectionchange', onChange)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('selectionchange', onChange)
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
      const { page, frac } = lastAnchor.current
      const el = pageEl(page)
      if (el && scrollRoot) {
        const line = scrollRoot.getBoundingClientRect().top + 48 + 40
        scrollRoot.scrollBy(0, el.getBoundingClientRect().top + frac * el.getBoundingClientRect().height - line)
      }
    }
    prevScale.current = scale
  }, [scale, doc, pageEl, scrollRoot])

  // ---- initialPage ----
  const handledInitial = useRef<number | undefined>(undefined)
  useEffect(() => {
    if (!doc || sizes.length === 0 || !initialPage) return
    const key = initialPage + (sizesDone ? 0.5 : 0)
    if (handledInitial.current === key) return
    // First jump as soon as page 1's size is known, re-align once all sizes are known.
    if (sizesDone && userMoved.current) {
      handledInitial.current = key
      return
    }
    handledInitial.current = key
    requestAnimationFrame(() => scrollToPage(initialPage))
  }, [doc, sizes.length, sizesDone, initialPage, scrollToPage])

  useEffect(() => {
    handledInitial.current = undefined
    userMoved.current = false
  }, [initialPage])

  // ---- Zoom ----
  const setZoomMode = (next: ZoomMode) => {
    setZoom(typeof next === 'number' ? Math.min(MAX_SCALE, Math.max(MIN_SCALE, next)) : next)
  }
  const zoomBy = (dir: 1 | -1) => {
    const cur = scale
    const next =
      dir > 0
        ? ZOOM_STEPS.find((s) => s > cur + 0.01) ?? MAX_SCALE
        : [...ZOOM_STEPS].reverse().find((s) => s < cur - 0.01) ?? MIN_SCALE
    setZoomMode(next)
  }

  const pickColor = (c: string) => {
    setColor(c)
    try {
      localStorage.setItem(COLOR_KEY, c)
    } catch {
      /* ignore */
    }
  }

  const createHighlight = (c: string) => {
    if (!pending) return
    pickColor(c)
    onCreateHighlight({ page: pending.page, rects: pending.rects, selectedText: pending.text, color: c })
    window.getSelection()?.removeAllRanges()
    setPending(null)
  }

  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const t = e.target as HTMLElement
    if (t.tagName === 'INPUT' || t.tagName === 'SELECT') return
    if (e.key === 'PageDown') {
      e.preventDefault()
      scrollToPage(currentPage + 1)
    } else if (e.key === 'PageUp') {
      e.preventDefault()
      scrollToPage(currentPage - 1)
    } else if ((e.ctrlKey || e.metaKey) && (e.key === '=' || e.key === '+')) {
      e.preventDefault()
      zoomBy(1)
    } else if ((e.ctrlKey || e.metaKey) && (e.key === '-' || e.key === '_')) {
      e.preventDefault()
      zoomBy(-1)
    }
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

  return (
    <div
      ref={rootRef}
      className={styles.root}
      tabIndex={0}
      onKeyDown={onKeyDown}
      onPointerDown={() => {
        userMoved.current = true
      }}
      onWheel={() => {
        userMoved.current = true
      }}
      onTouchStart={() => {
        userMoved.current = true
      }}
    >
      <div className={styles.toolbar} role="toolbar" aria-label="PDF araç çubuğu">
        <div className={styles.group}>
          <button type="button" className={styles.tbtn} aria-label="Önceki sayfa" disabled={!doc || currentPage <= 1} onClick={() => scrollToPage(currentPage - 1)}>
            ‹
          </button>
          <span className={styles.muted}>Sayfa</span>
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
          <button type="button" className={styles.tbtn} aria-label="Sonraki sayfa" disabled={!doc || currentPage >= numPages} onClick={() => scrollToPage(currentPage + 1)}>
            ›
          </button>
        </div>
        <div className={styles.group}>
          <button type="button" className={styles.tbtn} aria-label="Uzaklaştır" disabled={!doc || scale <= MIN_SCALE + 0.01} onClick={() => zoomBy(-1)}>
            −
          </button>
          <select
            className={styles.zoomSelect}
            aria-label="Yakınlaştırma"
            disabled={!doc}
            value={zoomValue}
            onChange={(e) => setZoomMode(e.target.value === 'fit' ? 'fit' : Number(e.target.value))}
          >
            <option value="fit">Sayfaya sığdır ({Math.round(fitScale * 100)}%)</option>
            {ZOOM_STEPS.map((s) => (
              <option key={s} value={s}>
                {Math.round(s * 100)}%
              </option>
            ))}
            {zoomValue === 'custom' && <option value="custom">{Math.round(scale * 100)}%</option>}
          </select>
          <button type="button" className={styles.tbtn} aria-label="Yakınlaştır" disabled={!doc || scale >= MAX_SCALE - 0.01} onClick={() => zoomBy(1)}>
            +
          </button>
        </div>
        <div className={styles.spacer} />
        <div className={styles.group} role="radiogroup" aria-label="Vurgu rengi">
          {COLORS.map((c, i) => (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={c === color}
              aria-label={COLOR_NAMES[i]}
              title={COLOR_NAMES[i]}
              className={styles.swatchWrap}
              onClick={() => pickColor(c)}
            >
              <span className={`${styles.swatch} ${c === color ? styles.swatchActive : ''}`} style={{ background: c, display: 'block' }} />
            </button>
          ))}
        </div>
      </div>

      {error ? (
        <div className={`${styles.status} ${styles.statusError}`} role="alert">
          {error}
        </div>
      ) : !doc ? (
        <div className={styles.status}>PDF yükleniyor…</div>
      ) : (
        <div className={styles.pages}>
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
              />
            )
          })}
        </div>
      )}

      {pending && (
        <div
          className={styles.floating}
          style={{ left: pending.x, top: pending.y }}
          onMouseDown={(e) => e.preventDefault()}
          onPointerDown={(e) => e.preventDefault()}
        >
          <button type="button" className={styles.floatBtn} onClick={() => createHighlight(color)}>
            Vurgula
          </button>
          {COLORS.map((c, i) => (
            <button
              key={c}
              type="button"
              className={styles.swatchWrap}
              aria-label={`${COLOR_NAMES[i]} ile vurgula`}
              title={COLOR_NAMES[i]}
              onClick={() => createHighlight(c)}
            >
              <span className={`${styles.swatch} ${c === color ? styles.swatchActive : ''}`} style={{ background: c, display: 'block' }} />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
