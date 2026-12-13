/** Canvas drawing of page ink (DOM, but no React). Strokes are page-normalised; `w`/`h` are CSS px of the page. */
import type { InkStroke } from '../../data'
import { HIGHLIGHTER_ALPHA, INK_VARS, isInkColor, type InkColor } from './ink'

/** Most pixels a page overlay canvas may hold (keeps zoomed-in pages cheap). */
// Tablets share GPU memory with the whole system: two pages of ink plus the pages themselves must
// stay far below what freezes the device.
const MAX_PIXELS = 4_000_000

export function overlayPixelScale(dpr: number, w: number, h: number): number {
  const area = Math.max(1, w * h)
  return Math.max(0.25, Math.min(Math.min(2, dpr || 1), Math.sqrt(MAX_PIXELS / area)))
}

/** Resolve the CSS color of every ink color name against `el` (theme aware). */
export function resolveInkColors(el: Element): Record<InkColor, string> {
  const cs = getComputedStyle(el)
  const out = {} as Record<InkColor, string>
  for (const name of Object.keys(INK_VARS) as InkColor[]) {
    out[name] = cs.getPropertyValue(INK_VARS[name]).trim() || '#000'
  }
  return out
}

/** Draw one stroke: smoothed through edge midpoints; a single point is a dot. */
export function drawStroke(ctx: CanvasRenderingContext2D, s: InkStroke, w: number, h: number, colors: Record<InkColor, string>) {
  const p = s.points
  if (p.length < 2) return
  const color = isInkColor(s.color) ? colors[s.color] : colors.ink
  const lineWidth = Math.max(s.width * w, 0.8)
  ctx.save()
  ctx.globalAlpha = s.tool === 'highlighter' ? HIGHLIGHTER_ALPHA : 1
  ctx.strokeStyle = color
  ctx.fillStyle = color
  ctx.lineWidth = lineWidth
  ctx.lineCap = s.tool === 'highlighter' ? 'butt' : 'round'
  ctx.lineJoin = 'round'
  if (p.length < 4) {
    ctx.beginPath()
    ctx.arc(p[0] * w, p[1] * h, lineWidth / 2, 0, Math.PI * 2)
    ctx.fill()
  } else {
    ctx.beginPath()
    ctx.moveTo(p[0] * w, p[1] * h)
    if (p.length === 4) {
      ctx.lineTo(p[2] * w, p[3] * h)
    } else {
      for (let i = 2; i + 3 < p.length; i += 2) {
        const mx = ((p[i] + p[i + 2]) / 2) * w
        const my = ((p[i + 1] + p[i + 3]) / 2) * h
        ctx.quadraticCurveTo(p[i] * w, p[i + 1] * h, mx, my)
      }
      ctx.lineTo(p[p.length - 2] * w, p[p.length - 1] * h)
    }
    ctx.stroke()
  }
  ctx.restore()
}

/** Clear and redraw all strokes (highlighter first, so pen ink always sits on top). */
export function drawAll(canvas: HTMLCanvasElement, strokes: readonly InkStroke[], w: number, h: number, scale: number, colors: Record<InkColor, string>) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  ctx.setTransform(scale, 0, 0, scale, 0, 0)
  for (const s of strokes) if (s.tool === 'highlighter') drawStroke(ctx, s, w, h, colors)
  for (const s of strokes) if (s.tool !== 'highlighter') drawStroke(ctx, s, w, h, colors)
}

/** Resize the backing store to `w` x `h` CSS px at `scale`; returns true when it changed (the bitmap is then blank). */
export function sizeCanvas(canvas: HTMLCanvasElement, w: number, h: number, scale: number): boolean {
  const pw = Math.max(1, Math.round(w * scale))
  const ph = Math.max(1, Math.round(h * scale))
  if (canvas.width === pw && canvas.height === ph) return false
  canvas.width = pw
  canvas.height = ph
  return true
}
