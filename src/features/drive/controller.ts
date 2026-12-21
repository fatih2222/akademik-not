import { logError } from '../../components/diagnostics/errorLog'
import { dropToken, ensureToken, getValidToken } from './auth'
import { DriveError } from './driveApi'
import { readDriveState, setDriveStatus } from './state'
import { backupToDrive } from './sync'

let running = false
export const isDriveRunning = (): boolean => running

export function describeDriveError(e: unknown): string {
  if (e instanceof DriveError) {
    if (e.status === 401) return 'Google oturumu süresi doldu; yeniden bağlanın.'
    if (e.status === 403) return 'Drive erişimi reddedildi veya kota doldu.'
    if (e.message === 'Drive yükleme oturumu açılamadı.' || e.message.startsWith('Drive yükleme hatası (')) {
      return e.message
    }
    return 'Google Drive şu an yanıt vermiyor; biraz sonra yeniden deneyin.'
  }
  if (e instanceof TypeError) return 'Ağ hatası; internet bağlantınızı kontrol edin.'
  return 'Drive yedeği tamamlanamadı; biraz sonra yeniden deneyin.'
}

/**
 * One Drive backup run; at most one at a time (a second call is a no-op returning false).
 * `interactive` = called from a tap: may open Google's popup to get a token. Automatic runs use only
 * an existing valid token and never open a popup. Failures are logged and shown quietly, never thrown.
 */
export async function runDriveBackup(interactive: boolean): Promise<boolean> {
  if (running) return false
  running = true
  try {
    const token = interactive ? await ensureToken() : getValidToken()
    if (!token) return false
    setDriveStatus({ kind: 'running', text: 'Yedekleniyor…' })
    const { at } = await backupToDrive(token, (text) => setDriveStatus({ kind: 'running', text }))
    setDriveStatus({ kind: 'ok', at })
    return true
  } catch (e) {
    if (e instanceof DriveError && e.status === 401) dropToken()
    const text = describeDriveError(e)
    logError(`Drive yedeği: ${text}`)
    setDriveStatus({ kind: 'error', text })
    return false
  } finally {
    running = false
  }
}

export const lastDriveBackupAt = (): number | null => readDriveState().lastBackupAt
