/**
 * Backup format v3 (ZIP container, stored/no compression):
 *
 *   manifest.json                 { app, formatVersion: 3, exportedAt, dbVersion, includesFiles, counts, fileCounts }
 *   data/sources.json             Source[]
 *   data/notes.json               Note[]
 *   data/collections.json         Collection[]
 *   data/pdfFiles.json            { id, name, size, pageCount?, createdAt, mimeType, path? }[]   (no blobs)
 *   data/pdfPageTexts.json        PdfPageText[]
 *   data/covers.json              { sourceId, updatedAt, mimeType, path? }[]
 *   data/deletions.json           Deletion[]
 *   data/concepts.json            Concept[]   (optional; absent in older archives)
 *   data/pdfInk.json              PdfInk[]    (optional; absent in older archives)
 *   files/pdf/<id>.pdf            raw PDF bytes   (only when includesFiles)
 *   files/covers/<sourceId>.<ext> raw cover image (only when includesFiles)
 *
 * `path` in the data files points at the entry inside the archive. All text entries are UTF-8 JSON.
 */
import type { Collection, Concept, CoverRecord, Deletion, Note, PdfFile, PdfInk, PdfPageText, ReadingSession, Source } from '../../data/types'
import {
  BACKUP_APP,
  BACKUP_FORMAT_VERSION,
  BackupValidationError,
  validateBackup,
  type BackupCounts,
  type BackupCover,
  type BackupPdfFile,
  type DecodedBackup,
  type DecodedCover,
  type DecodedPdfFile,
} from './format'
import { openZip, ZipError, ZipWriter } from './zip'

export type BackupPhase = 'prepare' | 'data' | 'pdf' | 'cover' | 'verify' | 'finish'

export type ProgressFn = (done: number, total: number, phase?: BackupPhase) => void

export interface BackupSnapshot {
  sources: Source[]
  notes: Note[]
  collections: Collection[]
  pdfFiles: PdfFile[]
  pdfPageTexts: PdfPageText[]
  covers: CoverRecord[]
  deletions: Deletion[]
  concepts: Concept[]
  readingSessions: ReadingSession[]
  pdfInk: PdfInk[]
}

const PDF_MIME = 'application/pdf'
const COVER_MIME = 'image/jpeg'
const DATA_FILES = ['sources', 'notes', 'collections', 'pdfFiles', 'pdfPageTexts', 'covers', 'deletions', 'concepts', 'readingSessions', 'pdfInk'] as const

const COVER_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/avif': 'avif',
}

/** Archive-safe file stem; ids are normally UUIDs so this is usually the identity. */
function safeStem(id: string): string {
  return id.replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 120) || '_'
}

function uniquePath(used: Set<string>, dir: string, stem: string, ext: string): string {
  let path = `${dir}/${stem}.${ext}`
  for (let i = 2; used.has(path); i++) path = `${dir}/${stem}-${i}.${ext}`
  used.add(path)
  return path
}

