import { db as defaultDb } from '../../data/db'
import type { AkademikNotDB } from '../../data/db'
import { extractLinkedNoteIds } from '../../data/noteLinks'
import type { CoverRecord, Note, PdfFile } from '../../data/types'
import {
  BACKUP_APP,
  BACKUP_JSON_FORMAT_VERSION,
  BackupValidationError,
  blobToBase64,
  decodeBackup,
  parseBackupText,
  type BackupCounts,
  type BackupCover,
  type BackupPdfFile,
  type DecodedBackup,
} from './format'
import { planMerge, type MergeResult } from './mergePlan'
import { emptyReport, mergeReports, repairReferences, type ReferenceReport } from './references'
import { readZipBackup, writeZipBackup, type BackupSnapshot, type ProgressFn } from './zipBackup'

export const DB_VERSION = 2

export interface ExportOptions {
  /** Include the binary files (PDFs and cover images). Name kept for compatibility. */
  includePdfs: boolean
  /** 'zip' (default, format v3, scales to large libraries) or 'json' (format v2: one JSON file, base64 blobs). */
  format?: 'zip' | 'json'
  /** `done`/`total` are per phase; `phase` is new and optional (older callers can ignore it). */
  onProgress?: ProgressFn
  now?: number
}

export interface ExportResult {
  blob: Blob
  counts: BackupCounts
  exportedAt: number
  format: 'zip' | 'json'
}

const PDF_MIME = 'application/pdf'
const COVER_MIME = 'image/jpeg'
/** Blob bytes / rows per database write batch (restore & merge). */
const BATCH_BYTES = 48 * 1024 * 1024
const BATCH_ROWS = 12

/** Old backups carry no `linkedNoteIds`: derive them from the content. */
function withLinks(n: Note): Note {
  if (n.linkedNoteIds) return n
  const ids = extractLinkedNoteIds(n.content)
  return ids.length ? { ...n, linkedNoteIds: ids } : n
}

function allTables(db: AkademikNotDB) {
  return [db.sources, db.notes, db.collections, db.pdfFiles, db.pdfPageTexts, db.covers, db.deletions, db.concepts, db.readingSessions, db.pdfInk]
}

async function readSnapshot(db: AkademikNotDB): Promise<BackupSnapshot> {
  // One read transaction for a consistent view. Blobs are handles here, not byte copies.
  return db.transaction('r', allTables(db), async () => ({
    sources: await db.sources.toArray(),
    notes: await db.notes.toArray(),
    collections: await db.collections.toArray(),
    pdfFiles: await db.pdfFiles.toArray(),
    pdfPageTexts: await db.pdfPageTexts.toArray(),
    covers: await db.covers.toArray(),
    deletions: await db.deletions.toArray(),
    concepts: await db.concepts.toArray(),
    readingSessions: await db.readingSessions.toArray(),
    pdfInk: await db.pdfInk.toArray(),
  }))
}

function countsOf(snap: BackupSnapshot): BackupCounts {
  return {
    sources: snap.sources.length,
    notes: snap.notes.length,
    collections: snap.collections.length,
    pdfFiles: snap.pdfFiles.length,
    pdfPageTexts: snap.pdfPageTexts.length,
    covers: snap.covers.length,
    deletions: snap.deletions.length,
    concepts: snap.concepts.length,
    readingSessions: snap.readingSessions.length,
    pdfInk: snap.pdfInk.length,
  }
}

/**
 * Builds a fresh backup file (never cached). Default is the ZIP format (see zipBackup.ts); the JSON
 * variant is a single string-assembled file and is used for lightweight safety snapshots.
 */
