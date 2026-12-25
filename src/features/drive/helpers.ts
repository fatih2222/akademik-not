import { backupFileName } from '../backup/format'
import { APP_PROPERTY, KEEP_BACKUPS } from './config'

/* Pure helpers: naming, retention, missing binaries, request builders. No network, no storage. */

export type BinaryKind = 'pdf' | 'cover'

export interface DriveFile {
  id: string
  name: string
  createdTime?: string
  size?: string
  appProperties?: Record<string, string>
}

/** `akademik-not-2026-12-12-1430.zip` */
export function driveBackupName(date: Date): string {
  return backupFileName(date, 'zip', 'akademik-not')
}

export function isDriveBackupName(name: string): boolean {
  return /^akademik-not-\d{4}-\d{2}-\d{2}-\d{4}\.zip$/.test(name)
}

/** Time of a backup file from its name (local time), falling back to createdTime. */
export function backupTimeOf(f: DriveFile): number {
  const m = /^akademik-not-(\d{4})-(\d{2})-(\d{2})-(\d{2})(\d{2})\.zip$/.exec(f.name)
  if (m) return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]).getTime()
  const t = f.createdTime ? Date.parse(f.createdTime) : NaN
  return Number.isFinite(t) ? t : 0
}

/** Data backups this app created, newest first. */
export function sortBackups(files: DriveFile[]): DriveFile[] {
  return files
    .filter((f) => isDriveBackupName(f.name))
    .sort((a, b) => backupTimeOf(b) - backupTimeOf(a) || b.name.localeCompare(a.name))
}

/** Backups beyond the newest `keep`; only files with our naming are ever returned. */
export function backupsToDelete(files: DriveFile[], keep = KEEP_BACKUPS): DriveFile[] {
  return sortBackups(files).slice(Math.max(0, keep))
}

export interface WantedBinary {
  kind: BinaryKind
  id: string
  /** Version stamp (covers: updatedAt) so a changed cover is uploaded again. */
  version?: number
}

export const binaryKey = (kind: string, id: string, version?: string | number) => `${kind}:${id}${version === undefined ? '' : `@${version}`}`

export function driveBinaryName(b: WantedBinary): string {
  return b.kind === 'pdf' ? `pdf-${b.id}` : `kapak-${b.id}`
}

export function binaryProps(b: WantedBinary): Record<string, string> {
  const p: Record<string, string> = { app: APP_PROPERTY, kind: b.kind, id: b.id }
  if (b.version !== undefined) p.v = String(b.version)
  return p
}

function keyOfDriveFile(f: DriveFile): string | null {
  const p = f.appProperties
  if (!p?.kind || !p.id) return null
  return binaryKey(p.kind, p.id, p.kind === 'cover' ? p.v : undefined)
}

/** Wanted binaries that are not on Drive yet. */
export function missingBinaries(wanted: WantedBinary[], existing: DriveFile[]): WantedBinary[] {
  const have = new Set<string>()
  for (const f of existing) {
    const k = keyOfDriveFile(f)
    if (k) have.add(k)
  }
  return wanted.filter((w) => !have.has(binaryKey(w.kind, w.id, w.kind === 'cover' ? w.version : undefined)))
}

/** Older versions of a cover that is now up to date on Drive (same id, different version). */
export function staleCovers(wanted: WantedBinary[], existing: DriveFile[]): DriveFile[] {
  const current = new Map(wanted.filter((w) => w.kind === 'cover').map((w) => [w.id, String(w.version)]))
  return existing.filter((f) => f.appProperties?.kind === 'cover' && current.has(f.appProperties.id) && Number(f.appProperties.v ?? 0) < Number(current.get(f.appProperties.id)))
}

/** Finds a Drive file for a binary needed by a restore (cover: exact version first, then any). */
export function findBinary(existing: DriveFile[], kind: BinaryKind, id: string, version?: number): DriveFile | undefined {
  const same = existing.filter((f) => f.appProperties?.kind === kind && f.appProperties.id === id)
  if (kind === 'cover' && version !== undefined) return same.find((f) => f.appProperties?.v === String(version)) ?? same[0]
  return same[0]
}

/* ------------------------------ request builders ------------------------------ */

const qEscape = (s: string) => s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")

export const FOLDER_MIME = 'application/vnd.google-apps.folder'

export function folderQuery(name: string, parentId?: string): string {
  const parts = [
    `name='${qEscape(name)}'`,
    `mimeType='${FOLDER_MIME}'`,
    `appProperties has { key='app' and value='${APP_PROPERTY}' }`,
    'trashed=false',
  ]
  if (parentId) parts.push(`'${qEscape(parentId)}' in parents`)
  return parts.join(' and ')
}

export function childrenQuery(parentId: string): string {
  return `'${qEscape(parentId)}' in parents and trashed=false and mimeType!='${FOLDER_MIME}'`
}

export const MULTIPART_LIMIT = 5 * 1024 * 1024

export interface UploadMeta {
  name: string
  parents?: string[]
  mimeType?: string
  appProperties?: Record<string, string>
}

export function buildMultipartBody(meta: UploadMeta, blob: Blob, boundary: string): Blob {
  const head = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${boundary}\r\nContent-Type: ${blob.type || 'application/octet-stream'}\r\n\r\n`
  return new Blob([head, blob, `\r\n--${boundary}--`])
}

export const needsResumable = (size: number): boolean => size > MULTIPART_LIMIT

/** "az önce", "5 dk önce", "3 sa önce", "2 gün önce". */
export function formatAgo(at: number, now: number): string {
  const min = Math.floor((now - at) / 60_000)
  if (min < 1) return 'az önce'
  if (min < 60) return `${min} dk önce`
  const h = Math.floor(min / 60)
  if (h < 24) return `${h} sa önce`
  return `${Math.floor(h / 24)} gün önce`
}
