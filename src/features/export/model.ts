/**
 * Pure export model: note content (TipTap/ProseMirror JSON) -> format-neutral blocks,
 * and sources/notes -> an export document. No I/O, no Dexie, no docx: fully unit-testable.
 */
import { formatCitation, type CitableSource, type CitationStyle } from '../citation'
import type { Note, NoteKind } from '../../data'
import { clampHeight, sanitizeStrokes, type StoredStroke } from '../editor/drawing'

/* ------------------------------- document model ------------------------------ */

export interface Run {
  text: string
  bold?: boolean
  italic?: boolean
  underline?: boolean
  strike?: boolean
}

export type Block =
  | { type: 'heading'; level: number; runs: Run[] }
  | { type: 'paragraph'; runs: Run[] }
  | { type: 'list'; ordered: boolean; start: number; items: Block[][] }
  | { type: 'quote'; blocks: Block[] }
  /** Rows of cells; each cell is the inline content of that table cell. header marks a row of header cells. */
  | { type: 'table'; rows: { header: boolean; cells: Run[][] }[] }
  /** Handwriting; strokes live in the 1000-wide logical space of editor/drawing. */
  | { type: 'drawing'; strokes: StoredStroke[]; height: number }

export interface ExportNote {
  title: string
  kindLabel: string
  /** "s. 12–14", only when page numbers are included. */
  pages?: string
  /** Only when tags are included. */
  tags: string[]
  /** Set in date grouping, where notes from several sources share one list. */
  sourceTitle?: string
  blocks: Block[]
}

export interface ExportSection {
  heading: string
  notes: ExportNote[]
  /** Source sections may be empty; the renderers show an empty-state line. */
}

export interface ExportDocument {
  title: string
  dateLabel: string
  sections: ExportSection[]
  /** Formatted citations, sorted alphabetically (Turkish collation). */
  bibliography: string[]
}

/* ------------------------------- inputs --------------------------------------- */

export type NoteLike = Pick<
  Note,
  'title' | 'kind' | 'content' | 'plainText' | 'pageStart' | 'pageEnd' | 'createdAt' | 'tags'
>

export interface ExportSourceInput {
  id: string
  title: string
  citable: CitableSource
  notes: NoteLike[]
}

export interface ExportInput {
  title: string
  exportedAt: Date
  sources: ExportSourceInput[]
  /** Notes of a shelf that belong to no source. */
  looseNotes: NoteLike[]
}

export interface ExportOptions {
  style: CitationStyle
  grouping: 'source' | 'date'
  includePages: boolean
  includeTags: boolean
}

/* --------------------------------- content ------------------------------------ */

const KIND_LABELS: Record<NoteKind, string> = {
  quote: 'Alıntı',
  thought: 'Düşünce',
  summary: 'Özet',
  free: 'Serbest',
}

export interface ConvertOptions {
  includePages: boolean
}

interface JsonNode {
  type?: unknown
  text?: unknown
  attrs?: Record<string, unknown>
  marks?: { type?: unknown }[]
  content?: unknown[]
}

const BLOCK_TYPES = new Set([
  'paragraph',
  'heading',
  'blockquote',
  'pageQuote',
  'bulletList',
  'orderedList',
  'taskList',
  'codeBlock',
  'horizontalRule',
  'table',
])

const isNode = (v: unknown): v is JsonNode => !!v && typeof v === 'object' && !Array.isArray(v)

const childNodes = (n: JsonNode): JsonNode[] => (Array.isArray(n.content) ? n.content.filter(isNode) : [])

/** Plain text of a node subtree; block children are separated by a space. */
function textOf(node: JsonNode): string {
  if (typeof node.text === 'string') return node.text
  return childNodes(node).map(textOf).join(node.type === 'codeBlock' ? '' : ' ')
}

function plainLines(text: string): Block[] {
  return text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line) => ({ type: 'paragraph', runs: [{ text: line }] }))
}

/** Inline content -> runs, carrying bold/italic/underline/strike marks. Unknown inline nodes keep their text. */
function inline(nodes: JsonNode[], inherited: Omit<Run, 'text'> = {}): Run[] {
  const runs: Run[] = []
  for (const node of nodes) {
    if (node.type === 'hardBreak') {
      runs.push({ text: '\n' })
      continue
    }
    if (typeof node.text === 'string') {
      if (node.text === '') continue
      const flags: Omit<Run, 'text'> = { ...inherited }
      for (const m of node.marks ?? []) {
        if (m.type === 'bold') flags.bold = true
        else if (m.type === 'italic') flags.italic = true
        else if (m.type === 'underline') flags.underline = true
        else if (m.type === 'strike') flags.strike = true
      }
      runs.push({ text: node.text, ...flags })
      continue
    }
    runs.push(...inline(childNodes(node), inherited))
  }
  return runs
}

