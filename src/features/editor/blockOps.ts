import type { Node as PMNode } from '@tiptap/pm/model'
import { Fragment } from '@tiptap/pm/model'
import { NodeSelection, TextSelection } from '@tiptap/pm/state'
import type { EditorState, Transaction } from '@tiptap/pm/state'

/** Inclusive range of top-level block indexes. */
export interface BlockRange {
  from: number
  to: number
}

export type ConvertKind = 'paragraph' | 'h1' | 'h2' | 'h3' | 'bulletList' | 'blockquote'

/** Start position of every top-level block, plus the end of the document as the last entry. */
export function blockStarts(doc: PMNode): number[] {
  const starts: number[] = []
  doc.forEach((_node, offset) => starts.push(offset))
  starts.push(doc.content.size)
  return starts
}

/** Index of the top-level block that holds document position `pos`. */
export function blockIndexAt(doc: PMNode, pos: number): number {
  const clamped = Math.max(0, Math.min(pos, doc.content.size))
  const $pos = doc.resolve(clamped)
  if ($pos.depth === 0) return Math.min($pos.index(0), doc.childCount - 1)
  return $pos.index(0)
}

/** The top-level blocks touched by the selection. */
export function blockRangeOfSelection(state: EditorState): BlockRange {
  const { doc, selection } = state
  const from = blockIndexAt(doc, selection.from)
  // `to` of a multi-block selection can sit exactly at the start of the next block.
  const to = blockIndexAt(doc, selection.empty ? selection.to : Math.max(selection.from, selection.to - 1))
  return { from, to: Math.max(from, to) }
}

function reselect(tr: Transaction, before: EditorState, start: number, end: number, newStart: number): void {
  const sel = before.selection
  if (sel.from < start || sel.to > end) return
  const delta = newStart - start
  if (sel instanceof NodeSelection) tr.setSelection(NodeSelection.create(tr.doc, sel.from + delta))
  else tr.setSelection(TextSelection.create(tr.doc, sel.anchor + delta, sel.head + delta))
}

/**
 * Moves the blocks of `range` so they end up before the block that currently sits at `dropIndex`
 * (`doc.childCount` = after the last block). Returns null when the move would change nothing.
 */
export function moveBlocksTo(state: EditorState, range: BlockRange, dropIndex: number): Transaction | null {
  const { doc } = state
  if (range.from < 0 || range.to >= doc.childCount) return null
  if (dropIndex < 0 || dropIndex > doc.childCount) return null
  if (dropIndex >= range.from && dropIndex <= range.to + 1) return null
  const starts = blockStarts(doc)
  const start = starts[range.from]
  const end = starts[range.to + 1]
  const target = starts[dropIndex]
  const content = doc.slice(start, end).content
  const tr = state.tr
  let newStart: number
  if (target > end) {
    tr.insert(target, content)
    tr.delete(start, end)
    newStart = target - (end - start)
  } else {
    tr.delete(start, end)
    tr.insert(target, content)
    newStart = target
  }
  reselect(tr, state, start, end, newStart)
  return tr.scrollIntoView()
}

/** Moves the blocks one place up (-1) or down (1). */
export function moveBlocks(state: EditorState, range: BlockRange, dir: -1 | 1): Transaction | null {
  return moveBlocksTo(state, range, dir < 0 ? range.from - 1 : range.to + 2)
}

/** Inserts a copy of the blocks right after them and selects the copy. */
export function duplicateBlocks(state: EditorState, range: BlockRange): Transaction | null {
  const { doc } = state
  if (range.from < 0 || range.to >= doc.childCount) return null
  const starts = blockStarts(doc)
  const start = starts[range.from]
  const end = starts[range.to + 1]
  const tr = state.tr.insert(end, doc.slice(start, end).content)
  const copyStart = end
  const sel = state.selection
  if (sel.from >= start && sel.to <= end) {
    const delta = copyStart - start
    if (sel instanceof NodeSelection) tr.setSelection(NodeSelection.create(tr.doc, sel.from + delta))
    else tr.setSelection(TextSelection.create(tr.doc, sel.anchor + delta, sel.head + delta))
  }
  return tr.scrollIntoView()
}