export async function writeZipBackup(
  snap: BackupSnapshot,
  opts: { includeFiles: boolean; exportedAt: number; dbVersion: number; counts: BackupCounts; onProgress?: ProgressFn; now?: Date },
): Promise<Blob> {
  const zip = new ZipWriter(opts.now ?? new Date(opts.exportedAt))
  // Progress is per phase: 'data' (n of 8 json files), 'pdf' (k of N pdfs), 'cover' (k of N covers).
  const dataTotal = DATA_FILES.length + 1
  let dataDone = 0
  opts.onProgress?.(0, dataTotal, 'data')

  const used = new Set<string>()
  const pdfMeta: BackupPdfFile[] = []
  const pdfPaths: (string | null)[] = []
  for (const f of snap.pdfFiles) {
    const { blob, ...meta } = f
    const rec: BackupPdfFile = { ...meta, mimeType: blob?.type || PDF_MIME }
    let path: string | null = null
    if (opts.includeFiles && blob) {
      path = uniquePath(used, 'files/pdf', safeStem(f.id), 'pdf')
      rec.path = path
    }
    pdfMeta.push(rec)
    pdfPaths.push(path)
  }
  const coverMeta: BackupCover[] = []
  const coverPaths: (string | null)[] = []
  for (const c of snap.covers) {
    const mime = c.blob?.type || COVER_MIME
    const rec: BackupCover = { sourceId: c.sourceId, updatedAt: c.updatedAt, mimeType: mime }
    let path: string | null = null
    if (opts.includeFiles && c.blob) {
      path = uniquePath(used, 'files/covers', safeStem(c.sourceId), COVER_EXT[mime] ?? 'bin')
      rec.path = path
    }
    coverMeta.push(rec)
    coverPaths.push(path)
  }

  const manifest = {
    app: BACKUP_APP,
    formatVersion: BACKUP_FORMAT_VERSION,
    exportedAt: opts.exportedAt,
    dbVersion: opts.dbVersion,
    includesFiles: opts.includeFiles,
    counts: opts.counts,
    fileCounts: { pdf: pdfPaths.filter(Boolean).length, covers: coverPaths.filter(Boolean).length },
  }
  await zip.addText('manifest.json', JSON.stringify(manifest, null, 2))
  opts.onProgress?.(++dataDone, dataTotal, 'data')
  const tables: Record<(typeof DATA_FILES)[number], unknown> = {
    sources: snap.sources,
    notes: snap.notes,
    collections: snap.collections,
    pdfFiles: pdfMeta,
    pdfPageTexts: snap.pdfPageTexts,
    covers: coverMeta,
    deletions: snap.deletions,
    concepts: snap.concepts,
    readingSessions: snap.readingSessions,
    pdfInk: snap.pdfInk,
  }
  for (const name of DATA_FILES) {
    await zip.addText(`data/${name}.json`, JSON.stringify(tables[name]))
    opts.onProgress?.(++dataDone, dataTotal, 'data')
  }

  let fileDone = 0
  for (let i = 0; i < snap.pdfFiles.length; i++) {
    const path = pdfPaths[i]
    if (path) {
      await zip.addBlob(path, snap.pdfFiles[i].blob)
      opts.onProgress?.(++fileDone, pdfPaths.filter(Boolean).length, 'pdf')
    }
  }
  let coverDone = 0
  for (let i = 0; i < snap.covers.length; i++) {
    const path = coverPaths[i]
    if (path) {
      await zip.addBlob(path, snap.covers[i].blob)
      opts.onProgress?.(++coverDone, coverPaths.filter(Boolean).length, 'cover')
    }
  }
  const blob = zip.finish()
  opts.onProgress?.(1, 1, 'finish')
  return blob
}

async function readJson(zip: Awaited<ReturnType<typeof openZip>>, name: string, optional = false): Promise<unknown> {
  if (!zip.has(name)) {
    if (optional) return []
    throw new BackupValidationError([`Yedekte "${name}" dosyası yok (eksik veya bozuk yedek).`])
  }
  const text = await zip.text(name)
  try {
    return JSON.parse(text)
  } catch {
    throw new BackupValidationError([`"${name}" geçerli bir JSON değil (bozuk yedek).`])
  }
}

/**
 * Reads a v3 ZIP backup. Memory-friendly: JSON tables are read as text; every PDF/cover in the result
 * is a Blob slice of `file` (no copy). All JSON CRCs are verified; with `verifyFiles` (default) every
 * file's CRC is checked too by streaming through it in 1 MiB chunks, so a corrupt archive is rejected
 * BEFORE anything is written to the database.
 */
