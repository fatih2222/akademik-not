import { db as defaultDb } from '../../data/db'
import type { AkademikNotDB } from '../../data/db'
import type { CoverRecord, PdfFile } from '../../data/types'
import {
  BACKUP_APP,
  BACKUP_FORMAT_VERSION,
  blobToBase64,
  type BackupCounts,
  type BackupCover,
  type BackupPdfFile,
  type DecodedBackup,
} from './format'
import { planMerge, type MergeResult } from './mergePlan'

export const DB_VERSION = 2

export interface ExportOptions {
  /** Include the binary files (PDFs and cover images). Name kept for compatibility. */
  includePdfs: boolean
  onProgress?: (done: number, total: number) => void
  now?: number
}

export interface ExportResult {
  blob: Blob
  counts: BackupCounts
  exportedAt: number
}

const PDF_MIME = 'application/pdf'
const COVER_MIME = 'image/jpeg'

function allTables(db: AkademikNotDB) {
  return [db.sources, db.notes, db.collections, db.pdfFiles, db.pdfPageTexts, db.covers, db.deletions]
}

/**
 * Builds the backup file as a Blob. JSON is assembled from per-record string parts so a
 * single giant string (all PDFs concatenated) is never required.
 */
export async function createBackup(opts: ExportOptions, db: AkademikNotDB = defaultDb): Promise<ExportResult> {
  const exportedAt = opts.now ?? Date.now()
  // Snapshot all tables in one read transaction for consistency.
  const snap = await db.transaction('r', allTables(db), async () => ({
    sources: await db.sources.toArray(),
    notes: await db.notes.toArray(),
    collections: await db.collections.toArray(),
    pdfFiles: await db.pdfFiles.toArray(),
    pdfPageTexts: await db.pdfPageTexts.toArray(),
    covers: await db.covers.toArray(),
    deletions: await db.deletions.toArray(),
  }))
  const counts: BackupCounts = {
    sources: snap.sources.length,
    notes: snap.notes.length,
    collections: snap.collections.length,
    pdfFiles: snap.pdfFiles.length,
    pdfPageTexts: snap.pdfPageTexts.length,
    covers: snap.covers.length,
    deletions: snap.deletions.length,
  }
  const total = snap.pdfFiles.length + snap.covers.length + 1
  let done = 0
  opts.onProgress?.(0, total)

  const parts: string[] = []
  parts.push(
    `{"app":${JSON.stringify(BACKUP_APP)},"formatVersion":${BACKUP_FORMAT_VERSION},"exportedAt":${exportedAt},"dbVersion":${DB_VERSION},"includesPdfs":${opts.includePdfs},"counts":${JSON.stringify(counts)},"data":{`,
  )
  parts.push(`"sources":${JSON.stringify(snap.sources)},"notes":${JSON.stringify(snap.notes)},"collections":${JSON.stringify(snap.collections)},"pdfFiles":[`)
  for (let i = 0; i < snap.pdfFiles.length; i++) {
    const f: PdfFile = snap.pdfFiles[i]
    const { blob, ...meta } = f
    const rec: BackupPdfFile = { ...meta, mimeType: blob?.type || PDF_MIME }
    if (opts.includePdfs && blob) rec.blobBase64 = await blobToBase64(blob)
    parts.push((i ? ',' : '') + JSON.stringify(rec))
    done++
    opts.onProgress?.(done, total)
    // Let the UI breathe between large files.
    await new Promise((r) => setTimeout(r, 0))
  }
  parts.push(`],"pdfPageTexts":${JSON.stringify(snap.pdfPageTexts)},"covers":[`)
  for (let i = 0; i < snap.covers.length; i++) {
    const c: CoverRecord = snap.covers[i]
    const rec: BackupCover = { sourceId: c.sourceId, updatedAt: c.updatedAt, mimeType: c.blob?.type || COVER_MIME }
    if (opts.includePdfs && c.blob) rec.blobBase64 = await blobToBase64(c.blob)
    parts.push((i ? ',' : '') + JSON.stringify(rec))
    done++
    opts.onProgress?.(done, total)
  }
  parts.push(`],"deletions":${JSON.stringify(snap.deletions)}}}`)
  opts.onProgress?.(total, total)
  return { blob: new Blob(parts, { type: 'application/json' }), counts, exportedAt }
}

/**
 * Replace ALL data in a single rw transaction (clear + bulkAdd). Any failure aborts and
 * rolls everything back. PDFs/covers in the file without a blob keep the local blob when the same
 * id exists locally; otherwise the record is not imported (viewer shows "not found").
 * Tombstones are replaced too (a v1 file has none).
 */
export async function restoreBackup(data: DecodedBackup, db: AkademikNotDB = defaultDb): Promise<BackupCounts> {
  const imported: BackupCounts = { ...data.counts }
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
    imported.pdfFiles = pdfs.length
    imported.covers = covers.length
    await Promise.all(allTables(db).map((t) => t.clear()))
    await db.sources.bulkAdd(data.sources)
    await db.notes.bulkAdd(data.notes)
    await db.collections.bulkAdd(data.collections)
    await db.pdfFiles.bulkAdd(pdfs)
    await db.pdfPageTexts.bulkAdd(data.pdfPageTexts)
    await db.covers.bulkAdd(covers)
    await db.deletions.bulkAdd(data.deletions)
  })
  return imported
}

/** Merge by id in one rw transaction. See planMerge for rules (tombstones apply in both directions). */
export async function mergeBackup(data: DecodedBackup, db: AkademikNotDB = defaultDb): Promise<MergeResult> {
  return db.transaction('rw', allTables(db), async () => {
    const [sources, notes, collectionIds, pdfFileIds, pdfPageTextIds, covers, deletions] = await Promise.all([
      db.sources.toCollection().toArray(),
      db.notes.toCollection().toArray(),
      db.collections.toCollection().primaryKeys(),
      db.pdfFiles.toCollection().primaryKeys(),
      db.pdfPageTexts.toCollection().primaryKeys(),
      db.covers.toCollection().toArray(),
      db.deletions.toCollection().toArray(),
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
      },
      data,
    )
    // Removals first (tombstoned locally), then additions.
    if (plan.pdfFilesDelete.length) {
      await db.pdfPageTexts.where('fileId').anyOf(plan.pdfFilesDelete).delete()
      await db.pdfFiles.bulkDelete(plan.pdfFilesDelete)
    }
    await db.covers.bulkDelete(plan.coversDelete)
    await db.sources.bulkDelete(plan.sourcesDelete)
    await db.notes.bulkDelete(plan.notesDelete)
    for (const id of plan.notesDetach) await db.notes.update(id, { sourceId: null })
    if (plan.collectionsDelete.length) {
      const gone = new Set(plan.collectionsDelete)
      const strip = (ids: string[]) => ids.filter((c) => !gone.has(c))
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
    await db.sources.bulkPut(plan.sourcesPut)
    await db.notes.bulkPut(plan.notesPut)
    await db.collections.bulkAdd(plan.collectionsAdd)
    await db.pdfFiles.bulkAdd(plan.pdfFilesAdd)
    await db.pdfPageTexts.bulkAdd(plan.pdfPageTextsAdd)
    await db.covers.bulkPut(plan.coversPut.map((c) => ({ sourceId: c.sourceId, updatedAt: c.updatedAt, blob: c.blob })))
    await db.deletions.bulkPut(plan.deletionsPut)
    return plan.result
  })
}
