const LAST_EXPORT_KEY = 'akademik-not:lastBackupAt'
/** Fired on window when the last-backup time or the reminder setting changes (same-tab listeners). */
export const BACKUP_CHANGED_EVENT = 'akademik-not:backup-changed'

/** Asks the browser to keep IndexedDB from being evicted. Never throws. */
export async function requestPersistentStorage(): Promise<void> {
  try {
    const s = typeof navigator !== 'undefined' ? navigator.storage : undefined
    if (!s?.persist) return
    if (s.persisted && (await s.persisted())) return
    await s.persist()
  } catch {
    // best effort only
  }
}

export interface StorageStatus {
  supported: boolean
  persisted: boolean | null
  usage: number | null
  quota: number | null
}

export async function readStorageStatus(): Promise<StorageStatus> {
  const s = typeof navigator !== 'undefined' ? navigator.storage : undefined
  const status: StorageStatus = { supported: !!s, persisted: null, usage: null, quota: null }
  if (!s) return status
  try {
    if (s.persisted) status.persisted = await s.persisted()
  } catch {
    // ignore
  }
  try {
    if (s.estimate) {
      const e = await s.estimate()
      status.usage = e.usage ?? null
      status.quota = e.quota ?? null
    }
  } catch {
    // ignore
  }
  return status
}

export function getLastExportAt(): number | null {
  try {
    const v = Number(localStorage.getItem(LAST_EXPORT_KEY))
    return Number.isFinite(v) && v > 0 ? v : null
  } catch {
    return null
  }
}

export function setLastExportAt(ts: number): void {
  try {
    localStorage.setItem(LAST_EXPORT_KEY, String(ts))
  } catch {
    // ignore
  }
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(BACKUP_CHANGED_EVENT))
}

export function formatBytes(n: number): string {
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`
  return `${(n / (1024 * 1024)).toFixed(1)} MB`
}
