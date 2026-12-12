import { useEffect, useState } from 'react'
import { isDriveConfigured } from './config'
import { runDriveBackup } from './controller'
import { useDriveState } from './state'
import { useDriveDirty } from './useDriveAutoBackup'

const DAY_MS = 24 * 60 * 60 * 1000

/** Pure: show the home-page "Drive'a yedekle" offer. */
export function shouldOfferDrive(connected: boolean, dirty: boolean, lastAt: number | null, now: number): boolean {
  return connected && dirty && (lastAt === null || now - lastAt > DAY_MS)
}

/** For QuickBackup: `offer` is true when connected, changed, and the last Drive backup is over 24 h old. */
export function useDriveBackupNudge(): { offer: boolean; run: () => Promise<boolean> } {
  const state = useDriveState()
  const dirty = useDriveDirty()
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 5 * 60_000)
    return () => clearInterval(t)
  }, [])
  const offer = isDriveConfigured() && shouldOfferDrive(state.connected, dirty, state.lastBackupAt, now)
  return { offer, run: () => runDriveBackup(true) }
}
