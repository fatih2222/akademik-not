import type { Collection, Concept, CoverRecord, Deletion, Note, PdfFile, PdfInk, PdfPageText, ReadingSession, Source } from '../../data/types'
import { NOTE_KINDS, READING_STATUSES, SOURCE_TYPES } from '../../data/types'

export const BACKUP_APP = 'akademik-not'
/** Current format: v3 = ZIP container. v1/v2 = single JSON file (still importable; v2 is still written for snapshots). */
export const BACKUP_FORMAT_VERSION = 3
/** Format version written into JSON files (snapshots / legacy export). */
export const BACKUP_JSON_FORMAT_VERSION = 2
/** Oldest format we can still import (v1 has no covers/deletions). */
export const BACKUP_MIN_FORMAT_VERSION = 1

/** A PdfFile record as stored in the backup file. `blobBase64` is absent when exported without PDFs. */
export interface BackupPdfFile {
  id: string
  name: string
  size: number
  pageCount?: number
  createdAt: number
  mimeType: string
  blobBase64?: string
  /** v3 (ZIP): path of the file inside the archive; absent when exported without files. */
  path?: string
}

/** A cover record as stored in the backup file. `blobBase64` is absent when exported without files. */
export interface BackupCover {
  sourceId: string
  updatedAt: number
  mimeType: string
  blobBase64?: string
  /** v3 (ZIP): path of the image inside the archive. */
  path?: string
}

export interface BackupCounts {
  sources: number
  notes: number
  collections: number
  pdfFiles: number
  pdfPageTexts: number
  covers: number
  deletions: number
  /** v3 data model; absent in older files. */
  concepts?: number
  /** v4 data model; absent in older files. */
  readingSessions?: number
  /** v6 data model (pen ink on PDF pages); absent in older files. */
  pdfInk?: number
}

export interface BackupData {
  sources: Source[]
  notes: Note[]
  collections: Collection[]
  pdfFiles: BackupPdfFile[]
  pdfPageTexts: PdfPageText[]
  /** v2; absent in v1 files. */
  covers?: BackupCover[]
  deletions?: Deletion[]
  /** Concept pages (tag definitions); absent in older files. */
  concepts?: Concept[]
  /** v4: reading sessions; absent in older files. */
  readingSessions?: ReadingSession[]
  /** v6: pen ink on PDF pages; absent in older files. */
  pdfInk?: PdfInk[]
}

export interface BackupFile {
  app: typeof BACKUP_APP
  formatVersion: number
  exportedAt: number
  dbVersion: number
  includesPdfs: boolean
  counts: BackupCounts
  data: BackupData
}

/** A backup after validation with PDF blobs decoded. pdfFiles without a blob carry `blob: undefined`. */
export type DecodedPdfFile = Omit<PdfFile, 'blob'> & { blob?: Blob }
export type DecodedCover = Omit<CoverRecord, 'blob'> & { blob?: Blob }
export interface DecodedBackup {
  exportedAt: number
  dbVersion: number
  counts: BackupCounts
  sources: Source[]
  notes: Note[]
  collections: Collection[]
  pdfFiles: DecodedPdfFile[]
  pdfPageTexts: PdfPageText[]
  covers: DecodedCover[]
  deletions: Deletion[]
  concepts: Concept[]
  readingSessions: ReadingSession[]
  pdfInk: PdfInk[]
  /** Format version of the file this was decoded from. */
  formatVersion: number
  /** Whether the source file was a ZIP (blobs are slices of the original file) or JSON. */
  container?: 'zip' | 'json'
}

/* --------------------------------- base64 --------------------------------- */

// Multiple of 3 so each chunk encodes without padding (except the last).
const ENC_CHUNK = 3 * 0x2000
// Multiple of 4 so each chunk decodes independently.
const DEC_CHUNK = 4 * 0x2000

export function bytesToBase64(bytes: Uint8Array): string {
  const parts: string[] = []
  for (let i = 0; i < bytes.length; i += ENC_CHUNK) {
    const slice = bytes.subarray(i, Math.min(i + ENC_CHUNK, bytes.length))
    let bin = ''
    for (let j = 0; j < slice.length; j++) bin += String.fromCharCode(slice[j])
    parts.push(btoa(bin))
  }
  return parts.join('')
}

