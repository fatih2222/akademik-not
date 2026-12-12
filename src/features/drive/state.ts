import { useSyncExternalStore } from 'react'

/* Persistent Drive state (localStorage; NEVER the access token) + a small in-memory status store. */

const KEY = 'akademik-not:drive'
export const DRIVE_CHANGED_EVENT = 'akademik-not:drive-changed'

export interface DriveState {
  connected: boolean
  lastBackupAt: number | null
  /** Data signature at the time of the last successful Drive backup. */
  lastSignature: string | null
  rootFolderId: string | null
  filesFolderId: string | null
}

const EMPTY: DriveState = { connected: false, lastBackupAt: null, lastSignature: null, rootFolderId: null, filesFolderId: null }

export function readDriveState(): DriveState {
  try {
    const raw = localStorage.getItem(KEY)
    return raw ? { ...EMPTY, ...(JSON.parse(raw) as Partial<DriveState>) } : EMPTY
  } catch {
    return EMPTY
  }
}

export function patchDriveState(patch: Partial<DriveState>): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...readDriveState(), ...patch }))
  } catch {
    // ignore
  }
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(DRIVE_CHANGED_EVENT))
}

export function clearDriveState(): void {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // ignore
  }
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(DRIVE_CHANGED_EVENT))
}

/* ------------------------------- run status ------------------------------- */

export type DriveStatus =
  | { kind: 'idle' }
  | { kind: 'running'; text: string }
  | { kind: 'ok'; at: number }
  | { kind: 'error'; text: string }

let status: DriveStatus = { kind: 'idle' }
const listeners = new Set<() => void>()

export function setDriveStatus(s: DriveStatus): void {
  status = s
  listeners.forEach((l) => l())
}
export const getDriveStatus = (): DriveStatus => status

function subscribeStatus(cb: () => void): () => void {
  listeners.add(cb)
  window.addEventListener(DRIVE_CHANGED_EVENT, cb)
  window.addEventListener('storage', cb)
  return () => {
    listeners.delete(cb)
    window.removeEventListener(DRIVE_CHANGED_EVENT, cb)
    window.removeEventListener('storage', cb)
  }
}

export function useDriveStatus(): DriveStatus {
  return useSyncExternalStore(subscribeStatus, getDriveStatus, getDriveStatus)
}

/** Re-renders on any persisted-state change; returns the raw JSON so the snapshot is stable. */
function rawState(): string {
  try {
    return localStorage.getItem(KEY) ?? ''
  } catch {
    return ''
  }
}

export function useDriveState(): DriveState {
  const raw = useSyncExternalStore(subscribeStatus, rawState, () => '')
  return raw ? { ...EMPTY, ...(JSON.parse(raw) as Partial<DriveState>) } : EMPTY
}
