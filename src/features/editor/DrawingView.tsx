import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { NodeViewWrapper, type NodeViewProps } from '@tiptap/react'
import { Icon, useConfirm } from '../../components/ui'
import {
  clampHeight,
  DRAWING_WIDTH,
  eraseAt,
  HIGHLIGHTER_SIZE,
  INK_COLORS,
  INK_LABELS,
  livePath,
  PEN_SIZE,
  simplifyPoints,
  strokePath,
  strokesBottom,
  type InkColor,
  type InkTool,
  type Pt,
  type StoredStroke,
} from './drawing'
import { drawingStore, useDrawingState, type DrawingTool } from './drawingStore'
import { EraserIcon, MarkerIcon, PenIcon, TrashIcon, UndoIcon } from './editorIcons'
import { findScrollParent, useKeyboardInset } from './keyboardInset'
import styles from './Drawing.module.css'

const ERASER_RADIUS = 16
/** The block grows when a stroke ends this close to its bottom edge. */
const GROW_MARGIN = 70
const GROW_BY = 220

const INK_CLASS: Record<InkColor, string> = {
  ink: styles.inkInk,
  red: styles.inkRed,
  green: styles.inkGreen,
  accent: styles.inkAccent,
}

const cx = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join(' ')

const pathCache = new WeakMap<StoredStroke, string>()
function cachedPath(stroke: StoredStroke): string {
  let d = pathCache.get(stroke)
  if (d === undefined) {
    d = strokePath(stroke)
    pathCache.set(stroke, d)
  }
  return d
}

interface Gesture {
  kind: 'ink' | 'erase' | 'scroll'
  pointerId: number
  rect: DOMRect
  scale: number
  tool: InkTool
  color: InkColor
  size: number
  pts: Pt[]
  lastY: number
  scroller: HTMLElement | null
}

/** Pointer capture can throw (pointer already gone); drawing must go on without it. */
function capture(el: Element, id: number) {
  try {
    el.setPointerCapture(id)
  } catch {
    /* no active pointer */
  }
}