function paragraphOf(runs: Run[]): Block[] {
  return runs.length > 0 ? [{ type: 'paragraph', runs }] : []
}

function listOf(node: JsonNode, ordered: boolean, opts: ConvertOptions): Block[] {
  const items: Block[][] = []
  for (const item of childNodes(node)) {
    const blocks = convertChildren(childNodes(item), opts)
    if (blocks.length === 0) continue
    if (item.type === 'taskItem' && blocks[0].type === 'paragraph') {
      const mark = item.attrs?.checked ? '☑ ' : '☐ '
      blocks[0] = { type: 'paragraph', runs: [{ text: mark }, ...blocks[0].runs] }
    }
    items.push(blocks)
  }
  if (items.length === 0) return []
  const start = Number(node.attrs?.start)
  return [{ type: 'list', ordered, start: Number.isFinite(start) && start > 0 ? start : 1, items }]
}

function tableOf(node: JsonNode): Block[] {
  const rows: { header: boolean; cells: Run[][] }[] = []
  for (const row of childNodes(node)) {
    const cellNodes = childNodes(row)
    const cells = cellNodes.map((cell) => {
      // A cell holds paragraphs; flatten them into one run list, separated by line breaks.
      const runs: Run[] = []
      for (const para of childNodes(cell)) {
        const r = inline(childNodes(para))
        if (r.length === 0) continue
        if (runs.length > 0) runs.push({ text: '\n' })
        runs.push(...r)
      }
      return runs
    })
    if (cells.every((c) => c.length === 0)) continue
    rows.push({ header: cellNodes.length > 0 && cellNodes.every((c) => c.type === 'tableHeader'), cells })
  }
  return rows.length > 0 ? [{ type: 'table', rows }] : []
}

/** One-line text of a table row for formats without tables: non-empty cells joined by " | ". */
export function tableRowText(cells: Run[][]): string {
  return cells
    .map((c) => c.map((r) => (r.text === '\n' ? ' ' : r.text)).join(''))
    .filter((t) => t.trim() !== '')
    .join(' | ')
}

function nodeBlocks(node: JsonNode, opts: ConvertOptions): Block[] {
  switch (node.type) {
    case 'paragraph':
      return paragraphOf(inline(childNodes(node)))
    case 'heading': {
      const raw = Number(node.attrs?.level)
      const level = Math.min(6, (Number.isFinite(raw) && raw >= 1 ? Math.min(6, raw) : 1) + 2)
      const runs = inline(childNodes(node))
      return runs.length > 0 ? [{ type: 'heading', level, runs }] : []
    }
    case 'blockquote': {
      const blocks = convertChildren(childNodes(node), opts)
      return blocks.length > 0 ? [{ type: 'quote', blocks }] : []
    }
    case 'pageQuote': {
      const runs = inline(childNodes(node))
      const page = node.attrs?.page
      if (opts.includePages && typeof page === 'number' && page > 0) runs.push({ text: ` (s. ${page})` })
      return runs.length > 0 ? [{ type: 'quote', blocks: [{ type: 'paragraph', runs }] }] : []
    }
    case 'bulletList':
    case 'taskList':
      return listOf(node, false, opts)
    case 'orderedList':
      return listOf(node, true, opts)
    case 'codeBlock':
      return plainLines(textOf(node))
    case 'horizontalRule':
      return []
    case 'table':
      return tableOf(node)
    case 'drawing': {
      const strokes = sanitizeStrokes(node.attrs?.strokes)
      return strokes.length > 0 ? [{ type: 'drawing', strokes, height: clampHeight(node.attrs?.height) }] : []
    }
    default: {
      // Unknown node: recurse when it wraps block content, otherwise keep its text.
      const kids = childNodes(node)
      if (kids.some((k) => typeof k.type === 'string' && BLOCK_TYPES.has(k.type))) return convertChildren(kids, opts)
      return paragraphOf(inline([node]))
    }
  }
}

