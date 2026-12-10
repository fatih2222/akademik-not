import { db as defaultDb } from '../../data/db'
import type { AkademikNotDB } from '../../data/db'
import type { PdfFile } from '../../data/types'
import {
  BACKUP_APP,
  BACKUP_FORMAT_VERSION,
  blobToBase64,
  type BackupCounts,
  type BackupPdfFile,
  type DecodedBackup,
} from './format'
import { planMerge, type MergeResult } from './mergePlan'

export const DB_VERSION = 1

export interface ExportOptions {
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

/**
 * Builds the backup file as a Blob. JSON is assembled from per-record string parts so a
 * single giant string (all PDFs concatenated) is never required.
 */
export async function createBackup(opts: ExportOptions, db: AkademikNotDB = defaultDb): Promise<ExportResult> {
  const exportedAt = opts.now ?? Date.now()
  // Snapshot all tables in one read transaction for consistency.
  const snap = await db.transaction('r', [db.sources, db.notes, db.collections, db.pdfFiles, db.pdfPageTexts], async () => ({
    sources: await db.sources.toArray(),
    notes: await db.notes.toArray(),
    collections: await db.collections.toArray(),
    pdfFiles: await db.pdfFiles.toArray(),
    pdfPageTexts: await db.pdfPageTexts.toArray(),
  }))
  const counts: BackupCounts = {
    sources: snap.sources.length,
    notes: snap.notes.length,
    collections: snap.collections.length,
    pdfFiles: snap.pdfFiles.length,
    pdfPageTexts: snap.pdfPageTexts.length,
  }
  const total = snap.pdfFiles.length + 1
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
  parts.push(`],"pdfPageTexts":${JSON.stringify(snap.pdfPageTexts)}}}`)
  opts.onProgress?.(total, total)
  return { blob: new Blob(parts, { type: 'application/json' }), counts, exportedAt }
}

/**
 * Replace ALL data in a single rw transaction (clear + bulkAdd). Any failure aborts and
 * rolls everything back. PDFs in the file without a blob keep the local blob when the same
 * id exists locally; otherwise the pdf record is not imported (viewer shows "not found").
 */
export async function restoreBackup(data: DecodedBackup, db: AkademikNotDB = defaultDb): Promise<BackupCounts> {
  const imported: BackupCounts = { ...data.counts }
  await db.transaction('rw', [db.sources, db.notes, db.collections, db.pdfFiles, db.pdfPageTexts], async () => {
    const localPdfs = new Map<string, PdfFile>()
    if (data.pdfFiles.some((p) => !p.blob)) {
      for (const p of await db.pdfFiles.toArray()) localPdfs.set(p.id, p)
    }
    const pdfs: PdfFile[] = []
    for (const p of data.pdfFiles) {
      if (p.blob) pdfs.push({ ...p, blob: p.blob })
      else {
        const local = localPdfs.get(p.id)
        if (local) pdfs.push({ ...p, blob: local.blob })
      }
    }
    imported.pdfFiles = pdfs.length
    await Promise.all([
      db.sources.clear(),
      db.notes.clear(),
      db.collections.clear(),
      db.pdfFiles.clear(),
      db.pdfPageTexts.clear(),
    ])
    await db.sources.bulkAdd(data.sources)
    await db.notes.bulkAdd(data.notes)
    await db.collections.bulkAdd(data.collections)
    await db.pdfFiles.bulkAdd(pdfs)
    await db.pdfPageTexts.bulkAdd(data.pdfPageTexts)
  })
  return imported
}

/** Merge by id in one rw transaction. See planMerge for rules. */
export async function mergeBackup(data: DecodedBackup, db: AkademikNotDB = defaultDb): Promise<MergeResult> {
  return db.transaction('rw', [db.sources, db.notes, db.collections, db.pdfFiles, db.pdfPageTexts], async () => {
    const [sources, notes, collectionIds, pdfFileIds, pdfPageTextIds] = await Promise.all([
      db.sources.toCollection().toArray(),
      db.notes.toCollection().toArray(),
      db.collections.toCollection().primaryKeys(),
      db.pdfFiles.toCollection().primaryKeys(),
      db.pdfPageTexts.toCollection().primaryKeys(),
    ])
    const plan = planMerge(
      {
        sources: sources.map((s) => ({ id: s.id, updatedAt: s.updatedAt })),
        notes: notes.map((n) => ({ id: n.id, updatedAt: n.updatedAt })),
        collectionIds,
        pdfFileIds,
        pdfPageTextIds,
      },
      data,
    )
    await db.sources.bulkPut(plan.sourcesPut)
    await db.notes.bulkPut(plan.notesPut)
    await db.collections.bulkAdd(plan.collectionsAdd)
    await db.pdfFiles.bulkAdd(plan.pdfFilesAdd)
    await db.pdfPageTexts.bulkAdd(plan.pdfPageTextsAdd)
    return plan.result
  })
}