export function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const clean = b64.replace(/\s+/g, '')
  const padding = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0
  const outLen = Math.floor((clean.length * 3) / 4) - padding
  const out = new Uint8Array(outLen)
  let pos = 0
  for (let i = 0; i < clean.length; i += DEC_CHUNK) {
    const bin = atob(clean.slice(i, i + DEC_CHUNK))
    for (let j = 0; j < bin.length; j++) out[pos++] = bin.charCodeAt(j)
  }
  return out
}

export async function blobToBase64(blob: Blob): Promise<string> {
  return bytesToBase64(new Uint8Array(await blob.arrayBuffer()))
}

export function base64ToBlob(b64: string, mimeType: string): Blob {
  return new Blob([base64ToBytes(b64)], { type: mimeType })
}

/* -------------------------------- filename -------------------------------- */

export function backupFileName(date = new Date(), ext: 'zip' | 'json' = 'zip', prefix = 'akademik-not-yedek'): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${prefix}-${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}-${p(date.getHours())}${p(date.getMinutes())}.${ext}`
}

/* ------------------------------- validation ------------------------------- */

export class BackupValidationError extends Error {
  readonly problems: string[]
  constructor(problems: string[]) {
    super(`Yedek dosyası geçersiz:\n- ${problems.join('\n- ')}`)
    this.name = 'BackupValidationError'
    this.problems = problems
  }
}

const MAX_PROBLEMS = 15
const BASE64_RE = /^[A-Za-z0-9+/\s]*={0,2}\s*$/

type Rec = Record<string, unknown>
const isObj = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v)
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const isStr = (v: unknown): v is string => typeof v === 'string'
const isStrArr = (v: unknown): v is string[] => Array.isArray(v) && v.every(isStr)

class Problems {
  list: string[] = []
  total = 0
  add(msg: string) {
    this.total++
    if (this.list.length < MAX_PROBLEMS) this.list.push(msg)
  }
  result(): string[] {
    const out = [...this.list]
    if (this.total > this.list.length) out.push(`… ve ${this.total - this.list.length} sorun daha`)
    return out
  }
}

function checkAnchor(v: unknown): boolean {
  if (!isObj(v)) return false
  if (!isNum(v.page) || !isStr(v.selectedText) || !isStr(v.color)) return false
  if (!Array.isArray(v.rects)) return false
  return v.rects.every((r) => isObj(r) && isNum(r.x) && isNum(r.y) && isNum(r.w) && isNum(r.h))
}

function checkSource(r: Rec, bad: (m: string) => void) {
  if (!isStr(r.id) || !r.id) bad('id eksik veya geçersiz')
  if (!isStr(r.type) || !(SOURCE_TYPES as string[]).includes(r.type)) bad('type geçersiz')
  if (!isStr(r.title)) bad('title metin olmalı')
  if (!isStrArr(r.authors)) bad('authors metin listesi olmalı')
  if (!isStrArr(r.tags)) bad('tags metin listesi olmalı')
  if (!isStrArr(r.collectionIds)) bad('collectionIds metin listesi olmalı')
  if (r.year !== undefined && !isNum(r.year)) bad('year sayı olmalı')
  if (r.publisher !== undefined && !isStr(r.publisher)) bad('publisher metin olmalı')
  if (r.isbn !== undefined && !isStr(r.isbn)) bad('isbn metin olmalı')
  if (r.pdfFileId !== undefined && !isStr(r.pdfFileId)) bad('pdfFileId metin olmalı')
  if (!isNum(r.createdAt)) bad('createdAt sayı olmalı')
  if (!isNum(r.updatedAt)) bad('updatedAt sayı olmalı')
  // v2 optional fields
  if (r.status !== undefined && (!isStr(r.status) || !(READING_STATUSES as string[]).includes(r.status))) bad('status geçersiz')
  for (const k of ['currentPage', 'progressAt', 'totalPages', 'startedAt', 'finishedAt', 'rating', 'accessedAt', 'originalYear'])
    if (r[k] !== undefined && !isNum(r[k])) bad(`${k} sayı olmalı`)
  for (const k of ['coverColor', 'subtitle', 'edition', 'city', 'language', 'journal', 'volume', 'issue', 'pages', 'doi', 'url'])
    if (r[k] !== undefined && !isStr(r[k])) bad(`${k} metin olmalı`)
  for (const k of ['translators', 'editors']) if (r[k] !== undefined && !isStrArr(r[k])) bad(`${k} metin listesi olmalı`)
  for (const k of ['favorite', 'hasCover']) if (r[k] !== undefined && typeof r[k] !== 'boolean') bad(`${k} true/false olmalı`)
  if (r.deletedAt !== undefined && r.deletedAt !== null && !isNum(r.deletedAt)) bad('deletedAt sayı veya null olmalı')
}

function checkNote(r: Rec, bad: (m: string) => void) {
  if (!isStr(r.id) || !r.id) bad('id eksik veya geçersiz')
  if (r.sourceId !== null && !isStr(r.sourceId)) bad('sourceId metin veya null olmalı')
  if (!isStr(r.kind) || !(NOTE_KINDS as string[]).includes(r.kind)) bad('kind geçersiz')
  if (!isStr(r.title)) bad('title metin olmalı')
  if (!isStr(r.plainText)) bad('plainText metin olmalı')
  if (r.pageStart !== undefined && !isNum(r.pageStart)) bad('pageStart sayı olmalı')
  if (r.pageEnd !== undefined && !isNum(r.pageEnd)) bad('pageEnd sayı olmalı')
  if (!isStrArr(r.tags)) bad('tags metin listesi olmalı')
  if (!isStrArr(r.collectionIds)) bad('collectionIds metin listesi olmalı')
  if (r.linkedNoteIds !== undefined && !isStrArr(r.linkedNoteIds)) bad('linkedNoteIds metin listesi olmalı')
  if (r.pdfAnchor !== undefined && !checkAnchor(r.pdfAnchor)) bad('pdfAnchor geçersiz')
  if (!isNum(r.createdAt)) bad('createdAt sayı olmalı')
  if (!isNum(r.updatedAt)) bad('updatedAt sayı olmalı')
  if (r.pinned !== undefined && typeof r.pinned !== 'boolean') bad('pinned true/false olmalı')
  if (r.deletedAt !== undefined && r.deletedAt !== null && !isNum(r.deletedAt)) bad('deletedAt sayı veya null olmalı')
  if (r.parentId !== undefined && r.parentId !== null && !isStr(r.parentId)) bad('parentId metin veya null olmalı')
  if (r.position !== undefined && !isNum(r.position)) bad('position sayı olmalı')
  for (const k of ['trashedWithSourceId', 'detachedFromSourceId', 'trashedWithParentId'])
    if (r[k] !== undefined && !isStr(r[k])) bad(`${k} metin olmalı`)
}

function checkCollection(r: Rec, bad: (m: string) => void) {
  if (!isStr(r.id) || !r.id) bad('id eksik veya geçersiz')
  if (!isStr(r.name)) bad('name metin olmalı')
  if (!isStr(r.color)) bad('color metin olmalı')
  if (r.parentId !== null && !isStr(r.parentId)) bad('parentId metin veya null olmalı')
  if (!isNum(r.createdAt)) bad('createdAt sayı olmalı')
}

function checkPdfFile(r: Rec, bad: (m: string) => void) {
  if (!isStr(r.id) || !r.id) bad('id eksik veya geçersiz')
  if (!isStr(r.name)) bad('name metin olmalı')
  if (!isNum(r.size)) bad('size sayı olmalı')
  if (r.pageCount !== undefined && !isNum(r.pageCount)) bad('pageCount sayı olmalı')
  if (!isNum(r.createdAt)) bad('createdAt sayı olmalı')
  if (!isStr(r.mimeType)) bad('mimeType metin olmalı')
  if (r.path !== undefined && !isStr(r.path)) bad('path metin olmalı')
  if (r.blobBase64 !== undefined && (!isStr(r.blobBase64) || !BASE64_RE.test(r.blobBase64)))
    bad('blobBase64 geçerli base64 olmalı')
}

function checkPageText(r: Rec, bad: (m: string) => void) {
  if (!isStr(r.id) || !r.id) bad('id eksik veya geçersiz')
  if (!isStr(r.fileId)) bad('fileId metin olmalı')
  if (!isNum(r.page)) bad('page sayı olmalı')
  if (!isStr(r.text)) bad('text metin olmalı')
}

function checkCover(r: Rec, bad: (m: string) => void) {
  if (!isStr(r.sourceId) || !r.sourceId) bad('sourceId eksik veya geçersiz')
  if (!isNum(r.updatedAt)) bad('updatedAt sayı olmalı')
  if (!isStr(r.mimeType)) bad('mimeType metin olmalı')
  if (r.path !== undefined && !isStr(r.path)) bad('path metin olmalı')
  if (r.blobBase64 !== undefined && (!isStr(r.blobBase64) || !BASE64_RE.test(r.blobBase64)))
    bad('blobBase64 geçerli base64 olmalı')
}

function checkDeletion(r: Rec, bad: (m: string) => void) {
  if (!isStr(r.id) || !r.id) bad('id eksik veya geçersiz')
  if (r.table !== 'notes' && r.table !== 'sources' && r.table !== 'collections') bad('table geçersiz')
  if (!isStr(r.recordId)) bad('recordId metin olmalı')
  if (!isNum(r.deletedAt)) bad('deletedAt sayı olmalı')
}

function checkConcept(r: Rec, bad: (m: string) => void) {
  if (!isStr(r.tag) || !r.tag) bad('tag eksik veya geçersiz')
  if (!isStr(r.description)) bad('description metin olmalı')
  if (!isNum(r.updatedAt)) bad('updatedAt sayı olmalı')
}

function checkReadingSession(r: Rec, bad: (m: string) => void) {
  if (!isStr(r.id) || !r.id) bad('id eksik veya geçersiz')
  if (!isStr(r.sourceId)) bad('sourceId metin olmalı')
  if (!isNum(r.startedAt)) bad('startedAt sayı olmalı')
  if (!isNum(r.endedAt)) bad('endedAt sayı olmalı')
  if (!isNum(r.durationMs)) bad('durationMs sayı olmalı')
}

function checkInkStroke(s: unknown): boolean {
  if (!isObj(s)) return false
  if (s.tool !== 'pen' && s.tool !== 'highlighter') return false
  if (!isStr(s.color) || !isNum(s.width)) return false
  return Array.isArray(s.points) && s.points.every(isNum)
}

function checkPdfInk(r: Rec, bad: (m: string) => void) {
  if (!isStr(r.id) || !r.id) bad('id eksik veya geçersiz')
  if (!isStr(r.fileId)) bad('fileId metin olmalı')
  if (!isNum(r.page)) bad('page sayı olmalı')
  if (!isNum(r.updatedAt)) bad('updatedAt sayı olmalı')
  if (!Array.isArray(r.strokes) || !r.strokes.every(checkInkStroke)) bad('strokes geçersiz')
}

const TABLES: {
  key: keyof BackupData
  label: string
  check: (r: Rec, bad: (m: string) => void) => void
  /** Missing array is allowed (v1 files). */
  optional?: boolean
  idKey?: string
}[] = [
  { key: 'sources', label: 'Kaynak', check: checkSource },
  { key: 'notes', label: 'Not', check: checkNote },
  { key: 'collections', label: 'Raf', check: checkCollection },
  { key: 'pdfFiles', label: 'PDF dosyası', check: checkPdfFile },
  { key: 'pdfPageTexts', label: 'PDF sayfa metni', check: checkPageText },
  { key: 'covers', label: 'Kapak', check: checkCover, optional: true, idKey: 'sourceId' },
  { key: 'deletions', label: 'Silinme kaydı', check: checkDeletion, optional: true },
  { key: 'concepts', label: 'Kavram', check: checkConcept, optional: true, idKey: 'tag' },
  { key: 'readingSessions', label: 'Okuma oturumu', check: checkReadingSession, optional: true },
  { key: 'pdfInk', label: 'PDF kalem çizimi', check: checkPdfInk, optional: true },
]

/**
 * Strictly validates an already-parsed JSON value. Throws BackupValidationError listing
 * all problems found (capped), otherwise returns it typed as BackupFile.
 */
export function validateBackup(raw: unknown): BackupFile {
  if (!isObj(raw)) throw new BackupValidationError(['Dosya bir yedek nesnesi değil.'])
  const problems = new Problems()
  if (raw.app !== BACKUP_APP)
    throw new BackupValidationError(['Bu dosya Şerh (Akademik Not) yedeği değil (app alanı uyuşmuyor).'])
  const fv = raw.formatVersion
  if (typeof fv !== 'number' || !Number.isInteger(fv) || fv < BACKUP_MIN_FORMAT_VERSION || fv > BACKUP_FORMAT_VERSION) {
    const v = raw.formatVersion
    throw new BackupValidationError([
      typeof v === 'number' && v > BACKUP_FORMAT_VERSION
        ? `Yedek daha yeni bir sürümle oluşturulmuş (format ${v}). Uygulamayı güncelleyin.`
        : `Desteklenmeyen yedek format sürümü: ${String(v)}.`,
    ])
  }
  if (!isNum(raw.exportedAt)) problems.add('exportedAt sayı olmalı')
  if (!isNum(raw.dbVersion)) problems.add('dbVersion sayı olmalı')
  if (!isObj(raw.data)) {
    problems.add('data alanı eksik')
    throw new BackupValidationError(problems.result())
  }
  const data = raw.data
  for (const t of TABLES) {
    const arr = data[t.key]
    if (arr === undefined && t.optional) continue
    if (!Array.isArray(arr)) {
      problems.add(`data.${t.key} bir liste olmalı`)
      continue
    }
    const seen = new Set<string>()
    arr.forEach((item, i) => {
      if (!isObj(item)) {
        problems.add(`${t.label} #${i + 1}: nesne olmalı`)
        return
      }
      const idv = item[t.idKey ?? 'id']
      const label = `${t.label} #${i + 1}${isStr(idv) ? ` (${idv.slice(0, 8)})` : ''}`
      t.check(item, (m) => problems.add(`${label}: ${m}`))
      if (isStr(idv)) {
        if (seen.has(idv)) problems.add(`${label}: yinelenen id`)
        seen.add(idv)
      }
    })
  }
  const list = problems.result()
  if (list.length) throw new BackupValidationError(list)
  return raw as unknown as BackupFile
}