function convertChildren(nodes: JsonNode[], opts: ConvertOptions): Block[] {
  return nodes.flatMap((n) => nodeBlocks(n, opts))
}

/** TipTap doc (or legacy `{type:'plain'}`) -> blocks. Empty content gives []. */
export function contentToBlocks(content: unknown, opts: ConvertOptions): Block[] {
  if (!isNode(content)) return []
  if (content.type === 'plain') return typeof content.text === 'string' ? plainLines(content.text) : []
  return convertChildren(childNodes(content), opts)
}

/** Blocks for a note body, falling back to its plain text when the content yields nothing. */
export function noteBlocks(content: unknown, plainText: string, opts: ConvertOptions): Block[] {
  const blocks = contentToBlocks(content, opts)
  return blocks.length > 0 ? blocks : plainLines(plainText)
}

/* --------------------------------- document ----------------------------------- */

const trCompare = (a: string, b: string) => a.localeCompare(b, 'tr')

export function formatDateTr(d: Date): string {
  return new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' }).format(d)
}

export function pageRange(start?: number | null, end?: number | null): string | undefined {
  if (start == null && end == null) return undefined
  if (start != null && end != null && end !== start) return `s. ${start}–${end}`
  return `s. ${start ?? end}`
}

/** Notes ordered by page (pageless last), then creation date. */
export function sortNotes<T extends NoteLike>(notes: T[]): T[] {
  return [...notes].sort((a, b) => {
    const pa = a.pageStart ?? Number.POSITIVE_INFINITY
    const pb = b.pageStart ?? Number.POSITIVE_INFINITY
    if (pa !== pb) return pa < pb ? -1 : 1
    return a.createdAt - b.createdAt
  })
}

function toExportNote(n: NoteLike, opts: ExportOptions, sourceTitle?: string): ExportNote {
  return {
    title: n.title.trim(),
    kindLabel: KIND_LABELS[n.kind],
    pages: opts.includePages ? pageRange(n.pageStart, n.pageEnd) : undefined,
    tags: opts.includeTags ? [...n.tags] : [],
    sourceTitle,
    blocks: noteBlocks(n.content, n.plainText, { includePages: opts.includePages }),
  }
}

function monthLabel(ms: number): string {
  return new Intl.DateTimeFormat('tr-TR', { month: 'long', year: 'numeric' }).format(new Date(ms))
}

/** Builds the format-neutral document. Sections: one per source (by source) or one per month (by date). */
export function buildDocument(input: ExportInput, opts: ExportOptions): ExportDocument {
  const citations = input.sources.map((s) => {
    const text = formatCitation(s.citable, opts.style).text.trim()
    return text || s.title
  })

  const sections: ExportSection[] = []
  if (opts.grouping === 'date') {
    const all = [
      ...input.sources.flatMap((s) => s.notes.map((n) => ({ note: n, sourceTitle: s.title }))),
      ...input.looseNotes.map((n) => ({ note: n, sourceTitle: undefined })),
    ].sort((a, b) => a.note.createdAt - b.note.createdAt)
    const byMonth = new Map<string, ExportSection>()
    for (const { note, sourceTitle } of all) {
      const d = new Date(note.createdAt)
      const key = `${d.getFullYear()}-${d.getMonth()}`
      let section = byMonth.get(key)
      if (!section) {
        section = { heading: monthLabel(note.createdAt), notes: [] }
        byMonth.set(key, section)
        sections.push(section)
      }
      section.notes.push(toExportNote(note, opts, sourceTitle))
    }
  } else {
    input.sources.forEach((s, i) => {
      sections.push({
        heading: citations[i],
        notes: sortNotes(s.notes).map((n) => toExportNote(n, opts)),
      })
    })
    if (input.looseNotes.length > 0) {
      sections.push({
        heading: 'Kaynaksız notlar',
        notes: sortNotes(input.looseNotes).map((n) => toExportNote(n, opts)),
      })
    }
  }

  return {
    title: input.title,
    dateLabel: formatDateTr(input.exportedAt),
    sections,
    bibliography: [...citations].sort(trCompare),
  }
}

/** Safe download name: keeps letters (incl. Turkish), digits, spaces and a few punctuation marks. */
export function exportFileName(title: string, ext: 'docx' | 'md' | 'pdf'): string {
  const base = title
    .replace(/[^\p{L}\p{N}\s._()-]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80)
    .trim()
  return `${base || 'akademik-not'}.${ext}`
}