export async function createBackup(opts: ExportOptions, db: AkademikNotDB = defaultDb): Promise<ExportResult> {
  const exportedAt = opts.now ?? Date.now()
  const format = opts.format ?? 'zip'
  opts.onProgress?.(0, 1, 'prepare')
  const snap = await readSnapshot(db)
  const counts = countsOf(snap)

  if (format === 'zip') {
    const blob = await writeZipBackup(snap, {
      includeFiles: opts.includePdfs,
      exportedAt,
      dbVersion: DB_VERSION,
      counts,
      onProgress: opts.onProgress,
    })
    return { blob, counts, exportedAt, format }
  }

  const total = snap.pdfFiles.length + snap.covers.length + 1
  let done = 0
  opts.onProgress?.(0, total, 'data')
  const parts: string[] = []
  parts.push(
    `{"app":${JSON.stringify(BACKUP_APP)},"formatVersion":${BACKUP_JSON_FORMAT_VERSION},"exportedAt":${exportedAt},"dbVersion":${DB_VERSION},"includesPdfs":${opts.includePdfs},"counts":${JSON.stringify(counts)},"data":{`,
  )
  parts.push(`"sources":${JSON.stringify(snap.sources)},"notes":${JSON.stringify(snap.notes)},"collections":${JSON.stringify(snap.collections)},"pdfFiles":[`)
  for (let i = 0; i < snap.pdfFiles.length; i++) {
    const f: PdfFile = snap.pdfFiles[i]
    const { blob, ...meta } = f
    const rec: BackupPdfFile = { ...meta, mimeType: blob?.type || PDF_MIME }
    if (opts.includePdfs && blob) rec.blobBase64 = await blobToBase64(blob)
    parts.push((i ? ',' : '') + JSON.stringify(rec))
    opts.onProgress?.(++done, total, 'pdf')
    // Let the UI breathe between large files.
    await new Promise((r) => setTimeout(r, 0))
  }
  parts.push(`],"pdfPageTexts":${JSON.stringify(snap.pdfPageTexts)},"covers":[`)
  for (let i = 0; i < snap.covers.length; i++) {
    const c: CoverRecord = snap.covers[i]
    const rec: BackupCover = { sourceId: c.sourceId, updatedAt: c.updatedAt, mimeType: c.blob?.type || COVER_MIME }
    if (opts.includePdfs && c.blob) rec.blobBase64 = await blobToBase64(c.blob)
    parts.push((i ? ',' : '') + JSON.stringify(rec))
    opts.onProgress?.(++done, total, 'cover')
  }
  parts.push(`],"deletions":${JSON.stringify(snap.deletions)},"concepts":${JSON.stringify(snap.concepts)},"readingSessions":${JSON.stringify(snap.readingSessions)},"pdfInk":${JSON.stringify(snap.pdfInk)}}}`)
  opts.onProgress?.(total, total, 'finish')
  return { blob: new Blob(parts, { type: 'application/json' }), counts, exportedAt, format }
}

/** Lightweight safety copy (JSON, no PDFs/covers) of the current data, e.g. before a restore. */
export function createSnapshot(db: AkademikNotDB = defaultDb): Promise<ExportResult> {
  return createBackup({ includePdfs: false, format: 'json' }, db)
}

/* --------------------------------- reading -------------------------------- */

export type BackupContainer = 'zip' | 'json' | 'unknown'

/** Detects the container from magic bytes: `PK\x03\x04` = ZIP, `{` (after optional BOM/whitespace) = JSON. */
export async function detectBackupContainer(file: Blob): Promise<BackupContainer> {
  const head = new Uint8Array(await file.slice(0, 64).arrayBuffer())
  if (head.length >= 4 && head[0] === 0x50 && head[1] === 0x4b && head[2] === 0x03 && head[3] === 0x04) return 'zip'
  let i = 0
  if (head[0] === 0xef && head[1] === 0xbb && head[2] === 0xbf) i = 3
  while (i < head.length && (head[i] === 0x20 || head[i] === 0x0a || head[i] === 0x0d || head[i] === 0x09)) i++
  return head[i] === 0x7b ? 'json' : 'unknown'
}

/**
 * Reads any supported backup (ZIP v3, JSON v1/v2) into a DecodedBackup ready for restore/merge.
 * ZIP: blobs are slices of `file` (no memory copy) and are CRC-verified. JSON: whole file is parsed in
 * memory (fine for PDF-less files; huge old JSON backups with PDFs can still exhaust memory).
 */
