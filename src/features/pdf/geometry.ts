import type { PdfRect } from '../../data'

/** Minimal rect shape shared by DOMRect and plain objects (testable in node). */
export interface BoxLike {
  left: number
  top: number
  width: number
  height: number
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))

/** Convert a client rect into 0..1 coordinates relative to the page box. */
export function normalizeRect(rect: BoxLike, page: BoxLike): PdfRect | null {
  if (page.width <= 0 || page.height <= 0) return null
  const x0 = clamp01((rect.left - page.left) / page.width)
  const y0 = clamp01((rect.top - page.top) / page.height)
  const x1 = clamp01((rect.left + rect.width - page.left) / page.width)
  const y1 = clamp01((rect.top + rect.height - page.top) / page.height)
  const w = x1 - x0
  const h = y1 - y0
  if (w <= 0 || h <= 0) return null
  return { x: x0, y: y0, w, h }
}

function verticalOverlap(a: PdfRect, b: PdfRect): number {
  const top = Math.max(a.y, b.y)
  const bottom = Math.min(a.y + a.h, b.y + b.h)
  return Math.max(0, bottom - top)
}

/**
 * Merge selection rects into one rect per text line. Rects whose vertical
 * overlap is > 50% of the smaller height are on the same line; those are joined
 * when horizontally overlapping or separated by a gap smaller than the line
 * height (so separate columns stay separate). Tiny slivers are dropped.
 */
export function mergeLineRects(rects: PdfRect[], minSize = 0.0005): PdfRect[] {
  const valid = rects.filter((r) => r.w > minSize && r.h > minSize)
  const lines: PdfRect[][] = []
  for (const r of valid) {
    const line = lines.find((l) => {
      const ref = l[0]
      return verticalOverlap(ref, r) > 0.5 * Math.min(ref.h, r.h)
    })
    if (line) line.push(r)
    else lines.push([r])
  }
  const out: PdfRect[] = []
  for (const line of lines) {
    line.sort((a, b) => a.x - b.x)
    let cur = { ...line[0] }
    for (let i = 1; i < line.length; i++) {
      const r = line[i]
      const gap = r.x - (cur.x + cur.w)
      if (gap <= Math.max(cur.h, r.h)) {
        const top = Math.min(cur.y, r.y)
        const bottom = Math.max(cur.y + cur.h, r.y + r.h)
        const right = Math.max(cur.x + cur.w, r.x + r.w)
        cur = { x: cur.x, y: top, w: right - cur.x, h: bottom - top }
      } else {
        out.push(cur)
        cur = { ...r }
      }
    }
    out.push(cur)
  }
  return out.sort((a, b) => a.y - b.y || a.x - b.x)
}

/** Client point -> 0..1 coordinates relative to the page box (null for a degenerate page). */
export function clientPointToPage(
  clientX: number,
  clientY: number,
  page: BoxLike,
): { x: number; y: number } | null {
  if (page.width <= 0 || page.height <= 0) return null
  return {
    x: (clientX - page.left) / page.width,
    y: (clientY - page.top) / page.height,
  }
}

/** A clickable region on a page, identified by the note it belongs to. */
export interface HitTarget {
  id: string
  rects: PdfRect[]
}

/**
 * Returns the id of the topmost target whose rect contains the normalized point,
 * or null. Later targets are drawn on top, so they win.
 */
export function hitTestRects(point: { x: number; y: number }, targets: HitTarget[]): string | null {
  for (let t = targets.length - 1; t >= 0; t--) {
    for (const r of targets[t].rects) {
      if (point.x >= r.x && point.x <= r.x + r.w && point.y >= r.y && point.y <= r.y + r.h) {
        return targets[t].id
      }
    }
  }
  return null
}

/** Client rects (e.g. from Range.getClientRects) -> merged, normalized page rects. */
export function clientRectsToPageRects(clientRects: BoxLike[], page: BoxLike): PdfRect[] {
  const normalized: PdfRect[] = []
  for (const r of clientRects) {
    const n = normalizeRect(r, page)
    if (n) normalized.push(n)
  }
  return mergeLineRects(normalized)
}