export function DrawingView({ node, updateAttributes, editor, deleteNode, getPos }: NodeViewProps) {
  const id = useId()
  const confirm = useConfirm()
  const ds = useDrawingState()
  const editable = editor.isEditable
  const editing = editable && ds.activeId === id

  const raw: unknown = node.attrs.strokes
  const strokes = useMemo(
    () => (Array.isArray(raw) ? (raw as StoredStroke[]).filter((s) => s && Array.isArray(s.p) && s.p.length >= 3) : []),
    [raw],
  )
  const height = clampHeight(node.attrs.height)
  const [dragHeight, setDragHeight] = useState<number | null>(null)
  const shownHeight = dragHeight ?? height

  const svgRef = useRef<SVGSVGElement>(null)
  const liveRef = useRef<SVGPathElement>(null)
  const ringRef = useRef<SVGCircleElement>(null)
  const gesture = useRef<Gesture | null>(null)
  const penDown = useRef(false)
  const frame = useRef(0)
  const latest = useRef({ strokes, height, tool: ds.tool, color: ds.color })
  useEffect(() => {
    latest.current = { strokes, height, tool: ds.tool, color: ds.color }
  })

  // Freshly inserted block: go straight into drawing mode (and close the keyboard).
  useEffect(() => {
    if (strokes.length === 0 && editable && drawingStore.consumeAutoEdit()) {
      ;(document.activeElement as HTMLElement | null)?.blur()
      drawingStore.activate(id)
    }
    // Only on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(
    () => () => {
      cancelAnimationFrame(frame.current)
      drawingStore.deactivate(id)
    },
    [id],
  )

  // The committed stroke replaces the live preview in the same frame.
  useLayoutEffect(() => {
    if (!gesture.current) liveRef.current?.setAttribute('d', '')
  }, [strokes])

  useEffect(() => {
    if (!editing) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') drawingStore.deactivate(id)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [editing, id])

  /** Leaves drawing mode and puts the caret in the paragraph after the block (making one if needed). */
  const finish = () => {
    drawingStore.deactivate(id)
    const pos = getPos()
    if (typeof pos !== 'number' || editor.isDestroyed) return
    const after = pos + node.nodeSize
    const next = editor.state.doc.nodeAt(after)
    const chain = editor.chain()
    if (!next || !next.isTextblock) chain.insertContentAt(after, { type: 'paragraph' })
    // Focus synchronously, inside the tap on "Bitti": a deferred focus loses the first keystroke.
    chain.setTextSelection(after + 1).focus().scrollIntoView().run()
  }

  const enter = () => {
    if (!editable || editing) return
    ;(document.activeElement as HTMLElement | null)?.blur()
    drawingStore.activate(id)
  }

  const scheduleDraw = () => {
    if (frame.current) return
    frame.current = requestAnimationFrame(() => {
      frame.current = 0
      const g = gesture.current
      if (g?.kind === 'ink') liveRef.current?.setAttribute('d', livePath(g.pts, g.tool, g.size))
    })
  }

  const local = (g: Gesture, e: { clientX: number; clientY: number; pointerType: string; pressure: number }): Pt => {
    const x = Math.min(DRAWING_WIDTH, Math.max(0, (e.clientX - g.rect.left) * g.scale))
    const y = Math.min(latest.current.height, Math.max(0, (e.clientY - g.rect.top) * g.scale))
    return { x, y, pressure: e.pointerType === 'pen' ? Math.max(0.05, e.pressure) : 0.5 }
  }

  const eraseAtPoint = (p: Pt) => {
    const ring = ringRef.current
    if (ring) {
      ring.setAttribute('cx', String(p.x))
      ring.setAttribute('cy', String(p.y))
      ring.style.visibility = 'visible'
    }
    const next = eraseAt(latest.current.strokes, p.x, p.y, ERASER_RADIUS)
    if (next !== latest.current.strokes) {
      latest.current.strokes = next
      updateAttributes({ strokes: next })
    }
  }

  const onPointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (!editing || gesture.current) return
    const svg = e.currentTarget
    const rect = svg.getBoundingClientRect()
    const base = { pointerId: e.pointerId, rect, scale: DRAWING_WIDTH / rect.width, pts: [], lastY: e.clientY }
    // Palm rejection: fingers never draw; one finger scrolls the page instead.
    if (e.pointerType === 'touch') {
      if (penDown.current) return
      gesture.current = {
        ...base,
        kind: 'scroll',
        tool: 'pen',
        color: 'ink',
        size: 0,
        scroller: findScrollParent(svg),
      }
      capture(svg, e.pointerId)
      return
    }
    if (e.pointerType === 'mouse' && e.button !== 0) return
    e.preventDefault()
    capture(svg, e.pointerId)
    if (e.pointerType === 'pen') penDown.current = true
    const { tool, color } = latest.current
    const erasing = tool === 'eraser' || (e.buttons & 32) !== 0 || e.button === 5
    const inkTool: InkTool = tool === 'highlighter' ? 'highlighter' : 'pen'
    const g: Gesture = {
      ...base,
      kind: erasing ? 'erase' : 'ink',
      tool: inkTool,
      color,
      size: inkTool === 'pen' ? PEN_SIZE : HIGHLIGHTER_SIZE,
      scroller: null,
    }
    gesture.current = g
    const p = local(g, e)
    if (erasing) {
      eraseAtPoint(p)
    } else {
      g.pts.push(p)
      scheduleDraw()
    }
  }

  const onPointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    const g = gesture.current
    if (!g || g.pointerId !== e.pointerId) return
    if (g.kind === 'scroll') {
      const dy = e.clientY - g.lastY
      g.lastY = e.clientY
      if (g.scroller) g.scroller.scrollTop -= dy
      return
    }
    const events = e.nativeEvent.getCoalescedEvents?.() ?? []
    const list: { clientX: number; clientY: number; pointerType: string; pressure: number }[] =
      events.length > 0 ? events : [e.nativeEvent]
    for (const ev of list) {
      const p = local(g, ev)
      if (g.kind === 'erase') eraseAtPoint(p)
      else g.pts.push(p)
    }
    if (g.kind === 'ink') scheduleDraw()
  }

  const endGesture = (e: ReactPointerEvent<SVGSVGElement>, cancelled: boolean) => {
    const g = gesture.current
    if (!g || g.pointerId !== e.pointerId) return
    gesture.current = null
    if (e.pointerType === 'pen') penDown.current = false
    if (ringRef.current) ringRef.current.style.visibility = 'hidden'
    if (g.kind !== 'ink') return
    cancelAnimationFrame(frame.current)
    frame.current = 0
    const p = cancelled ? [] : simplifyPoints(g.pts)
    if (p.length < 3) {
      liveRef.current?.setAttribute('d', '')
      return
    }
    // Keep the live preview until React renders the committed stroke (cleared in the layout effect).
    const stroke: StoredStroke = { t: g.tool, c: g.color, w: g.size, p }
    const next = [...latest.current.strokes, stroke]
    latest.current.strokes = next
    let nextHeight = latest.current.height
    if (strokesBottom([stroke]) > nextHeight - GROW_MARGIN) nextHeight = clampHeight(Math.ceil(strokesBottom([stroke]) + GROW_BY))
    if (nextHeight !== latest.current.height) {
      latest.current.height = nextHeight
      updateAttributes({ strokes: next, height: nextHeight })
    } else {
      updateAttributes({ strokes: next })
    }
  }

  // Block height drag handle.
  const resize = useRef<{ startY: number; startHeight: number; scale: number } | null>(null)
  const onHandleDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    const svg = svgRef.current
    if (!svg) return
    e.preventDefault()
    capture(e.currentTarget, e.pointerId)
    resize.current = { startY: e.clientY, startHeight: height, scale: DRAWING_WIDTH / svg.getBoundingClientRect().width }
  }
  const onHandleMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const r = resize.current
    if (r) setDragHeight(clampHeight(r.startHeight + (e.clientY - r.startY) * r.scale))
  }
  const onHandleUp = () => {
    const r = resize.current
    resize.current = null
    if (r && dragHeight !== null) {
      updateAttributes({ height: dragHeight })
      latest.current.height = dragHeight
    }
    setDragHeight(null)
  }

  const undo = () => {
    const s = latest.current.strokes
    if (s.length === 0) return
    const next = s.slice(0, -1)
    latest.current.strokes = next
    updateAttributes({ strokes: next })
  }

  const remove = async () => {
    const ok = await confirm({
      title: 'Çizim silinsin mi?',
      message: 'Bu çizim bloğu ve içindeki tüm çizgiler silinir.',
      confirmLabel: 'Sil',
      tone: 'danger',
    })
    if (!ok) return
    drawingStore.deactivate(id)
    deleteNode()
  }

  const liveHl = ds.tool === 'highlighter'
  return (
    <NodeViewWrapper className={styles.block} data-editing={editing ? '' : undefined} contentEditable={false}>
      <div className={styles.frame}>
        <svg
          ref={svgRef}
          className={cx(styles.surface, editing && styles.surfaceEditing)}
          viewBox={`0 0 ${DRAWING_WIDTH} ${shownHeight}`}
          role="img"
          aria-label="Çizim"
          data-drawing-ui={editing ? '' : undefined}
          onClick={enter}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={(e) => endGesture(e, false)}
          onPointerCancel={(e) => endGesture(e, true)}
          onContextMenu={(e) => editing && e.preventDefault()}
        >
          {strokes.map((s, i) => (
            <path key={i} d={cachedPath(s)} className={cx(styles.stroke, INK_CLASS[s.c] ?? styles.inkInk, s.t === 'highlighter' && styles.isHl)} />
          ))}
          <path ref={liveRef} className={cx(styles.stroke, INK_CLASS[ds.color], liveHl && styles.isHl)} />
          <circle ref={ringRef} r={ERASER_RADIUS} className={styles.ring} style={{ visibility: 'hidden' }} />
        </svg>
        {!editing && strokes.length === 0 && editable && <span className={styles.hint}>Çizmek için dokunun</span>}
        {editing && (
          <div
            className={styles.handle}
            data-drawing-ui=""
            role="separator"
            aria-orientation="horizontal"
            aria-label="Çizim yüksekliğini ayarla"
            onPointerDown={onHandleDown}
            onPointerMove={onHandleMove}
            onPointerUp={onHandleUp}
            onPointerCancel={onHandleUp}
          >
            <span className={styles.grip} />
          </div>
        )}
      </div>
      {editing && (
        <DrawingCapsule
          tool={ds.tool}
          color={ds.color}
          canUndo={strokes.length > 0}
          onTool={drawingStore.setTool}
          onColor={drawingStore.setColor}
          onUndo={undo}
          onDelete={() => void remove()}
          onDone={finish}
        />
      )}
    </NodeViewWrapper>
  )
}