/** Deletes the blocks; the document never becomes empty (an empty paragraph stays). */
export function deleteBlocks(state: EditorState, range: BlockRange): Transaction | null {
  const { doc } = state
  if (range.from < 0 || range.to >= doc.childCount) return null
  const starts = blockStarts(doc)
  const start = starts[range.from]
  const end = starts[range.to + 1]
  const tr = state.tr
  const paragraph = state.schema.nodes.paragraph
  if (range.from === 0 && range.to === doc.childCount - 1) {
    tr.replaceWith(0, doc.content.size, paragraph.create())
    tr.setSelection(TextSelection.create(tr.doc, 1))
    return tr
  }
  tr.delete(start, end)
  const near = Math.min(start, tr.doc.content.size)
  tr.setSelection(TextSelection.near(tr.doc.resolve(near), -1))
  return tr
}

const LIST_TYPES = new Set(['bulletList', 'orderedList', 'taskList'])

/** Blocks the "Dönüştür" menu can turn into other text blocks. */
export function canConvert(node: PMNode): boolean {
  let safe = true
  node.descendants((n) => {
    if (n.isBlock && n.isAtom) {
      safe = false
      return false
    }
  })
  return (
    safe &&
    (node.type.name === 'paragraph' || node.type.name === 'heading' || node.type.name === 'blockquote' || LIST_TYPES.has(node.type.name))
  )
}

function textblocksOf(node: PMNode): PMNode[] {
  if (node.isTextblock) return [node]
  const found: PMNode[] = []
  node.forEach((child) => found.push(...textblocksOf(child)))
  return found
}

/** Turns one top-level text block / list / quote into another kind, keeping every line of text. */
export function convertBlock(state: EditorState, index: number, kind: ConvertKind): Transaction | null {
  const { doc, schema } = state
  if (index < 0 || index >= doc.childCount) return null
  const node = doc.child(index)
  if (!canConvert(node)) return null
  const lines = textblocksOf(node).map((b) => b.content)
  if (lines.length === 0) lines.push(Fragment.empty)
  const n = schema.nodes
  const make = (type: string, attrs?: Record<string, unknown>) => (content: Fragment) => n[type].create(attrs, content)
  let replacement: PMNode[]
  if (kind === 'paragraph') replacement = lines.map(make('paragraph'))
  else if (kind === 'h1' || kind === 'h2' || kind === 'h3') {
    replacement = lines.map(make('heading', { level: Number(kind[1]) }))
  } else if (kind === 'bulletList') {
    replacement = [n.bulletList.create(null, lines.map((l) => n.listItem.create(null, n.paragraph.create(null, l))))]
  } else {
    replacement = [n.blockquote.create(null, lines.map(make('paragraph')))]
  }
  const starts = blockStarts(doc)
  const tr = state.tr.replaceWith(starts[index], starts[index + 1], replacement)
  const caret = TextSelection.near(tr.doc.resolve(Math.min(starts[index] + 1, tr.doc.content.size)))
  return tr.setSelection(caret)
}

/**
 * Moves the list item that holds the caret one place within its list. Returns null when there is no
 * list item or it already is first / last.
 */
export function moveListItem(state: EditorState, dir: -1 | 1): Transaction | null {
  const { $from } = state.selection
  let depth = -1
  for (let d = $from.depth; d > 0; d--) {
    const name = $from.node(d).type.name
    if (name === 'listItem' || name === 'taskItem') {
      depth = d
      break
    }
  }
  if (depth < 1) return null
  const list = $from.node(depth - 1)
  const index = $from.index(depth - 1)
  const nextIndex = index + dir
  if (nextIndex < 0 || nextIndex >= list.childCount) return null
  const itemStart = $from.before(depth)
  const itemEnd = $from.after(depth)
  const item = list.child(index)
  const neighbour = list.child(nextIndex)
  const tr = state.tr
  let newStart: number
  if (dir < 0) {
    newStart = itemStart - neighbour.nodeSize
    tr.delete(itemStart, itemEnd)
    tr.insert(newStart, item)
  } else {
    newStart = itemStart + neighbour.nodeSize
    tr.insert(itemEnd + neighbour.nodeSize, item)
    tr.delete(itemStart, itemEnd)
  }
  const sel = state.selection
  const delta = newStart - itemStart
  if (sel.from >= itemStart && sel.to <= itemEnd) {
    tr.setSelection(TextSelection.create(tr.doc, sel.anchor + delta, sel.head + delta))
  }
  return tr.scrollIntoView()
}

/** True when the caret is in a list that has only this one item (so the list itself should move). */
export function inSingleItemList(state: EditorState): boolean {
  const { $from } = state.selection
  for (let d = $from.depth; d > 0; d--) {
    const name = $from.node(d).type.name
    if (name === 'listItem' || name === 'taskItem') return d >= 1 && $from.node(d - 1).childCount === 1
  }
  return false
}
