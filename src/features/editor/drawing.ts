/**
 * Pure stroke math for the "Çizim" (handwriting) block: stored format, sanitizing, simplification,
 * a small perfect-freehand-like outline and eraser hit testing. No DOM, no React.
 *
 * Coordinates live in a fixed logical space: x in 0..DRAWING_WIDTH (the text column), y in 0..height.
 */

export const DRAWING_WIDTH = 1000
export const DEFAULT_HEIGHT = 480
export const MIN_HEIGHT = 160
export const MAX_HEIGHT = 4000

export const INK_COLORS = ['ink', 'red', 'green', 'accent'] as const
export type InkColor = (typeof INK_COLORS)[number]
export type InkTool = 'pen' | 'highlighter'

export const INK_LABELS: Record<InkColor, string> = {
  ink: 'Siyah',
  red: 'Kırmızı',
  green: 'Yeşil',
  accent: 'Kahve',
}

/** Default stroke widths in logical units (pen is pressure-modulated around this). */
export const PEN_SIZE = 5
export const HIGHLIGHTER_SIZE = 26

export interface StoredStroke {
  /** Tool: pen or highlighter (the eraser removes strokes, it never draws). */
  t: InkTool
  /** Color NAME, resolved to a CSS variable at render time (works in every theme). */
  c: InkColor
  /** Base width. */
  w: number
  /** Flat [x, y, pressure, x, y, pressure, ...]. */
  p: number[]
}

export interface Pt {
  x: number
  y: number
  pressure: number
}

const round = (n: number, d: number) => {
  const f = 10 ** d
  return Math.round(n * f) / f
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))

export function clampHeight(h: unknown): number {
  const n = typeof h === 'number' && Number.isFinite(h) ? h : DEFAULT_HEIGHT
  return clamp(Math.round(n), MIN_HEIGHT, MAX_HEIGHT)
}

function isInkColor(c: unknown): c is InkColor {
  return typeof c === 'string' && (INK_COLORS as readonly string[]).includes(c)
}

/** Validate untrusted stored strokes; malformed entries are dropped, never thrown on. */
export function sanitizeStrokes(raw: unknown): StoredStroke[] {
  if (!Array.isArray(raw)) return []
  const out: StoredStroke[] = []
  for (const s of raw) {
    if (!s || typeof s !== 'object') continue
    const { t, c, w, p } = s as Record<string, unknown>
    if (!Array.isArray(p)) continue
    const nums = p.filter((n): n is number => typeof n === 'number' && Number.isFinite(n))
    const len = Math.floor(nums.length / 3) * 3
    if (len < 3) continue
    out.push({
      t: t === 'highlighter' ? 'highlighter' : 'pen',
      c: isInkColor(c) ? c : 'ink',
      w: typeof w === 'number' && w > 0 && w < 200 ? w : t === 'highlighter' ? HIGHLIGHTER_SIZE : PEN_SIZE,
      p: nums.slice(0, len),
    })
  }
  return out
}

/** Parse the `data-strokes` HTML attribute (JSON text). */
export function parseStrokesAttr(text: string | null | undefined): StoredStroke[] {
  if (!text) return []
  try {
    return sanitizeStrokes(JSON.parse(text))
  } catch {
    return []
  }
}

export function serializeStrokesAttr(strokes: StoredStroke[]): string {
  return JSON.stringify(strokes)
}

export function toPoints(p: readonly number[]): Pt[] {
  const pts: Pt[] = []
  for (let i = 0; i + 2 < p.length; i += 3) pts.push({ x: p[i], y: p[i + 1], pressure: p[i + 2] })
  return pts
}

/** Drop points closer than `minDist` to the previous kept one (always keeps first and last); round for storage. */
export function simplifyPoints(points: readonly Pt[], minDist = 0.9): number[] {
  const out: number[] = []
  let last: Pt | null = null
  points.forEach((pt, i) => {
    const isEnd = i === points.length - 1
    if (last && !isEnd && Math.hypot(pt.x - last.x, pt.y - last.y) < minDist) return
    if (last && isEnd && last.x === pt.x && last.y === pt.y && points.length > 1) return
    out.push(round(pt.x, 1), round(pt.y, 1), round(clamp(pt.pressure, 0, 1), 2))
    last = pt
  })
  return out
}

/** Light smoothing: average each interior point with its neighbours (endpoints stay put). */
export function smoothPoints(points: readonly Pt[]): Pt[] {
  if (points.length < 3) return [...points]
  return points.map((p, i) => {
    if (i === 0 || i === points.length - 1) return p
    const a = points[i - 1]
    const b = points[i + 1]
    return { x: (a.x + 2 * p.x + b.x) / 4, y: (a.y + 2 * p.y + b.y) / 4, pressure: (a.pressure + 2 * p.pressure + b.pressure) / 4 }
  })
}

type V = [number, number]

/** Radius for one point: pen scales 0.4x..1.6x of size/2 with pressure (1x at 0.5); highlighter is constant. */
function radiusAt(pressure: number, size: number, usePressure: boolean): number {
  const f = usePressure ? 0.4 + 1.2 * clamp(pressure, 0, 1) : 1
  return (size / 2) * f
}

const CAP_STEPS = 6

/**
 * Closed polygon around the stroke (left side forward, round end cap, right side back, round start cap).
 * Pressure-sensitive for the pen; the highlighter passes `usePressure: false` for a constant width.
 */