interface CapsuleProps {
  tool: DrawingTool
  color: InkColor
  canUndo: boolean
  onTool: (t: DrawingTool) => void
  onColor: (c: InkColor) => void
  onUndo: () => void
  onDelete: () => void
  onDone: () => void
}

/** Floating tool capsule, pinned above the on-screen keyboard (or the bottom edge). */
function DrawingCapsule({ tool, color, canUndo, onTool, onColor, onUndo, onDelete, onDone }: CapsuleProps) {
  const inset = useKeyboardInset()
  const tools: { id: DrawingTool; label: string; icon: typeof PenIcon }[] = [
    { id: 'pen', label: 'Kalem', icon: PenIcon },
    { id: 'highlighter', label: 'Fosforlu', icon: MarkerIcon },
    { id: 'eraser', label: 'Silgi', icon: EraserIcon },
  ]
  return createPortal(
    <div className={styles.capsule} role="toolbar" aria-label="Çizim araçları" style={{ bottom: `calc(${inset}px + var(--space-4))` }}>
      {tools.map((t) => (
        <button
          key={t.id}
          type="button"
          className={styles.tool}
          aria-label={t.label}
          aria-pressed={tool === t.id}
          title={t.label}
          onClick={() => onTool(t.id)}
        >
          <Icon icon={t.icon} size={20} />
        </button>
      ))}
      <span className={styles.sep} role="separator" aria-orientation="vertical" />
      <div className={styles.colors} role="radiogroup" aria-label="Mürekkep rengi">
        {INK_COLORS.map((c) => (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={color === c}
            aria-label={INK_LABELS[c]}
            title={INK_LABELS[c]}
            className={cx(styles.swatch, INK_CLASS[c], tool === 'highlighter' && styles.isHl)}
            onClick={() => {
              onColor(c)
              if (tool === 'eraser') onTool('pen')
            }}
          >
            <span className={styles.dot} />
          </button>
        ))}
      </div>
      <span className={styles.sep} role="separator" aria-orientation="vertical" />
      <button type="button" className={styles.tool} aria-label="Son çizgiyi geri al" title="Geri al" disabled={!canUndo} onClick={onUndo}>
        <Icon icon={UndoIcon} size={20} />
      </button>
      <button type="button" className={styles.tool} aria-label="Çizimi sil" title="Çizimi sil" onClick={onDelete}>
        <Icon icon={TrashIcon} size={20} />
      </button>
      <button type="button" className={styles.done} onClick={onDone}>
        Bitti
      </button>
    </div>,
    document.body,
  )
}
