/**
 * Google OAuth client ID (type "Web application", authorised JS origin = the app origin).
 * Left empty on purpose: set it here or via VITE_GOOGLE_CLIENT_ID at build time. Empty = Drive backup disabled.
 */
export const GOOGLE_CLIENT_ID = ''

export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file'
export const ROOT_FOLDER_NAME = 'Akademik Not Yedekleri'
export const FILES_FOLDER_NAME = 'dosyalar'
export const APP_PROPERTY = 'akademik-not'
/** Newest data backups kept on Drive. */
export const KEEP_BACKUPS = 10

export function getClientId(): string {
  const fromEnv = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined
  return (fromEnv || GOOGLE_CLIENT_ID || '').trim()
}

export const isDriveConfigured = (): boolean => getClientId() !== ''
