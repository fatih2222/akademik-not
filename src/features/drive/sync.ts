import { db } from '../../data/db'
import type { AkademikNotDB } from '../../data/db'
import { createBackup, readBackupFile } from '../backup/backup'
import type { DecodedBackup } from '../backup/format'
import { setLastExportAt } from '../backup/storage'
import { DriveClient } from './driveApi'
import {
  backupTimeOf,
  backupsToDelete,
  binaryProps,
  driveBackupName,
  driveBinaryName,
  findBinary,
  missingBinaries,
  sortBackups,
  staleCovers,
  type WantedBinary,
} from './helpers'
import { patchDriveState } from './state'

/** Cheap change detector: counts + newest updatedAt (notes, sources) + tombstones. Indexed reads only. */
export async function dataSignature(database: AkademikNotDB = db): Promise<string> {
  const [notes, sources, collections, pdfs, covers, deletions, concepts, sessions, ink, lastInk, lastNote, lastSource, lastConcept, shelves] = await Promise.all([
    database.notes.count(),
    database.sources.count(),
    database.collections.count(),
    database.pdfFiles.count(),
    database.covers.count(),
    database.deletions.count(),
    database.concepts.count(),
    database.readingSessions.count(),
    database.pdfInk.count(),
    database.pdfInk.orderBy('updatedAt').last(),
    database.notes.orderBy('updatedAt').last(),
    database.sources.orderBy('updatedAt').last(),
    database.concepts.orderBy('updatedAt').last(),
    database.collections.toArray(),
  ])
  return [notes, sources, collections, pdfs, covers, deletions, concepts, sessions, ink, lastInk?.updatedAt ?? 0, lastNote?.updatedAt ?? 0, lastSource?.updatedAt ?? 0, lastConcept?.updatedAt ?? 0, JSON.stringify(shelves.map((c) => [c.id, c.name, c.color, c.parentId]))].join('.')
}

export type DriveProgress = (text: string) => void

async function wantedBinaries(database: AkademikNotDB): Promise<WantedBinary[]> {
  const [pdfIds, covers] = await Promise.all([database.pdfFiles.toCollection().primaryKeys(), database.covers.toArray()])
  return [
    ...pdfIds.map((id): WantedBinary => ({ kind: 'pdf', id })),
    ...covers.map((c): WantedBinary => ({ kind: 'cover', id: c.sourceId, version: c.updatedAt })),
  ]
}

/** Uploads missing binaries, then the data ZIP (without binaries), then prunes old backups. */
export async function backupToDrive(token: string, onProgress?: DriveProgress, database: AkademikNotDB = db, client = new DriveClient(token)): Promise<{ at: number; signature: string }> {
  const signature = await dataSignature(database)
  onProgress?.('Drive klasörleri hazırlanıyor…')
  const { rootId, filesId } = await client.ensureFolders()
  patchDriveState({ rootFolderId: rootId, filesFolderId: filesId })

  const wanted = await wantedBinaries(database)
  const existing = await client.listChildren(filesId)
  const todo = missingBinaries(wanted, existing)
  for (let i = 0; i < todo.length; i++) {
    const b = todo[i]
    onProgress?.(`Yedekleniyor… ${i + 1}/${todo.length} dosya`)
    const blob = b.kind === 'pdf' ? (await database.pdfFiles.get(b.id))?.blob : (await database.covers.get(b.id))?.blob
    if (!blob) continue
    await client.upload({ name: driveBinaryName(b), parents: [filesId], appProperties: binaryProps(b) }, blob)
  }
  for (const f of staleCovers(wanted, existing)) await client.remove(f.id)

  onProgress?.('Veriler yedekleniyor…')
  const res = await createBackup({ includePdfs: false, format: 'zip' }, database)
  const name = driveBackupName(new Date(res.exportedAt))
  await client.upload({ name, parents: [rootId], mimeType: 'application/zip', appProperties: { kind: 'backup' } }, res.blob)

  try {
    for (const f of backupsToDelete(await client.listChildren(rootId))) await client.remove(f.id)
  } catch {
    // pruning is best effort; the backup itself succeeded
  }
  const at = Date.now()
  patchDriveState({ lastBackupAt: at, lastSignature: signature })
  setLastExportAt(at)
  return { at, signature }
}

/* --------------------------------- restore -------------------------------- */

export interface DriveBackupEntry {
  id: string
  name: string
  at: number
  size: number
}

export async function listDriveBackups(token: string, client = new DriveClient(token)): Promise<DriveBackupEntry[]> {
  const { rootId } = await client.ensureFolders()
  const files = sortBackups(await client.listChildren(rootId))
  return files.map((f) => ({ id: f.id, name: f.name, at: backupTimeOf(f), size: Number(f.size ?? 0) }))
}



/** Downloads a backup ZIP and decodes it (blobs of the data ZIP are not in it; see `attachMissingBinaries`). */
export async function downloadDriveBackup(token: string, entry: DriveBackupEntry, client = new DriveClient(token)): Promise<DecodedBackup> {
  const blob = await client.download(entry.id)
  return readBackupFile(blob)
}

/** Fills pdf/cover records that have no blob from "dosyalar", but only those missing on this device. */
export async function attachMissingBinaries(
  token: string,
  data: DecodedBackup,
  onProgress?: DriveProgress,
  database: AkademikNotDB = db,
  client = new DriveClient(token),
): Promise<{ fetched: number; unavailable: number }> {
  const [localPdfs, localCovers] = await Promise.all([database.pdfFiles.toCollection().primaryKeys(), database.covers.toArray()])
  const havePdf = new Set<string>(localPdfs)
  const haveCover = new Map(localCovers.map((c) => [c.sourceId, c.updatedAt]))
  const needPdf = data.pdfFiles.filter((p) => !p.blob && !havePdf.has(p.id))
  const needCover = data.covers.filter((c) => !c.blob && haveCover.get(c.sourceId) !== c.updatedAt)
  const total = needPdf.length + needCover.length
  if (!total) return { fetched: 0, unavailable: 0 }
  const { filesId } = await client.ensureFolders()
  const existing = await client.listChildren(filesId)
  let done = 0
  let unavailable = 0
  for (const p of needPdf) {
    onProgress?.(`Dosyalar indiriliyor… ${++done}/${total}`)
    const f = findBinary(existing, 'pdf', p.id)
    if (f) p.blob = await client.download(f.id)
    else unavailable++
  }
  for (const c of needCover) {
    onProgress?.(`Dosyalar indiriliyor… ${++done}/${total}`)
    const f = findBinary(existing, 'cover', c.sourceId, c.updatedAt)
    if (f) c.blob = await client.download(f.id)
    else unavailable++
  }
  return { fetched: total - unavailable, unavailable }
}

