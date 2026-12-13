import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent, RefObject } from 'react'
import { createPortal } from 'react-dom'
import type { Editor } from '@tiptap/react'
import { ArrowDownIcon, ArrowUpIcon, CopyIcon, Icon, TrashIcon } from '../../components/ui'
import menuStyles from '../../components/ui/DropdownMenu.module.css'
import {
  blockIndexAt,
  blockRangeOfSelection,
  canConvert,
  convertBlock,
  deleteBlocks,
  duplicateBlocks,
  moveBlocks,
  moveBlocksTo,
  type BlockRange,
  type ConvertKind,
} from './blockOps'
import styles from './BlockHandle.module.css'

const HANDLE_H = 32
const DRAG_THRESHOLD = 5

interface Geometry {
  /** Top of every block relative to the box, plus its height. */
  tops: number[]
  heights: number[]
  lineHeight: number[]
}

const CONVERT_ITEMS: Array<{ kind: ConvertKind; label: string }> = [
  { kind: 'paragraph', label: 'Metin' },
  { kind: 'h1', label: 'Başlık 1' },
  { kind: 'h2', label: 'Başlık 2' },
  { kind: 'h3', label: 'Başlık 3' },
  { kind: 'bulletList', label: 'Madde listesi' },
  { kind: 'blockquote', label: 'Alıntı' },
]

function measure(editor: Editor, box: HTMLElement): Geometry {
  const boxTop = box.getBoundingClientRect().top
  const { doc } = editor.state
  const tops: number[] = []
  const heights: number[] = []
  const lineHeight: number[] = []
  doc.forEach((_node, offset) => {
    const dom = editor.view.nodeDOM(offset)
    if (dom instanceof HTMLElement) {
      const r = dom.getBoundingClientRect()
      tops.push(r.top - boxTop)
      heights.push(r.height)
      const lh = parseFloat(getComputedStyle(dom).lineHeight)
      lineHeight.push(Number.isFinite(lh) ? lh : 28)
    } else {
      tops.push(tops.length ? tops[tops.length - 1] + heights[heights.length - 1] : 0)
      heights.push(0)
      lineHeight.push(28)
    }
  })
  return { tops, heights, lineHeight }
}

/** Index of the block the vertical position `y` (box coordinates) belongs to. */
function blockAtY(g: Geometry, y: number): number | null {
  if (g.tops.length === 0) return null
  let found = 0
  for (let i = 0; i < g.tops.length; i++) if (g.tops[i] <= y) found = i
  return found
}

/** Drop slot (0..n) for a pointer at box y: before the first block whose middle is below the pointer. */
function dropSlotAtY(g: Geometry, y: number): number {
  for (let i = 0; i < g.tops.length; i++) if (y < g.tops[i] + g.heights[i] / 2) return i
  return g.tops.length
}

function slotY(g: Geometry, slot: number): number {
  if (g.tops.length === 0) return 0
  if (slot < g.tops.length) {
    const prev = slot > 0 ? g.tops[slot - 1] + g.heights[slot - 1] : g.tops[0] - 4
    return (prev + g.tops[slot]) / 2
  }
  const last = g.tops.length - 1
  return g.tops[last] + g.heights[last] + 2
}

interface Props {
  editor: Editor
  /** Positioned ancestor that contains the editor (the handle lives in its left gutter). */
  boxRef: RefObject<HTMLDivElement | null>
}