/** Parses JSON text then validates. Throws BackupValidationError with Turkish messages. */
export function parseBackupText(text: string): BackupFile {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new BackupValidationError(['Dosya geçerli bir JSON değil (bozuk veya eksik indirilmiş olabilir).'])
  }
  return validateBackup(raw)
}

/** Decodes PDF blobs. Must be done before opening DB transactions (async work would break them). */
export function decodeBackup(file: BackupFile): DecodedBackup {
  const d = file.data
  const covers = d.covers ?? []
  const deletions = d.deletions ?? []
  const concepts = d.concepts ?? []
  const readingSessions = d.readingSessions ?? []
  const pdfInk = d.pdfInk ?? []
  return {
    container: 'json',
    formatVersion: file.formatVersion,
    exportedAt: file.exportedAt,
    dbVersion: file.dbVersion,
    counts: {
      sources: d.sources.length,
      notes: d.notes.length,
      collections: d.collections.length,
      pdfFiles: d.pdfFiles.length,
      pdfPageTexts: d.pdfPageTexts.length,
      covers: covers.length,
      deletions: deletions.length,
      concepts: concepts.length,
      readingSessions: readingSessions.length,
      pdfInk: pdfInk.length,
    },
    sources: d.sources,
    notes: d.notes,
    collections: d.collections,
    pdfFiles: d.pdfFiles.map((p) => {
      const { blobBase64, mimeType, ...meta } = p
      return blobBase64 !== undefined ? { ...meta, blob: base64ToBlob(blobBase64, mimeType) } : { ...meta }
    }),
    pdfPageTexts: d.pdfPageTexts,
    covers: covers.map((c) => {
      const { blobBase64, mimeType, ...meta } = c
      return blobBase64 !== undefined ? { ...meta, blob: base64ToBlob(blobBase64, mimeType) } : { ...meta }
    }),
    deletions,
    concepts,
    readingSessions,
    pdfInk,
  }
}

