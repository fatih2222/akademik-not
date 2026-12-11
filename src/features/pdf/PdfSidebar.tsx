import { memo, useEffect, useMemo, useRef, useState } from 'react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import type { Note } from '../../data'
import { Icon, IconButton, SegmentedControl, NotesIcon } from '../../components/ui'
import { flattenOutline, resolveDestPage, type OutlineNode } from './outline'
import { renderLimiter } from './renderLimiter'
import { observeVisibility } from './visibility'
import { colorMeaning } from './colors'
import styles from './PdfSidebar.module.css'

export type SidebarTab = 'thumbs' | 'outline' | 'highlights'

const THUMB_WIDTH = 112

interface ThumbProps {
  doc: PDFDocumentProxy
  pageNumber: number
  width: number
  height: number
  current: boolean
  scrollRoot: HTMLElement | null
  onSelect: (page: number) => void
}

const Thumb = memo(function Thumb({ doc, pageNumber, width, height, current, scrollRoot, onSelect }: ThumbProps) {
  const ref = useRef<HTMLButtonElement>(null)
  const hostRef = useRef<HTMLSpanElement>(null)
  const [visible, setVisible] = useState(false)
  const scale = THUMB_WIDTH / width
  const boxH = Math.round(height * scale)

  useEffect(() => {
    const el = ref.current
    if (!el || !scrollRoot) return
    return observeVisibility(el, scrollRoot, '300px 0px', setVisible)
  }, [scrollRoot])

  useEffect(() => {
    const host = hostRef.current
    if (!visible || !host) return
    let cancelled = false
    let canvas: HTMLCanvasElement | null = null
    let release: (() => void) | null = null
    void (async () => {
      try {
        // Thumbnails queue behind page renders.
        release = await renderLimiter.acquire({ priority: () => 1_000_000 + pageNumber, isCancelled: () => cancelled })
        if (!release || cancelled) return
        const page = await doc.getPage(pageNumber)
        if (cancelled) return
        const dpr = Math.min(2, window.devicePixelRatio || 1)
        const viewport = page.getViewport({ scale })
        const c = document.createElement('canvas')
        canvas = c
        c.width = Math.max(1, Math.floor(viewport.width * dpr))
        c.height = Math.max(1, Math.floor(viewport.height * dpr))
        c.style.width = '100%'
        c.style.height = '100%'
        const ctx = c.getContext('2d')
        if (!ctx) return
        const task = page.render({
          canvas: c,
          canvasContext: ctx,
          viewport,
          transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
        })
        await task.promise
        page.cleanup()
        if (cancelled) return
        host.replaceChildren(c)
        canvas = null
      } catch {
        /* cancelled or failed: leave the placeholder */
      } finally {
        release?.()
        if (canvas) {
          canvas.width = 0
          canvas.height = 0
        }
      }
    })()
    return () => {
      cancelled = true
      host.querySelectorAll('canvas').forEach((c) => {
        c.width = 0
        c.height = 0
      })
      host.replaceChildren()
    }
  }, [visible, doc, pageNumber, scale])

  useEffect(() => {
    if (current) ref.current?.scrollIntoView({ block: 'nearest' })
  }, [current])

  return (
    <button
      ref={ref}
      type="button"
      className={`${styles.thumb} ${current ? styles.thumbCurrent : ''}`}
      aria-label={`Sayfa ${pageNumber}`}
      aria-current={current ? 'page' : undefined}
      onClick={() => onSelect(pageNumber)}
    >
      <span ref={hostRef} className={styles.thumbCanvas} style={{ width: THUMB_WIDTH, height: boxH }} />
      <span className={styles.thumbLabel}>{pageNumber}</span>
    </button>
  )
})

function OutlinePanel({ doc, onJump }: { doc: PDFDocumentProxy; onJump: (page: number) => void }) {
  const [nodes, setNodes] = useState<OutlineNode[] | null | undefined>(undefined)
  useEffect(() => {
    let cancelled = false
    void doc
      .getOutline()
      .then((o) => {
        if (!cancelled) setNodes(o as OutlineNode[] | null)
      })
      .catch(() => {
        if (!cancelled) setNodes(null)
      })
    return () => {
      cancelled = true
    }
  }, [doc])
  const flat = useMemo(() => flattenOutline(nodes), [nodes])
  if (nodes === undefined) return <p className={styles.empty}>Yükleniyor…</p>
  if (flat.length === 0) return <p className={styles.empty}>Bu PDF’te içindekiler (yer imi) yok.</p>
  return (
    <ul className={styles.outline}>
      {flat.map((item, i) => (
        <li key={i} style={{ paddingLeft: `calc(${item.depth} * var(--space-4))` }}>
          <button
            type="button"
            className={styles.outlineItem}
            onClick={() => {
              void resolveDestPage(doc as never, item.dest).then((p) => {
                if (p) onJump(p)
              })
            }}
          >
            {item.title}
          </button>
        </li>
      ))}
    </ul>
  )
}