export async function readZipBackup(
  file: Blob,
  opts: { verifyFiles?: boolean; onProgress?: ProgressFn } = {},
): Promise<DecodedBackup> {
  try {
    const zip = await openZip(file)
    const manifestRaw = await readJson(zip, 'manifest.json')
    if (typeof manifestRaw !== 'object' || manifestRaw === null || Array.isArray(manifestRaw))
      throw new BackupValidationError(['manifest.json geçersiz.'])
    const m = manifestRaw as Record<string, unknown>
    if (m.app !== BACKUP_APP) throw new BackupValidationError(['Bu dosya Şerh (Akademik Not) yedeği değil (app alanı uyuşmuyor).'])
    if (typeof m.formatVersion === 'number' && m.formatVersion > BACKUP_FORMAT_VERSION)
      throw new BackupValidationError([`Yedek daha yeni bir sürümle oluşturulmuş (format ${m.formatVersion}). Uygulamayı güncelleyin.`])

    const data = {
      sources: await readJson(zip, 'data/sources.json'),
      notes: await readJson(zip, 'data/notes.json'),
      collections: await readJson(zip, 'data/collections.json'),
      pdfFiles: await readJson(zip, 'data/pdfFiles.json'),
      pdfPageTexts: await readJson(zip, 'data/pdfPageTexts.json'),
      covers: await readJson(zip, 'data/covers.json', true),
      deletions: await readJson(zip, 'data/deletions.json', true),
      concepts: await readJson(zip, 'data/concepts.json', true),
      readingSessions: await readJson(zip, 'data/readingSessions.json', true),
      pdfInk: await readJson(zip, 'data/pdfInk.json', true),
    }
    const validated = validateBackup({
      app: m.app,
      formatVersion: m.formatVersion,
      exportedAt: m.exportedAt,
      dbVersion: m.dbVersion,
      includesPdfs: m.includesFiles === true,
      counts: m.counts,
      data,
    })
    const d = validated.data
    const covers = d.covers ?? []
    const deletions = d.deletions ?? []
    const concepts = d.concepts ?? []
    const readingSessions = d.readingSessions ?? []
    const pdfInk = d.pdfInk ?? []
    const counts: BackupCounts = {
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
    }
    const declared = m.counts as Partial<BackupCounts> | undefined
    for (const k of Object.keys(counts) as (keyof BackupCounts)[]) {
      if (declared && typeof declared[k] === 'number' && declared[k] !== counts[k])
        throw new BackupValidationError([`Kayıt sayısı uyuşmuyor (${k}: dosyada ${counts[k]}, bildirilen ${declared[k]}). Yedek eksik olabilir.`])
    }

    const missing: string[] = []
    const pdfFiles: DecodedPdfFile[] = []
    const verifyList: string[] = []
    for (const p of d.pdfFiles) {
      const { path, mimeType, ...meta } = p
      delete (meta as { blobBase64?: string }).blobBase64
      if (path === undefined) pdfFiles.push({ ...meta })
      else if (!zip.has(path)) {
        missing.push(path)
        pdfFiles.push({ ...meta })
      } else {
        verifyList.push(path)
        pdfFiles.push({ ...meta, blob: await zip.blob(path, mimeType) })
      }
    }
    const decodedCovers: DecodedCover[] = []
    for (const c of covers) {
      const { path, mimeType, ...meta } = c
      delete (meta as { blobBase64?: string }).blobBase64
      if (path === undefined) decodedCovers.push({ ...meta })
      else if (!zip.has(path)) {
        missing.push(path)
        decodedCovers.push({ ...meta })
      } else {
        verifyList.push(path)
        decodedCovers.push({ ...meta, blob: await zip.blob(path, mimeType) })
      }
    }
    if (missing.length)
      throw new BackupValidationError([
        `Yedekte ${missing.length} dosya eksik (ör. ${missing[0]}). Dosya tam indirilmemiş olabilir.`,
      ])

    if (opts.verifyFiles !== false) {
      for (let i = 0; i < verifyList.length; i++) {
        opts.onProgress?.(i, verifyList.length, 'verify')
        await zip.verify(verifyList[i])
      }
      opts.onProgress?.(verifyList.length, verifyList.length, 'verify')
    }

    return {
      container: 'zip',
      formatVersion: validated.formatVersion,
      exportedAt: validated.exportedAt,
      dbVersion: validated.dbVersion,
      counts,
      sources: d.sources,
      notes: d.notes,
      collections: d.collections,
      pdfFiles,
      pdfPageTexts: d.pdfPageTexts,
      covers: decodedCovers,
      deletions,
      concepts,
      readingSessions,
      pdfInk,
    }
  } catch (e) {
    if (e instanceof ZipError) throw new BackupValidationError([e.message])
    throw e
  }
}
