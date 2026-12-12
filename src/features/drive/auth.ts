import { DRIVE_SCOPE, getClientId } from './config'
import { clearDriveState, patchDriveState, readDriveState } from './state'

/* Google Identity Services token model. The access token lives in memory only. */

interface TokenResponse {
  access_token?: string
  expires_in?: number | string
  error?: string
  error_description?: string
}
interface TokenClient {
  requestAccessToken(overrides?: { prompt?: string }): void
}
interface GisOauth2 {
  initTokenClient(cfg: {
    client_id: string
    scope: string
    callback: (r: TokenResponse) => void
    error_callback?: (e: { type?: string; message?: string }) => void
  }): TokenClient
  revoke(token: string, done?: () => void): void
}
declare global {
  interface Window {
    google?: { accounts: { oauth2: GisOauth2 } }
  }
}

const GIS_SRC = 'https://accounts.google.com/gsi/client'
let gisPromise: Promise<GisOauth2> | null = null

/** Loads the GIS script once, only when Drive is actually used. */
export function loadGis(): Promise<GisOauth2> {
  if (window.google?.accounts?.oauth2) return Promise.resolve(window.google.accounts.oauth2)
  gisPromise ??= new Promise<GisOauth2>((resolve, reject) => {
    const s = document.createElement('script')
    s.src = GIS_SRC
    s.async = true
    s.onload = () => (window.google?.accounts?.oauth2 ? resolve(window.google.accounts.oauth2) : reject(new Error('Google oturum betiği yüklenemedi.')))
    s.onerror = () => {
      gisPromise = null
      s.remove()
      reject(new Error('Google\'a ulaşılamadı (çevrimdışı olabilirsiniz).'))
    }
    document.head.appendChild(s)
  })
  return gisPromise
}

let token: { value: string; expiresAt: number } | null = null
const SKEW_MS = 60_000

/** A token that is still valid for at least a minute, or null. Never opens a popup. */
export function getValidToken(now = Date.now()): string | null {
  return token && token.expiresAt - SKEW_MS > now ? token.value : null
}

export const hasValidToken = (): boolean => getValidToken() !== null

/**
 * Requests an access token. Opens Google's popup, so it must be called from a user gesture
 * (tap handler). First connect asks for consent; afterwards the prompt is skipped.
 */
export async function requestToken(): Promise<string> {
  const clientId = getClientId()
  if (!clientId) throw new Error('Drive bağlantısı henüz yapılandırılmadı.')
  const oauth2 = await loadGis()
  const first = !readDriveState().connected
  return new Promise<string>((resolve, reject) => {
    const client = oauth2.initTokenClient({
      client_id: clientId,
      scope: DRIVE_SCOPE,
      callback: (r) => {
        if (r.error || !r.access_token) {
          reject(new Error(r.error_description || r.error || 'Google izni alınamadı.'))
          return
        }
        token = { value: r.access_token, expiresAt: Date.now() + Number(r.expires_in ?? 3600) * 1000 }
        patchDriveState({ connected: true })
        resolve(r.access_token)
      },
      error_callback: (e) => reject(new Error(e.type === 'popup_closed' ? 'Google penceresi kapatıldı.' : e.message || 'Google izni alınamadı.')),
    })
    client.requestAccessToken({ prompt: first ? 'consent' : '' })
  })
}

/** Existing valid token, otherwise asks for one (needs a user gesture). */
export async function ensureToken(): Promise<string> {
  return getValidToken() ?? requestToken()
}

/** Forget the in-memory token (e.g. after a 401). */
export function dropToken(): void {
  token = null
}

/** Revokes the token at Google and clears all local Drive state. */
export async function disconnect(): Promise<void> {
  const t = token?.value
  token = null
  if (t) {
    try {
      const oauth2 = await loadGis()
      await new Promise<void>((res) => {
        oauth2.revoke(t, () => res())
        setTimeout(res, 4000)
      })
    } catch {
      // offline: local state is cleared regardless
    }
  }
  clearDriveState()
}