function HighlightsPanel({
  highlights,
  onJump,
  onOpenNote,
}: {
  highlights: Note[]
  onJump: (page: number) => void
  onOpenNote?: (noteId: string) => void
}) {
  const groups = useMemo(() => {
    const map = new Map<number, Note[]>()
    for (const n of highlights) {
      const p = n.pdfAnchor?.page
      if (!p) continue
      const list = map.get(p)
      if (list) list.push(n)
      else map.set(p, [n])
    }
    return Array.from(map.entries()).sort((a, b) => a[0] - b[0])
  }, [highlights])

  if (groups.length === 0) {
    return <p className={styles.empty}>Bu PDF’te henüz vurgu yok. Metni seçip vurgulayın.</p>
  }
  return (
    <div className={styles.hlList}>
      {groups.map(([page, notes]) => (
        <section key={page} className={styles.hlGroup} aria-label={`Sayfa ${page}`}>
          <h3 className={styles.hlHeading}>Sayfa {page}</h3>
          <ul>
            {notes.map((n) => {
              const meaning = colorMeaning(n.pdfAnchor?.color ?? '')
              const text = n.pdfAnchor?.selectedText || n.title || 'Vurgu'
              return (
                <li key={n.id} className={styles.hlRow}>
                  <button type="button" className={styles.hlItem} onClick={() => onJump(page)} title={meaning?.label}>
                    <span className={styles.hlDot} style={{ background: n.pdfAnchor?.color }} aria-hidden="true" />
                    <span className={styles.hlText}>{text}</span>
                  </button>
                  {onOpenNote && (
                    <IconButton
                      label="Notu aç"
                      size="sm"
                      icon={<Icon icon={NotesIcon} size={16} />}
                      onClick={() => onOpenNote(n.id)}
                    />
                  )}
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </div>
  )
}

export interface PdfSidebarProps {
  doc: PDFDocumentProxy
  numPages: number
  sizes: { w: number; h: number }[]
  currentPage: number
  highlights: Note[]
  tab: SidebarTab
  onTabChange: (tab: SidebarTab) => void
  onJump: (page: number) => void
  onOpenNote?: (noteId: string) => void
}

export function PdfSidebar({
  doc,
  numPages,
  sizes,
  currentPage,
  highlights,
  tab,
  onTabChange,
  onJump,
  onOpenNote,
}: PdfSidebarProps) {
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null)
  const fallback = sizes[0] ?? { w: 595, h: 842 }
  return (
    <div className={styles.sidebar}>
      <div className={styles.tabs}>
        <SegmentedControl<SidebarTab>
          aria-label="Kenar çubuğu görünümü"
          size="sm"
          block
          value={tab}
          onChange={onTabChange}
          options={[
            { value: 'thumbs', label: 'Sayfalar' },
            { value: 'outline', label: 'İçindekiler' },
            { value: 'highlights', label: `Vurgular${highlights.length ? ` (${highlights.length})` : ''}` },
          ]}
        />
      </div>
      <div ref={setScroller} className={styles.scroller}>
        {tab === 'thumbs' && (
          <div className={styles.thumbs}>
            {Array.from({ length: numPages }, (_, i) => {
              const s = sizes[i] ?? fallback
              return (
                <Thumb
                  key={i}
                  doc={doc}
                  pageNumber={i + 1}
                  width={s.w}
                  height={s.h}
                  current={currentPage === i + 1}
                  scrollRoot={scroller}
                  onSelect={onJump}
                />
              )
            })}
          </div>
        )}
        {tab === 'outline' && <OutlinePanel doc={doc} onJump={onJump} />}
        {tab === 'highlights' && <HighlightsPanel highlights={highlights} onJump={onJump} onOpenNote={onOpenNote} />}
      </div>
    </div>
  )
}
