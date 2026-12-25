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
  code?: boolean
  /** Link URL (`link` mark); validated by renderers before emitting href. */
  href?: string
  /** Highlight colour (`highlight` mark); empty string uses the default highlight colour. */
  highlight?: string
  /** Set on a note link: the id of the linked note. `text` is that note's title. */
  noteLink?: string
  /** The linked note no longer exists (text is "(silinmiş not)"). */
  missing?: boolean
  /** The run is a sub-page row (`subpage` node): printed as the title with "→", plain text in Markdown/DOCX. */
  row?: boolean
}

export type Block =
  | { type: 'heading'; level: number; runs: Run[] }
  | { type: 'paragraph'; runs: Run[] }
  | { type: 'code'; text: string; language?: string }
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
  /** Set in date grouping, where notes from several sources share one list. */
  sourceTitle?: string
  blocks: Block[]
  /** Note id (target of in-document note links). */
  id?: string
  /** Nesting level in the note tree (0 = top level); drives the heading size. */
  depth?: number
  /** Tree number ("1", "1.2"); absent when numbering is off or the title carries its own number. */
  number?: string
}

export interface ExportSection {
  /** Empty for a shelf without sources (the document title already names it). */
  heading: string
  notes: ExportNote[]
  /** Sections nested below this one (the "Vurgular" part of a book). */
  sub?: ExportSection[]
  /** Short label for the table of contents when `heading` is long. */
  tocLabel?: string
  /** Full formatted citation of a source section (shown under the title of a single-note export). */
  citation?: string
  /** Source sections may be empty; the renderers show an empty-state line. */
}

export interface ExportDocument {
  title: string
  dateLabel: string
  sections: ExportSection[]
  /** Formatted citations, sorted alphabetically (Turkish collation). */
  bibliography: string[]
  /** Same entries as `bibliography`, with escaped HTML and `<i>` italics from `formatCitation`. */
  bibliographyHtml?: string[]
}

/* ------------------------------- inputs --------------------------------------- */

export type NoteLike = Pick<
  Note,
  'title' | 'kind' | 'content' | 'plainText' | 'pageStart' | 'pageEnd' | 'createdAt'
> &
  Partial<Pick<Note, 'id' | 'parentId' | 'position' | 'pdfAnchor'>>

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
  /** Titles of linked notes by id; an id missing here is a deleted note. Absent = fall back to the link label. */
  linkTitles?: ReadonlyMap<string, string>
}

export interface ExportOptions {
  style: CitationStyle
  grouping: 'source' | 'date'
  includePages: boolean
  /** Add tree numbers to note titles (default true). Titles that already start with a number never get one. */
  numbering?: boolean
  /** Filled by buildDocument from ExportInput.linkTitles. */
  linkTitles?: ReadonlyMap<string, string>
}

/* --------------------------------- content ------------------------------------ */

const KIND_LABELS: Record<NoteKind, string> = {
  quote: 'Alıntı',
  thought: '',
  summary: 'Özet',
  free: '',
}

export interface ConvertOptions {
  includePages: boolean
  /** See ExportInput.linkTitles. */
  linkTitles?: ReadonlyMap<string, string>
}

