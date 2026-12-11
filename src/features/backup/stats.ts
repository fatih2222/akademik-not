import { db as defaultDb } from '../../data/db'
import type { AkademikNotDB } from '../../data/db'

export interface DataStats {
  sources: number
  notes: number
  collections: number
  pdfFiles: number
  /** Soft-deleted (trash) records. */
  trashed: number
  /** Bytes of all PDF blobs. */
  pdfBytes: number
  /** Bytes of all cover images. */
  coverBytes: number
  /** Characters of extracted PDF text (search index source). */
  pageTextChars: number
}

/** Counts and sizes for the settings page ("Veri durumu" / "Depolama"). Never loads blob bytes. */
export async function readDataStats(db: AkademikNotDB = defaultDb): Promise<DataStats> {
  let pdfBytes = 0
  let coverBytes = 0
  let pageTextChars = 0
  let trashed = 0
  let sources = 0
  let notes = 0
  await db.sources.each((s) => {
    if (s.deletedAt) trashed++
    else sources++
  })
  await db.notes.each((n) => {
    if (n.deletedAt) trashed++
    else notes++
  })
  await db.pdfFiles.each((f) => {
    pdfBytes += f.blob?.size ?? f.size
  })
  await db.covers.each((c) => {
    coverBytes += c.blob?.size ?? 0
  })
  await db.pdfPageTexts.each((t) => {
    pageTextChars += t.text.length
  })
  return {
    sources,
    notes,
    collections: await db.collections.count(),
    pdfFiles: await db.pdfFiles.count(),
    trashed,
    pdfBytes,
    coverBytes,
    pageTextChars,
  }
}

/**
 * Cheap change fingerprint (counts + newest updatedAt). Used inside a Dexie `liveQuery` to notice that
 * data changed (also from other tabs) e.g. to flag a prepared backup file as outdated.
 */
export async function dbFingerprint(db: AkademikNotDB = defaultDb): Promise<string> {
  const [notes, sources, collections, pdfFiles, deletions, lastNote, lastSource] = await Promise.all([
    db.notes.count(),
    db.sources.count(),
    db.collections.count(),
    db.pdfFiles.count(),
    db.deletions.count(),
    db.notes.orderBy('updatedAt').last(),
    db.sources.orderBy('updatedAt').last(),
  ])
  return [notes, sources, collections, pdfFiles, deletions, lastNote?.updatedAt ?? 0, lastSource?.updatedAt ?? 0].join(':')
}