export function getStrokeOutline(points: readonly Pt[], size: number, usePressure = true): V[] {
  const pts = dedupe(points)
  if (pts.length === 0) return []
  if (pts.length === 1) {
    const r = Math.max(0.6, radiusAt(pts[0].pressure, size, usePressure))
    return circle(pts[0].x, pts[0].y, r)
  }
  const n = pts.length
  // Cumulative length for start/end taper.
  const cum: number[] = [0]
  for (let i = 1; i < n; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y))
  const total = cum[n - 1]
  const taper = usePressure ? Math.min(size * 2.5, total / 2) : 0

  const radii = pts.map((p, i) => {
    let r = radiusAt(p.pressure, size, usePressure)
    if (taper > 0) {
      const k = Math.min(cum[i], total - cum[i]) / taper
      r *= 0.45 + 0.55 * clamp(k, 0, 1)
    }
    return Math.max(0.4, r)
  })

  const left: V[] = []
  const right: V[] = []
  let tx = 1
  let ty = 0
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)]
    const b = pts[Math.min(n - 1, i + 1)]
    const dx = b.x - a.x
    const dy = b.y - a.y
    const len = Math.hypot(dx, dy)
    if (len > 0) {
      tx = dx / len
      ty = dy / len
    }
    const nx = -ty
    const ny = tx
    left.push([pts[i].x + nx * radii[i], pts[i].y + ny * radii[i]])
    right.push([pts[i].x - nx * radii[i], pts[i].y - ny * radii[i]])
  }

  const outline: V[] = [...left]
  // End cap: from the left side through the travel direction to the right side.
  const endT = Math.atan2(
    pts[n - 1].y - pts[Math.max(0, n - 2)].y,
    pts[n - 1].x - pts[Math.max(0, n - 2)].x,
  )
  for (let k = 1; k < CAP_STEPS; k++) {
    const a = endT + Math.PI / 2 - (k * Math.PI) / CAP_STEPS
    outline.push([pts[n - 1].x + Math.cos(a) * radii[n - 1], pts[n - 1].y + Math.sin(a) * radii[n - 1]])
  }
  for (let i = n - 1; i >= 0; i--) outline.push(right[i])
  // Start cap: from the right side back around the opposite of the travel direction to the left side.
  const startT = Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x)
  for (let k = 1; k < CAP_STEPS; k++) {
    const a = startT - Math.PI / 2 - (k * Math.PI) / CAP_STEPS
    outline.push([pts[0].x + Math.cos(a) * radii[0], pts[0].y + Math.sin(a) * radii[0]])
  }
  return outline
}

function dedupe(points: readonly Pt[]): Pt[] {
  const out: Pt[] = []
  for (const p of points) {
    const prev = out[out.length - 1]
    if (prev && Math.hypot(p.x - prev.x, p.y - prev.y) < 0.25) continue
    out.push(p)
  }
  return out
}

function circle(cx: number, cy: number, r: number): V[] {
  const steps = 14
  const out: V[] = []
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2
    out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r])
  }
  return out
}

/** SVG path data for a closed polygon, smoothed with quadratic curves through edge midpoints. */
export function outlineToPath(outline: readonly V[]): string {
  const n = outline.length
  if (n === 0) return ''
  const f = (v: number) => round(v, 1)
  if (n < 3) return `M${f(outline[0][0])} ${f(outline[0][1])}`
  const mid = (a: V, b: V): V => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
  const start = mid(outline[n - 1], outline[0])
  let d = `M${f(start[0])} ${f(start[1])}`
  for (let i = 0; i < n; i++) {
    const c = outline[i]
    const m = mid(c, outline[(i + 1) % n])
    d += `Q${f(c[0])} ${f(c[1])} ${f(m[0])} ${f(m[1])}`
  }
  return d + 'Z'
}

/** Path data for a stored stroke. */
export function strokePath(stroke: StoredStroke): string {
  const pen = stroke.t === 'pen'
  const pts = pen ? smoothPoints(toPoints(stroke.p)) : toPoints(stroke.p)
  return outlineToPath(getStrokeOutline(pts, stroke.w, pen))
}

/** Path data for a live (unsimplified) point list. */
export function livePath(points: readonly Pt[], tool: InkTool, size: number): string {
  const pen = tool === 'pen'
  return outlineToPath(getStrokeOutline(pen ? smoothPoints(points) : points, size, pen))
}

function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax
  const dy = by - ay
  const len2 = dx * dx + dy * dy
  const t = len2 === 0 ? 0 : clamp(((px - ax) * dx + (py - ay) * dy) / len2, 0, 1)
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy))
}

/** True when the eraser circle (x, y, radius) touches the stroke. */
export function strokeHit(stroke: StoredStroke, x: number, y: number, radius: number): boolean {
  const reach = radius + stroke.w / 2
  const p = stroke.p
  if (p.length === 3) return Math.hypot(x - p[0], y - p[1]) <= reach
  for (let i = 0; i + 5 < p.length; i += 3) {
    if (distToSegment(x, y, p[i], p[i + 1], p[i + 3], p[i + 4]) <= reach) return true
  }
  return false
}

/** Remove strokes touched by the eraser circle; returns the same array when nothing was hit. */
export function eraseAt(strokes: StoredStroke[], x: number, y: number, radius: number): StoredStroke[] {
  const kept = strokes.filter((s) => !strokeHit(s, x, y, radius))
  return kept.length === strokes.length ? strokes : kept
}

/** Lowest y reached by any stroke (so the block can be grown to fit); 0 when empty. */
export function strokesBottom(strokes: readonly StoredStroke[]): number {
  let max = 0
  for (const s of strokes) for (let i = 1; i < s.p.length; i += 3) max = Math.max(max, s.p[i] + s.w / 2)
  return max
}
