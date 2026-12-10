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
}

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
}
