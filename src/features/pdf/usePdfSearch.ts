import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { db } from '../../data'
import { foldTurkish } from './fold'
import { findMatches, firstMatchFromPage, flattenMatches, foldQuery, stepIndex, type PageMatch } from './pdfSearch'
import { joinTextItems } from './text'

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

export interface PdfSearchState {
  query: string
  setQuery: (q: string) => void
  total: number
  /** 0-based index of the active match, -1 when none. */
  index: number
  active: PageMatch | null
  searching: boolean
  /** Bumped on every next/prev/jump so the viewer can re-center the active match. */
  serial: number
  next: () => void
  prev: () => void
}

/**
 * In-document search over the page texts (stored `pdfPageTexts` when present, otherwise extracted
 * from the document and cached). Turkish/diacritic-insensitive; scans pages sequentially.
 * `textRev` changes when stored texts changed (a page was just recognised): caches are dropped and the search reruns.
 */
export function usePdfSearch(doc: PDFDocumentProxy | null, fileId: string, currentPage: number, textRev = 0): PdfSearchState {
  const [query, setQuery] = useState('')
  const [counts, setCounts] = useState<Map<number, number>>(new Map())
  const [searching, setSearching] = useState(false)
  const [index, setIndex] = useState(-1)
  const [serial, setSerial] = useState(0)
  const foldedCache = useRef(new Map<number, string>())
  const stored = useRef<Map<number, string> | null>(null)
  const currentPageRef = useRef(currentPage)
  const doneQuery = useRef('')
  const activeRef = useRef<PageMatch | null>(null)
  const hasQuery = foldQuery(query) !== ''

  useEffect(() => {
    currentPageRef.current = currentPage
  }, [currentPage])

  useEffect(() => {
    doneQuery.current = ''
  }, [doc, fileId])

  useEffect(() => {
    foldedCache.current = new Map()
    stored.current = null
  }, [doc, fileId, textRev])

  const matches = useMemo(() => (hasQuery ? flattenMatches(counts) : []), [counts, hasQuery])

  useEffect(() => {
    const q = foldQuery(query)
    if (!doc || !q) {
      doneQuery.current = ''
      return
    }
    let cancelled = false
    const timer = window.setTimeout(() => {
      void (async () => {
        // Re-running the same query (e.g. after OCR finishes a page) updates counts without jumping or resetting.
        const refresh = doneQuery.current === q
        setSearching(true)
        if (!refresh) {
          setCounts(new Map())
          setIndex(-1)
        }
        if (!stored.current) {
          const rows = await db.pdfPageTexts.where('fileId').equals(fileId).toArray()
          stored.current = new Map(rows.map((r) => [r.page, r.text]))
        }
        const acc = new Map<number, number>()
        let first = true
        for (let p = 1; p <= doc.numPages; p++) {
          if (cancelled) return
          let folded = foldedCache.current.get(p)
          if (folded === undefined) {
            let raw = stored.current.get(p)
            if (raw === undefined) {
              try {
                const page = await doc.getPage(p)
                const content = await page.getTextContent()
                raw = joinTextItems(content.items as { str?: string; hasEOL?: boolean }[])
                page.cleanup()
              } catch {
                raw = ''
              }
            }
            folded = foldTurkish(raw)
            foldedCache.current.set(p, folded)
          }
          const n = findMatches('', q, folded).length
          if (n > 0) acc.set(p, n)
          if (p % 20 === 0) {
            if (!refresh) {
              setCounts(new Map(acc))
              if (first && acc.size > 0) {
                first = false
                setIndex(firstMatchFromPage(flattenMatches(acc), currentPageRef.current))
                setSerial((s) => s + 1)
              }
            }
            await tick()
          }
        }
        if (cancelled) return
        setCounts(new Map(acc))
        const flat = flattenMatches(acc)
        if (refresh) {
          const a = activeRef.current
          setIndex(a ? flat.findIndex((m) => m.page === a.page && m.index === a.index) : -1)
        } else if (first) {
          setIndex(flat.length ? firstMatchFromPage(flat, currentPageRef.current) : -1)
          setSerial((s) => s + 1)
        }
        doneQuery.current = q
        setSearching(false)
      })()
    }, 220)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [query, doc, fileId, textRev])

  const total = matches.length
  const next = useCallback(() => {
    setIndex((i) => stepIndex(i, total, 1))
    setSerial((s) => s + 1)
  }, [total])
  const prev = useCallback(() => {
    setIndex((i) => stepIndex(i, total, -1))
    setSerial((s) => s + 1)
  }, [total])

  const active = index >= 0 && index < total ? matches[index] : null
  useEffect(() => {
    activeRef.current = active
  }, [active])
  return {
    query,
    setQuery,
    total,
    index: active ? index : -1,
    active,
    searching: hasQuery && searching,
    serial,
    next,
    prev,
  }
}