export async function readBackupFile(
  file: Blob,
  opts: { verifyFiles?: boolean; onProgress?: ProgressFn } = {},
): Promise<DecodedBackup> {
  const kind = await detectBackupContainer(file)
  if (kind === 'zip') return readZipBackup(file, opts)
  if (kind === 'json') return decodeBackup(parseBackupText(await file.text()))
  throw new BackupValidationError(['Bu dosya bir Şerh (Akademik Not) yedeği değil (.zip veya .json bekleniyordu).'])
}

/* ---------------------------------- writing ------------------------------- */

/** Splits rows with blobs into write batches bounded by bytes and row count. */
function batches<T extends { blob: Blob }>(rows: T[]): T[][] {
  const out: T[][] = []
  let cur: T[] = []
  let bytes = 0
  for (const r of rows) {
    if (cur.length && (cur.length >= BATCH_ROWS || bytes + r.blob.size > BATCH_BYTES)) {
      out.push(cur)
      cur = []
      bytes = 0
    }
    cur.push(r)
    bytes += r.blob.size
  }
  if (cur.length) out.push(cur)
  return out
}

type BlobTable<T extends { blob: Blob }> = { bulkAdd(rows: T[]): Promise<unknown>; bulkPut(rows: T[]): Promise<unknown> }

async function writeBlobRows<T extends { blob: Blob }>(
  table: BlobTable<T>,
  rows: T[],
  mode: 'add' | 'put',
  progress: { done: number; total: number },
  onProgress: ProgressFn | undefined,
  phase: 'pdf' | 'cover',
) {
  for (const b of batches(rows)) {
    if (mode === 'add') await table.bulkAdd(b)
    else await table.bulkPut(b)
    progress.done += b.length
    onProgress?.(progress.done, progress.total, phase)
  }
}

export interface RestoreOptions {
  onProgress?: ProgressFn
}

export interface RestoreReport {
  counts: BackupCounts
  repairs: ReferenceReport
}

/**
 * Replace ALL data. Everything happens in ONE rw transaction (clear, then add): any failure
 * (quota, unreadable file slice, bad record) aborts and rolls back, so the old data stays intact.
 * Large blobs are written in bounded batches (<= 48 MB / 12 files) inside that same transaction, so
 * the all-or-nothing guarantee holds without a staging table (a staging table would need a schema
 * change and would still write every blob twice). Only Dexie promises are awaited inside it.
 *
 * Dangling references are repaired (see references.ts) and reported. PDFs/covers in the file without a
 * blob keep the local blob when the same id exists locally; otherwise the record is not imported.
 */
export async function restoreBackupWithReport(
  data: DecodedBackup,
  db: AkademikNotDB = defaultDb,
  opts: RestoreOptions = {},
): Promise<RestoreReport> {
  const imported: BackupCounts = { ...data.counts }
  let repairs = emptyReport()
  await db.transaction('rw', allTables(db), async () => {
    const localPdfs = new Map<string, PdfFile>()
    if (data.pdfFiles.some((p) => !p.blob)) {
      for (const p of await db.pdfFiles.toArray()) localPdfs.set(p.id, p)
    }
    const localCovers = new Map<string, CoverRecord>()
    if (data.covers.some((c) => !c.blob)) {
      for (const c of await db.covers.toArray()) localCovers.set(c.sourceId, c)
    }
    const pdfs: PdfFile[] = []
    for (const p of data.pdfFiles) {
      if (p.blob) pdfs.push({ ...p, blob: p.blob })
      else {
        const local = localPdfs.get(p.id)
        if (local) pdfs.push({ ...p, blob: local.blob })
      }
    }
    const covers: CoverRecord[] = []
    for (const c of data.covers) {
      if (c.blob) covers.push({ ...c, blob: c.blob })
      else {
        const local = localCovers.get(c.sourceId)
        if (local) covers.push({ sourceId: c.sourceId, updatedAt: c.updatedAt, blob: local.blob })
      }
    }
    const fixed = repairReferences(
      { sources: data.sources, notes: data.notes, collections: data.collections, pdfPageTexts: data.pdfPageTexts, covers },
      {
        sourceIds: new Set(data.sources.map((s) => s.id)),
        collectionIds: new Set(data.collections.map((c) => c.id)),
        pdfFileIds: new Set(pdfs.map((p) => p.id)),
      },
    )
    repairs = fixed.report
    imported.sources = fixed.sources.length
    imported.pdfFiles = pdfs.length
    imported.pdfPageTexts = fixed.pdfPageTexts.length
    imported.covers = fixed.covers.length

    await Promise.all(allTables(db).map((t) => t.clear()))
    await db.sources.bulkAdd(fixed.sources)
    await db.notes.bulkAdd(fixed.notes.map(withLinks))
    await db.concepts.bulkAdd(data.concepts)
    await db.readingSessions.bulkAdd(data.readingSessions)
    await db.pdfInk.bulkAdd(data.pdfInk)
    await db.collections.bulkAdd(fixed.collections)
    await db.deletions.bulkAdd(data.deletions)
    for (let i = 0; i < fixed.pdfPageTexts.length; i += 2000) await db.pdfPageTexts.bulkAdd(fixed.pdfPageTexts.slice(i, i + 2000))
    const progress = { done: 0, total: pdfs.length }
    await writeBlobRows(db.pdfFiles, pdfs, 'add', progress, opts.onProgress, 'pdf')
    await writeBlobRows(db.covers, fixed.covers, 'add', { done: 0, total: fixed.covers.length }, opts.onProgress, 'cover')
  })
  return { counts: imported, repairs }
}

