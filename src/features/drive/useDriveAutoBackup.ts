import { useEffect, useRef } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { hasValidToken } from './auth'
import { isDriveConfigured } from './config'
import { runDriveBackup } from './controller'
import { useDriveState } from './state'
import { dataSignature } from './sync'

/** No notes, sources or collections (first three signature fields). */
export const isEmptySignature = (sig: string): boolean => sig.split('.').slice(0, 3).every((n) => n === '0')

export const AUTO_BACKUP_DELAY_MS = 2 * 60 * 1000

/** Live data signature (undefined while loading). */
export function useDataSignature(): string | undefined {
  return useLiveQuery(() => dataSignature(), [])
}

/** True when connected and the data changed since the last Drive backup. */
export function useDriveDirty(): boolean {
  const sig = useDataSignature()
  const state = useDriveState()
  return state.connected && sig !== undefined && sig !== state.lastSignature
}

/**
 * Silent Drive backups: 2 minutes after the last change, and when the page is hidden, but only while a
 * valid in-memory token exists (a token needs a tap, so this never opens a popup). Mounted once in AppProviders.
 */
export function useDriveAutoBackup(): void {
  const dirty = useDriveDirty()
  const sig = useDataSignature()
  // An empty library is never backed up automatically (a wiped device must not push empty backups that
  // would rotate the real ones out).
  const active = isDriveConfigured() && dirty && sig !== undefined && !isEmptySignature(sig)
  const dirtyRef = useRef(false)
  useEffect(() => {
    dirtyRef.current = active
  }, [active])

  useEffect(() => {
    if (!active) return
    const t = setTimeout(() => {
      if (hasValidToken()) void runDriveBackup(false)
    }, AUTO_BACKUP_DELAY_MS)
    return () => clearTimeout(t)
    // Each new signature restarts the debounce.
  }, [active, sig])

  useEffect(() => {
    const onHidden = () => {
      if (document.visibilityState === 'hidden' && dirtyRef.current && hasValidToken()) void runDriveBackup(false)
    }
    document.addEventListener('visibilitychange', onHidden)
    return () => document.removeEventListener('visibilitychange', onHidden)
  }, [])
}

/** Renders nothing; lets AppProviders mount the hook without turning it into a hook-calling provider. */
export function DriveAutoBackup() {
  useDriveAutoBackup()
  return null
}