/** Notion-style "⋮⋮" handle: drag to move the block, tap for the block menu. */
export function BlockHandle({ editor, boxRef }: Props) {
  const [hover, setHover] = useState<number | null>(null)
  const [caret, setCaret] = useState<number | null>(null)
  const [geo, setGeo] = useState<Geometry | null>(null)
  const [menu, setMenu] = useState<{ index: number; x: number; y: number; flip: boolean } | null>(null)
  const [drag, setDrag] = useState<{ index: number; slot: number } | null>(null)
  const dragRef = useRef<{ index: number; x: number; y: number; moved: boolean; slot: number } | null>(null)
  const geoRef = useRef<Geometry | null>(null)
  const handleRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  const frame = useRef(0)
  const refresh = useCallback(() => {
    if (frame.current) return
    // Coalesce: measuring every block on each keystroke would be wasteful in long notes.
    frame.current = requestAnimationFrame(() => {
      frame.current = 0
      const box = boxRef.current
      if (!box || editor.isDestroyed) return
      const g = measure(editor, box)
      geoRef.current = g
      setGeo(g)
      // A drawing being edited holds focus outside the text view; its block stays the active one.
      const editingEl = box.querySelector('[data-editing]')
      if (editor.view.hasFocus()) setCaret(blockIndexAt(editor.state.doc, editor.state.selection.head))
      else if (editingEl && editor.view.dom.contains(editingEl)) setCaret(blockIndexAt(editor.state.doc, editor.view.posAtDOM(editingEl, 0)))
      else setCaret(null)
    })
  }, [editor, boxRef])

  // Keep geometry and the caret block fresh.
  useEffect(() => {
    const box = boxRef.current
    if (!box) return
    const onFocus = () => refresh()
    const onBlur = () => refresh()
    editor.on('transaction', refresh)
    editor.on('focus', onFocus)
    editor.on('blur', onBlur)
    const mo = new MutationObserver(() => refresh())
    mo.observe(editor.view.dom, { attributes: true, attributeFilter: ['data-editing'], subtree: true })
    const ro = new ResizeObserver(() => refresh())
    ro.observe(editor.view.dom)
    window.addEventListener('resize', refresh)
    refresh()
    return () => {
      cancelAnimationFrame(frame.current)
      frame.current = 0
      editor.off('transaction', refresh)
      editor.off('focus', onFocus)
      editor.off('blur', onBlur)
      ro.disconnect()
      mo.disconnect()
      window.removeEventListener('resize', refresh)
    }
  }, [editor, boxRef, refresh])

  // Mouse hover chooses the block; pen / touch rely on the caret block.
  useEffect(() => {
    const box = boxRef.current
    if (!box) return
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || dragRef.current || menu) return
      const g = geoRef.current
      if (!g) return
      setHover(blockAtY(g, e.clientY - box.getBoundingClientRect().top))
    }
    const onLeave = () => {
      if (!dragRef.current && !menu) setHover(null)
    }
    box.addEventListener('pointermove', onMove)
    box.addEventListener('pointerleave', onLeave)
    return () => {
      box.removeEventListener('pointermove', onMove)
      box.removeEventListener('pointerleave', onLeave)
    }
  }, [boxRef, menu])

  // Close the menu on outside press / scroll.
  useEffect(() => {
    if (!menu) return
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node
      if (!menuRef.current?.contains(t) && !handleRef.current?.contains(t)) setMenu(null)
    }
    const close = () => setMenu(null)
    document.addEventListener('pointerdown', onDown)
    window.addEventListener('scroll', close, true)
    window.addEventListener('resize', close)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      window.removeEventListener('scroll', close, true)
      window.removeEventListener('resize', close)
    }
  }, [menu])

  useLayoutEffect(() => {
    if (menu) menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])')?.focus()
  }, [menu])

  const count = editor.state.doc.childCount
  const active = drag?.index ?? menu?.index ?? hover ?? caret
  const index = active !== null && active < count ? active : null
  const visible = editor.isEditable && geo !== null && index !== null && geo.tops[index] !== undefined

  const finishEdit = (tr: ReturnType<typeof moveBlocks>) => {
    if (tr) editor.view.dispatch(tr)
    editor.view.focus()
  }

  function rangeFor(i: number): BlockRange {
    const sel = blockRangeOfSelection(editor.state)
    return i >= sel.from && i <= sel.to ? sel : { from: i, to: i }
  }

  function onPointerDown(e: ReactPointerEvent<HTMLButtonElement>) {
    if (e.button !== 0 || index === null) return
    e.preventDefault() // keep the editor focused and its selection
    e.currentTarget.setPointerCapture(e.pointerId)
    dragRef.current = { index, x: e.clientX, y: e.clientY, moved: false, slot: index }
  }

  function onPointerMove(e: ReactPointerEvent<HTMLButtonElement>) {
    const d = dragRef.current
    const box = boxRef.current
    const g = geoRef.current
    if (!d || !box || !g) return
    if (!d.moved) {
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < DRAG_THRESHOLD) return
      d.moved = true
      setMenu(null)
    }
    d.slot = dropSlotAtY(g, e.clientY - box.getBoundingClientRect().top)
    setDrag({ index: d.index, slot: d.slot })
  }

  function endDrag(e: ReactPointerEvent<HTMLButtonElement>, cancelled: boolean) {
    const d = dragRef.current
    dragRef.current = null
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
    setDrag(null)
    if (!d || cancelled) return
    if (d.moved) {
      const tr = moveBlocksTo(editor.state, rangeFor(d.index), d.slot)
      finishEdit(tr)
      return
    }
    // A plain tap opens / closes the block menu.
    if (menu) {
      setMenu(null)
      return
    }
    const r = e.currentTarget.getBoundingClientRect()
    const flip = r.bottom + 360 > window.innerHeight && r.top > 360
    setMenu({ index: d.index, x: r.right + 4, y: flip ? r.top : r.bottom + 4, flip })
  }

  function onHandleKey(e: ReactKeyboardEvent<HTMLButtonElement>) {
    if ((e.key === 'Enter' || e.key === ' ') && index !== null) {
      e.preventDefault()
      const r = e.currentTarget.getBoundingClientRect()
      setMenu({ index, x: r.right + 4, y: r.bottom + 4, flip: false })
    }
  }

  function menuKey(e: ReactKeyboardEvent) {
    const els = Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])') ?? [])
    const at = els.indexOf(document.activeElement as HTMLElement)
    let next = -1
    if (e.key === 'ArrowDown') next = (at + 1) % els.length
    else if (e.key === 'ArrowUp') next = (at - 1 + els.length) % els.length
    else if (e.key === 'Escape' || e.key === 'Tab') {
      e.preventDefault()
      setMenu(null)
      editor.view.focus()
    }
    if (next >= 0) {
      e.preventDefault()
      els[next]?.focus()
    }
  }

  function run(action: () => void) {
    setMenu(null)
    action()
  }

  const top =
    visible && geo && index !== null
      ? geo.tops[index] + Math.max(0, (geo.lineHeight[index] - HANDLE_H) / 2)
      : 0

  const menuBlock = menu ? editor.state.doc.maybeChild(menu.index) : null
  const mi = menu?.index ?? 0
  const last = count - 1
  const convertible = menuBlock ? canConvert(menuBlock) : false

  return (
    <>
      <button
        ref={handleRef}
        type="button"
        className={styles.handle}
        style={{ top, opacity: visible ? 1 : 0, pointerEvents: visible ? 'auto' : 'none' }}
        aria-label="Bloğu taşı (sürükle) veya blok menüsünü aç"
        aria-haspopup="menu"
        aria-expanded={menu !== null}
        tabIndex={visible ? 0 : -1}
        data-block-handle=""
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={(e) => endDrag(e, false)}
        onPointerCancel={(e) => endDrag(e, true)}
        onKeyDown={onHandleKey}
        onContextMenu={(e) => e.preventDefault()}
      >
        <svg viewBox="0 0 16 24" width="16" height="22" aria-hidden="true" fill="currentColor">
          {[5, 12, 19].map((y) => (
            <g key={y}>
              <circle cx="5" cy={y} r="1.5" />
              <circle cx="11" cy={y} r="1.5" />
            </g>
          ))}
        </svg>
      </button>
      {drag && geo && (
        <div className={styles.drop} style={{ top: slotY(geo, drag.slot) }} aria-hidden="true" />
      )}
      {menu &&
        menuBlock &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            aria-label="Blok menüsü"
            className={menuStyles.menu}
            style={{
              left: Math.min(menu.x, window.innerWidth - 220),
              top: menu.flip ? undefined : menu.y,
              bottom: menu.flip ? window.innerHeight - menu.y - HANDLE_H : undefined,
              maxHeight: menu.flip ? menu.y - 8 : window.innerHeight - menu.y - 8,
              overflowY: 'auto',
            }}
            onKeyDown={menuKey}
          >
            <MenuItem
              icon={<Icon icon={ArrowUpIcon} size={18} />}
              label="Yukarı taşı"
              hint="Alt Shift ↑"
              disabled={mi === 0}
              onSelect={() => run(() => finishEdit(moveBlocks(editor.state, rangeFor(mi), -1)))}
            />
            <MenuItem
              icon={<Icon icon={ArrowDownIcon} size={18} />}
              label="Aşağı taşı"
              hint="Alt Shift ↓"
              disabled={mi >= last}
              onSelect={() => run(() => finishEdit(moveBlocks(editor.state, rangeFor(mi), 1)))}
            />
            <MenuItem
              icon={<Icon icon={CopyIcon} size={18} />}
              label="Çoğalt"
              onSelect={() => run(() => finishEdit(duplicateBlocks(editor.state, rangeFor(mi))))}
            />
            <MenuItem
              icon={<Icon icon={TrashIcon} size={18} />}
              label="Sil"
              danger
              onSelect={() => run(() => finishEdit(deleteBlocks(editor.state, rangeFor(mi))))}
            />
            {convertible && (
              <>
                <div role="separator" className={menuStyles.sep} />
                <div className={styles.menuLabel}>Dönüştür</div>
                {CONVERT_ITEMS.map((c) => (
                  <MenuItem
                    key={c.kind}
                    label={c.label}
                    onSelect={() => run(() => finishEdit(convertBlock(editor.state, mi, c.kind)))}
                  />
                ))}
              </>
            )}
          </div>,
          document.body,
        )}
    </>
  )
}

function MenuItem({
  icon,
  label,
  hint,
  danger,
  disabled,
  onSelect,
}: {
  icon?: React.ReactNode
  label: string
  hint?: string
  danger?: boolean
  disabled?: boolean
  onSelect: () => void
}) {
  return (
    <button
      type="button"
      role="menuitem"
      tabIndex={-1}
      aria-disabled={disabled || undefined}
      className={`${menuStyles.item} ${danger ? menuStyles.danger : ''}`}
      onClick={() => {
        if (!disabled) onSelect()
      }}
    >
      <span className={menuStyles.icon}>{icon}</span>
      <span className={menuStyles.text}>{label}</span>
      {hint && <span className={menuStyles.hint}>{hint}</span>}
    </button>
  )
}