interface JsonNode {
  type?: unknown
  text?: unknown
  attrs?: Record<string, unknown>
  marks?: { type?: unknown; attrs?: Record<string, unknown> }[]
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
  'subpage',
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
function inline(nodes: JsonNode[], opts: ConvertOptions, inherited: Omit<Run, 'text'> = {}): Run[] {
  const runs: Run[] = []
  for (const node of nodes) {
    if (node.type === 'hardBreak') {
      runs.push({ text: '\n' })
      continue
    }
    if (node.type === 'noteLink') {
      const id = typeof node.attrs?.noteId === 'string' ? node.attrs.noteId : ''
      const label = typeof node.attrs?.label === 'string' ? node.attrs.label : ''
      const title = opts.linkTitles ? opts.linkTitles.get(id) : label
      if (title === undefined) runs.push({ text: '(silinmiş not)', italic: true, missing: true })
      else if (title.trim()) runs.push({ text: title, italic: true, noteLink: id })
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
        else if (m.type === 'code') flags.code = true
        else if (m.type === 'link' && typeof m.attrs?.href === 'string' && m.attrs.href.trim()) flags.href = m.attrs.href.trim()
        else if (m.type === 'highlight') flags.highlight = typeof m.attrs?.color === 'string' ? m.attrs.color.trim() : ''
      }
      runs.push({ text: node.text, ...flags })
      continue
    }
    runs.push(...inline(childNodes(node), opts, inherited))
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

function cellLeafBlocks(node: JsonNode): JsonNode[] {
  const kids = childNodes(node)
  if (kids.some((k) => (typeof k.type === 'string' && BLOCK_TYPES.has(k.type)) || k.type === 'listItem' || k.type === 'taskItem')) {
    return kids.flatMap(cellLeafBlocks)
  }
  return [node]
}

function tableOf(node: JsonNode, opts: ConvertOptions): Block[] {
  const rows: { header: boolean; cells: Run[][] }[] = []
  for (const row of childNodes(node)) {
    const cellNodes = childNodes(row)
    const cells = cellNodes.map((cell) => {
      // A cell holds paragraphs (or nested lists/quotes); flatten leaf blocks, separated by line breaks.
      const runs: Run[] = []
      for (const para of childNodes(cell).flatMap(cellLeafBlocks)) {
        const r = inline(childNodes(para), opts)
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
      return paragraphOf(inline(childNodes(node), opts))
    case 'heading': {
      const raw = Number(node.attrs?.level)
      const level = Math.min(6, (Number.isFinite(raw) && raw >= 1 ? Math.min(6, raw) : 1) + 2)
      const runs = inline(childNodes(node), opts)
      return runs.length > 0 ? [{ type: 'heading', level, runs }] : []
    }
    case 'blockquote': {
      const blocks = convertChildren(childNodes(node), opts)
      return blocks.length > 0 ? [{ type: 'quote', blocks }] : []
    }
    case 'pageQuote': {
      const runs = inline(childNodes(node), opts)
      const page = node.attrs?.page
      if (opts.includePages && typeof page === 'number' && page > 0) runs.push({ text: ` (s. ${page})` })
      return runs.length > 0 ? [{ type: 'quote', blocks: [{ type: 'paragraph', runs }] }] : []
    }
    case 'bulletList':
    case 'taskList':
      return listOf(node, false, opts)
    case 'orderedList':
      return listOf(node, true, opts)
    case 'codeBlock': {
      const text = textOf(node)
      const language = typeof node.attrs?.language === 'string' ? node.attrs.language.trim() : ''
      return text ? [{ type: 'code', text, ...(language ? { language } : {}) }] : []
    }
    case 'horizontalRule':
      return []
    case 'table':
      return tableOf(node, opts)
    case 'subpage': {
      const id = typeof node.attrs?.noteId === 'string' ? node.attrs.noteId : ''
      const title = opts.linkTitles?.get(id)
      if (!opts.linkTitles || !id) return []
      if (title === undefined) return [{ type: 'paragraph', runs: [{ text: '(silinmiş sayfa)', italic: true, missing: true }] }]
      return title.trim() ? [{ type: 'paragraph', runs: [{ text: title, noteLink: id, row: true }] }] : []
    }
    case 'drawing': {
      const strokes = sanitizeStrokes(node.attrs?.strokes)
      return strokes.length > 0 ? [{ type: 'drawing', strokes, height: clampHeight(node.attrs?.height) }] : []
    }
    default: {
      // Unknown node: recurse when it wraps block content, otherwise keep its text.
      const kids = childNodes(node)
      if (kids.some((k) => typeof k.type === 'string' && BLOCK_TYPES.has(k.type))) return convertChildren(kids, opts)
      return paragraphOf(inline([node], opts))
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

/** Bibliography sort key: ignores leading quotation marks and puts single-author entries before multi-author ones. */
const bibSortKey = (s: string) => s.replace(/^[^\p{L}\p{N}]+/u, '').replace(/\./g, ' ')
const bibCompare = (a: { text: string }, b: { text: string }) => bibSortKey(a.text).localeCompare(bibSortKey(b.text), 'tr')
const escapeBibHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')

export function formatDateTr(d: Date): string {
  return new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' }).format(d)
}

export function pageRange(start?: number | null, end?: number | null): string | undefined {
  if (start == null && end == null) return undefined
  if (start != null && end != null && end !== start) return `s. ${start}–${end}`
  return `s. ${start ?? end}`
}

/** Notes ordered by page (pageless last), then creation date. */
/** What ordering and numbering need from a note. */
export type Orderable = Pick<NoteLike, 'createdAt' | 'pageStart' | 'id' | 'parentId' | 'position'>

export function sortNotes<T extends Orderable>(notes: T[]): T[] {
  return [...notes].sort((a, b) => {
    const pa = a.pageStart ?? Number.POSITIVE_INFINITY
    const pb = b.pageStart ?? Number.POSITIVE_INFINITY
    if (pa !== pb) return pa < pb ? -1 : 1
    return a.createdAt - b.createdAt
  })
}

/** True when a title already starts with its own number ("1. Bölüm", "2.3 Alt başlık", "I. Kısım"). */
export function hasOwnNumber(title: string): boolean {
  const m = /^\s*(\d+(?:\.\d+)*|[IVXLC]+)([.)]?)\s/.exec(title)
  if (!m) return false
  // A bare four-digit number ("1856 Islahat Fermanı") is a year, not a chapter number.
  return !(/^\d{4,}$/.test(m[1]) && m[2] === '')
}

interface Placed<T> {
  note: T
  depth: number
  /** Tree number among the placed notes ("1", "1.2"). */
  number: string
}

/**
 * Orders notes as a tree: roots (notes whose parent is not in the list) by page, children by position.
 * Notes without ids form a flat list. Cycles never loop; stranded notes are appended as roots.
 */
export function placeTree<T extends Orderable>(notes: T[]): Placed<T>[] {
  const ids = new Set(notes.map((n) => n.id).filter((id): id is string => !!id))
  const kids = new Map<string, T[]>()
  const roots: T[] = []
  for (const n of notes) {
    if (n.parentId && n.parentId !== n.id && ids.has(n.parentId)) {
      const list = kids.get(n.parentId)
      if (list) list.push(n)
      else kids.set(n.parentId, [n])
    } else roots.push(n)
  }
  const byPosition = (a: T, b: T) => (a.position ?? a.createdAt) - (b.position ?? b.createdAt) || a.createdAt - b.createdAt
  const out: Placed<T>[] = []
  const seen = new Set<T>()
  const walk = (list: T[], depth: number, prefix: string) => {
    list.forEach((n, i) => {
      if (seen.has(n)) return
      seen.add(n)
      const number = prefix ? `${prefix}.${i + 1}` : `${i + 1}`
      out.push({ note: n, depth, number })
      walk([...(n.id ? (kids.get(n.id) ?? []) : [])].sort(byPosition), depth + 1, number)
    })
  }
  walk(sortNotes(roots), 0, '')
  const stranded = notes.filter((n) => !seen.has(n))
  if (stranded.length > 0) walk(sortNotes(stranded), 0, '')
  return out
}

interface PlaceExtra {
  depth?: number
  number?: string
  sourceTitle?: string
}

function toExportNote(n: NoteLike, opts: ExportOptions, extra: PlaceExtra = {}): ExportNote {
  const title = n.title.trim()
  return {
    id: n.id,
    title,
    kindLabel: KIND_LABELS[n.kind],
    pages: opts.includePages ? pageRange(n.pageStart, n.pageEnd) : undefined,
    sourceTitle: extra.sourceTitle,
    blocks: noteBlocks(n.content, n.plainText, { includePages: opts.includePages, linkTitles: opts.linkTitles }),
    depth: extra.depth ?? 0,
    number: opts.numbering !== false && extra.number && !hasOwnNumber(title) ? extra.number : undefined,
  }
}

function monthLabel(ms: number): string {
  return new Intl.DateTimeFormat('tr-TR', { month: 'long', year: 'numeric' }).format(new Date(ms))
}

/** A highlight (PDF selection) that is not nested under another exported note. */
const isLooseHighlight = (n: NoteLike, ids: Set<string>) => !!n.pdfAnchor && !(n.parentId && ids.has(n.parentId))

/**
 * Notes of one source or shelf group as tree sections: topic notes with their sub-notes (numbered),
 * then a "Vurgular" subsection with the highlights in page order.
 */
function treeSection(heading: string, notes: NoteLike[], opts: ExportOptions, tocLabel?: string, citation?: string): ExportSection {
  const ids = new Set(notes.map((n) => n.id).filter((id): id is string => !!id))
  const highlights = notes.filter((n) => isLooseHighlight(n, ids))
  const topics = notes.filter((n) => !isLooseHighlight(n, ids))
  const placed = placeTree(topics)
  // When any title carries its own number, the top notes stay unnumbered (their children's numbers hang off them).
  const topNumbered = !placed.some((p) => hasOwnNumber(p.note.title.trim()))
  const section: ExportSection = {
    heading,
    tocLabel,
    citation,
    notes: placed.map((p) => toExportNote(p.note, opts, { depth: p.depth, number: p.depth === 0 && !topNumbered ? undefined : p.number })),
  }
  if (highlights.length > 0) {
    section.sub = [
      {
        heading: 'Vurgular',
        notes: sortNotes(highlights).map((n) => toExportNote(n, opts, { depth: 1 })),
      },
    ]
  }
  return section
}

/** Section heading of a source: "Title — Author (year)"; missing parts are left out (never "t.y."). */
export function sourceHeading(s: ExportSourceInput): string {
  const c = s.citable
  const authors = (c.authors ?? []).map((a) => a.trim()).filter(Boolean).join(', ')
  const who = [authors, c.year ? `(${c.year})` : ''].filter(Boolean).join(' ')
  return [s.title.trim(), who].filter(Boolean).join(' — ')
}

/** Builds the format-neutral document. Sections: one per source (by source) or one per month (by date). */
export function buildDocument(input: ExportInput, opts: ExportOptions): ExportDocument {
  const withLinks: ExportOptions = { ...opts, linkTitles: input.linkTitles }
  const citations = input.sources.map((s) => {
    const c = formatCitation(s.citable, opts.style)
    const text = c.text.trim()
    return text ? { text, html: c.html.trim() } : { text: s.title, html: escapeBibHtml(s.title) }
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
      section.notes.push(toExportNote(note, withLinks, { sourceTitle }))
    }
  } else {
    input.sources.forEach((s, i) => {
      sections.push(treeSection(sourceHeading(s), s.notes, withLinks, s.title, citations[i].text))
    })
    if (input.looseNotes.length > 0) {
      sections.push(treeSection(input.sources.length > 0 ? 'Genel notlar' : '', input.looseNotes, withLinks))
    }
  }

  const sortedBib = [...citations].sort(bibCompare)
  return {
    title: input.title,
    dateLabel: formatDateTr(input.exportedAt),
    sections,
    bibliography: sortedBib.map((c) => c.text),
    bibliographyHtml: sortedBib.map((c) => c.html),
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
