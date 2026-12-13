export type SourceType = 'book' | 'pdf' | 'article' | 'other'

export interface Source {
  id: string
  type: SourceType
  title: string
  authors: string[]
  year?: number
  publisher?: string
  isbn?: string
  tags: string[]
  collectionIds: string[]
  /** Set for type === 'pdf'. References PdfFile.id */
  pdfFileId?: string
  createdAt: number
  updatedAt: number

  /* ---- library (v2) ---- */
  /** Missing status is treated as 'to-read' (see sourceStatus()). */
  status?: ReadingStatus
  currentPage?: number
  /** When the page progress last changed (reading streak); metadata edits do not touch it. */
  progressAt?: number
  totalPages?: number
  startedAt?: number
  finishedAt?: number
  /** 1..5 */
  rating?: number
  favorite?: boolean
  /** CSS color; use sourceCoverColor(source) to always get one. */
  coverColor?: string
  /** Optional chapter list (start page of each chapter). */
  chapters?: { title: string; startPage: number }[]
  /** True when a row exists in the `covers` table. */
  hasCover?: boolean

  /* ---- bibliographic (v2, for citations) ---- */
  subtitle?: string
  translators?: string[]
  editors?: string[]
  edition?: string
  city?: string
  language?: string
  /** Journal / periodical name (articles). */
  journal?: string
  volume?: string
  issue?: string
  /** Page range of an article, e.g. "12-34". */
  pages?: string
  doi?: string
  url?: string
  accessedAt?: number
  originalYear?: number

  /** Trash (v2): set when soft-deleted. null/undefined = alive. */
  deletedAt?: number | null
}

export type ReadingStatus = 'to-read' | 'reading' | 'finished' | 'abandoned'

export const READING_STATUS_LABELS: Record<ReadingStatus, string> = {
  'to-read': 'Okunacak',
  reading: 'Okunuyor',
  finished: 'Bitti',
  abandoned: 'Yarım bırakıldı',
}

export const READING_STATUSES: ReadingStatus[] = ['to-read', 'reading', 'finished', 'abandoned']

export type NoteKind = 'quote' | 'thought' | 'summary' | 'free'

export const NOTE_KIND_LABELS: Record<NoteKind, string> = {
  quote: 'Alıntı',
  thought: 'Düşünce',
  summary: 'Özet',
  free: 'Serbest',
}

export const NOTE_KINDS: NoteKind[] = ['quote', 'thought', 'summary', 'free']

export const SOURCE_TYPE_LABELS: Record<SourceType, string> = {
  book: 'Kitap',
  pdf: 'PDF',
  article: 'Makale',
  other: 'Diğer',
}

export const SOURCE_TYPES: SourceType[] = ['book', 'pdf', 'article', 'other']

export interface PdfRect {
  x: number
  y: number
  w: number
  h: number
}

export interface PdfAnchor {
  /** 1-based page number */
  page: number
  /** Normalized 0..1 relative to the page width/height */
  rects: PdfRect[]
  selectedText: string
  color: string
}

export interface Note {
  id: string
  sourceId: string | null
  kind: NoteKind
  title: string
  /** Editor JSON document, owned by the editor feature. May be null for new notes. */
  content: unknown
  /** Plain text version of content, used for search */
  plainText: string
  pageStart?: number
  pageEnd?: number
  tags: string[]
  collectionIds: string[]
  pdfAnchor?: PdfAnchor
  createdAt: number
  updatedAt: number
  /** v3: ids of notes this note links to (derived from `content`, multiEntry-indexed for backlinks). */
  linkedNoteIds?: string[]
  /** v2 */
  pinned?: boolean
  /** Trash (v2): set when soft-deleted. null/undefined = alive. */
  deletedAt?: number | null
  /** Set when the note was trashed together with this source (restored with it). */
  trashedWithSourceId?: string
  /** Set when the note was detached (sourceId -> null) because this source was trashed; restoring the source relinks. */
  detachedFromSourceId?: string
  /** v5 page tree: the note this note is nested under (Notion-like sub-pages). null/undefined = top level. */
  parentId?: string | null
  /** v5: sort key among siblings (defaults to createdAt). */
  position?: number
  /** Set when the note was trashed because this ancestor page was trashed (restored with it). */
  trashedWithParentId?: string
}

export interface Collection {
  id: string
  name: string
  color: string
  parentId: string | null
  createdAt: number
}

export interface PdfFile {
  id: string
  name: string
  size: number
  blob: Blob
  pageCount?: number
  createdAt: number
}

export interface PdfPageText {
  /** `${fileId}:${page}` */
  id: string
  fileId: string
  /** 1-based */
  page: number
  text: string
  /** True when `text` was recognised from the page image (scanned PDF), not read from a text layer. */
  ocr?: boolean
  /** Word boxes of an OCR'd page (fractions of the page, 0..1), used to build a selectable text layer. */
  ocrWords?: OcrWord[]
}

/** One recognised word: text plus its box as fractions of the page width/height. */
export interface OcrWord {
  t: string
  x: number
  y: number
  w: number
  h: number
}

/** Cover image blob, kept out of `sources` so lists stay light. */
export interface CoverRecord {
  sourceId: string
  blob: Blob
  updatedAt: number
}

/** v3: concept page of a tag (short definition). Primary key is the tag string. */
export interface Concept {
  tag: string
  description: string
  updatedAt: number
}

export type DeletionTable = 'notes' | 'sources' | 'collections'

/** Tombstone for a PERMANENTLY deleted record (propagated by backup merge). */
export interface Deletion {
  /** `${table}:${recordId}` */
  id: string
  table: DeletionTable
  recordId: string
  deletedAt: number
}

/** v4: one reading session of a source (timer on the book/PDF page). */
export interface ReadingSession {
  id: string
  sourceId: string
  startedAt: number
  endedAt: number
  /** Active reading time in ms (pauses excluded). */
  durationMs: number
  fromPage?: number
  toPage?: number
}


/** v6: pen ink on one PDF page. Points are flat x,y pairs in page-normalised coordinates (0..1). */
export type PdfInkTool = 'pen' | 'highlighter'
export interface InkStroke {
  tool: PdfInkTool
  /** Color NAME (resolved to a CSS variable at render time). */
  color: string
  /** Width as a fraction of the page width. */
  width: number
  /** Flat [x, y, x, y, ...] normalised to the unrotated page. */
  points: number[]
}
export interface PdfInk {
  /** `${fileId}:${page}` */
  id: string
  fileId: string
  page: number
  strokes: InkStroke[]
  updatedAt: number
}