/** Backward-compatible wrapper: returns only the imported counts. */
export async function restoreBackup(data: DecodedBackup, db: AkademikNotDB = defaultDb, opts: RestoreOptions = {}): Promise<BackupCounts> {
  return (await restoreBackupWithReport(data, db, opts)).counts
}

/**
 * Merge by id in one rw transaction (all-or-nothing, blobs written in bounded batches). See planMerge
 * for rules (tombstones apply in both directions). Incoming records are repaired against the FINAL set
 * of ids (local + incoming), so e.g. a note may keep a link to a local source the file does not contain.
 */
export async function mergeBackup(data: DecodedBackup, db: AkademikNotDB = defaultDb, opts: RestoreOptions = {}): Promise<MergeResult> {
  return db.transaction('rw', allTables(db), async () => {
    const [sources, notes, collectionIds, pdfFileIds, pdfPageTextIds, covers, deletions, concepts, readingSessions, pdfInk] = await Promise.all([
      db.sources.toCollection().toArray(),
      db.notes.toCollection().toArray(),
      db.collections.toCollection().primaryKeys(),
      db.pdfFiles.toCollection().primaryKeys(),
      db.pdfPageTexts.toCollection().primaryKeys(),
      db.covers.toCollection().toArray(),
      db.deletions.toCollection().toArray(),
      db.concepts.toCollection().toArray(),
      db.readingSessions.toCollection().toArray(),
      db.pdfInk.toCollection().toArray(),
    ])
    const plan = planMerge(
      {
        sources: sources.map((s) => ({ id: s.id, updatedAt: s.updatedAt, pdfFileId: s.pdfFileId })),
        notes: notes.map((n) => ({ id: n.id, updatedAt: n.updatedAt, sourceId: n.sourceId })),
        collectionIds,
        pdfFileIds,
        pdfPageTextIds,
        covers: covers.map((c) => ({ sourceId: c.sourceId, updatedAt: c.updatedAt })),
        deletions,
        concepts: concepts.map((c) => ({ tag: c.tag, updatedAt: c.updatedAt })),
        readingSessions: readingSessions.map((r) => ({ id: r.id, updatedAt: r.endedAt })),
        pdfInk: pdfInk.map((r) => ({ id: r.id, updatedAt: r.updatedAt })),
      },
      data,
    )

    // Final id sets after the plan is applied, used to repair what we are about to write.
    const goneSources = new Set(plan.sourcesDelete)
    const goneCollections = new Set(plan.collectionsDelete)
    const gonePdfs = new Set(plan.pdfFilesDelete)
    const finalSourceIds = new Set([...sources.map((s) => s.id).filter((id) => !goneSources.has(id)), ...plan.sourcesPut.map((s) => s.id)])
    const finalCollectionIds = new Set([...collectionIds.filter((id) => !goneCollections.has(id)), ...plan.collectionsAdd.map((c) => c.id)])
    const finalPdfIds = new Set([...pdfFileIds.filter((id) => !gonePdfs.has(id)), ...plan.pdfFilesAdd.map((p) => p.id)])
    const fixed = repairReferences(
      { sources: plan.sourcesPut, notes: plan.notesPut, collections: plan.collectionsAdd, pdfPageTexts: plan.pdfPageTextsAdd, covers: plan.coversPut },
      { sourceIds: finalSourceIds, collectionIds: finalCollectionIds, pdfFileIds: finalPdfIds },
    )
    // Notes already counted by planMerge as `danglingFixed`; do not double count them.
    const repairs = mergeReports(emptyReport(), { ...fixed.report, notesSourceCleared: 0 })

    // A backup without files never takes the PDF away from a book, and a later full one connects it again.
    const localPdfOf = new Map(sources.map((s) => [s.id, s.pdfFileId]))
    const sourcesPut = fixed.sources.map((s) => {
      const own = s.pdfFileId ? undefined : localPdfOf.get(s.id)
      return own && finalPdfIds.has(own) ? { ...s, pdfFileId: own } : s
    })
    const putIds = new Set(sourcesPut.map((s) => s.id))
    const relink = data.sources.filter(
      (s) => s.pdfFileId && finalPdfIds.has(s.pdfFileId) && !putIds.has(s.id) && finalSourceIds.has(s.id) && !localPdfOf.get(s.id),
    )

    // Removals first (tombstoned locally), then additions.
    if (plan.pdfFilesDelete.length) {
      await db.pdfPageTexts.where('fileId').anyOf(plan.pdfFilesDelete).delete()
      await db.pdfInk.where('fileId').anyOf(plan.pdfFilesDelete).delete()
      await db.pdfFiles.bulkDelete(plan.pdfFilesDelete)
    }
    await db.covers.bulkDelete(plan.coversDelete)
    await db.sources.bulkDelete(plan.sourcesDelete)
    await db.notes.bulkDelete(plan.notesDelete)
    for (const id of plan.notesDetach) await db.notes.update(id, { sourceId: null })
    if (plan.collectionsDelete.length) {
      const strip = (ids: string[]) => ids.filter((c) => !goneCollections.has(c))
      await db.collections.bulkDelete(plan.collectionsDelete)
      await db.notes
        .where('collectionIds')
        .anyOf(plan.collectionsDelete)
        .modify((n) => {
          n.collectionIds = strip(n.collectionIds)
        })
      await db.sources
        .where('collectionIds')
        .anyOf(plan.collectionsDelete)
        .modify((s) => {
          s.collectionIds = strip(s.collectionIds)
        })
    }
    await db.sources.bulkPut(sourcesPut)
    for (const s of relink) await db.sources.update(s.id, { pdfFileId: s.pdfFileId })
    await db.notes.bulkPut(fixed.notes.map(withLinks))
    await db.concepts.bulkPut(plan.conceptsPut)
    await db.readingSessions.bulkPut(plan.readingSessionsPut)
    await db.pdfInk.bulkPut(plan.pdfInkPut)
    await db.collections.bulkAdd(fixed.collections)
    for (let i = 0; i < fixed.pdfPageTexts.length; i += 2000) await db.pdfPageTexts.bulkAdd(fixed.pdfPageTexts.slice(i, i + 2000))
    await db.deletions.bulkPut(plan.deletionsPut)
    const pdfRows = plan.pdfFilesAdd.map((p) => ({ ...p, blob: p.blob }))
    await writeBlobRows(db.pdfFiles, pdfRows, 'add', { done: 0, total: pdfRows.length }, opts.onProgress, 'pdf')
    const coverRows = fixed.covers.map((c) => ({ sourceId: c.sourceId, updatedAt: c.updatedAt, blob: c.blob }))
    await writeBlobRows(db.covers, coverRows, 'put', { done: 0, total: coverRows.length }, opts.onProgress, 'cover')
    return { ...plan.result, repairs }
  })
}
