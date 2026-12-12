/**
 * Pure math for pen ink on PDF pages. Strokes live in PAGE-NORMALISED coordinates (0..1 of the
 * unrotated page width / height), so they stay put at any zoom, spread or fit. No DOM, no React.
 *
 * Widths are fractions of the page WIDTH; hit tests run in "page width" units (y scaled by the
 * page aspect) so the eraser is a true circle on screen.
 */
import type { InkStroke, PdfInkTool } from '../../data'
import { INK_COLORS, INK_LABELS, type InkColor } from '../editor/drawing'

export { INK_COLORS, INK_LABELS }
export type { InkColor }
export type { InkStroke, PdfInkTool }

/** Pen / highlighter widths as a fraction of the page width (about 1.8 px / 17 px on a 800 px page). */
export const PEN_WIDTH = 0.0022
export const HIGHLIGHTER_WIDTH = 0.021
export const HIGHLIGHTER_ALPHA = 0.36
/** Eraser radius in page widths (about 12 px on a 800 px page). */
export const ERASER_RADIUS = 0.015
/** Points closer than this (in page widths) to the previous kept one are dropped. */
export const MIN_POINT_DISTANCE = 0.0005

/** CSS variable each ink color resolves to (works in every theme). */
export const INK_VARS: Record<InkColor, string> = {
  ink: '--color-text',
  red: '--color-danger',
  green: '--color-success',
  accent: '--color-accent',
}

export type InkMode = 'pen' | 'highlighter' | 'eraser'

const clamp01 = (n: number) => Math.min(1, Math.max(0, n))
const round4 = (n: number) => Math.round(n * 10000) / 10000

export interface BoxLike {
  left: number
  top: number
  width: number
  height: number
}

/** Client coordinates -> page-normalised (clamped to the page). */
export function normalisePoint(clientX: number, clientY: number, box: BoxLike): { x: number; y: number } {
  if (!(box.width > 0) || !(box.height > 0)) return { x: 0, y: 0 }
  return { x: clamp01((clientX - box.left) / box.width), y: clamp01((clientY - box.top) / box.height) }
}

/** Page-normalised -> pixels of a canvas / box of the given size. */
export function denormalisePoint(x: number, y: number, width: number, height: number): { x: number; y: number } {
  return { x: x * width, y: y * height }
}

export function isInkColor(c: unknown): c is InkColor {
  return typeof c === 'string' && (INK_COLORS as readonly string[]).includes(c)
}

export function strokeWidthFor(tool: PdfInkTool): number {
  return tool === 'highlighter' ? HIGHLIGHTER_WIDTH : PEN_WIDTH
}

/**
 * Append a point to a flat x,y list unless it is too close to the last one (`aspect` = page height /
 * width, so the distance is measured on screen). Returns true when the point was kept.
 */
export function appendPoint(points: number[], x: number, y: number, aspect: number, minDist = MIN_POINT_DISTANCE): boolean {
  const px = round4(clamp01(x))
  const py = round4(clamp01(y))
  const n = points.length
  if (n >= 2) {
    const dx = px - points[n - 2]
    const dy = (py - points[n - 1]) * aspect
    if (Math.hypot(dx, dy) < minDist) return false
  }
  points.push(px, py)
  return true
}

/** Keep the final point of a finished stroke even when it was thinned away (so the stroke ends where the pen did). */
export function finishPoints(points: number[], x: number, y: number): number[] {
  const px = round4(clamp01(x))
  const py = round4(clamp01(y))
  const n = points.length
  if (n >= 4 && (points[n - 2] !== px || points[n - 1] !== py)) return [...points, px, py]
  return points
}

function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax
  const dy = by - ay
  const len2 = dx * dx + dy * dy
  const t = len2 === 0 ? 0 : Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / len2))
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy))
}

/** True when the eraser circle (x, y in page coordinates, radius in page widths) touches the stroke. */
export function strokeHit(stroke: InkStroke, x: number, y: number, radius: number, aspect: number): boolean {
  const reach = radius + stroke.width / 2
  const p = stroke.points
  if (p.length < 2) return false
  const py = y * aspect
  if (p.length < 4) return Math.hypot(x - p[0], py - p[1] * aspect) <= reach
  for (let i = 0; i + 3 < p.length; i += 2) {
    if (distToSegment(x, py, p[i], p[i + 1] * aspect, p[i + 2], p[i + 3] * aspect) <= reach) return true
  }
  return false
}

/** Remove the strokes touched by the eraser circle; returns the same array when nothing was hit. */
export function eraseAt(strokes: InkStroke[], x: number, y: number, radius: number, aspect: number): InkStroke[] {
  const kept = strokes.filter((s) => !strokeHit(s, x, y, radius, aspect))
  return kept.length === strokes.length ? strokes : kept
}
