/**
 * Google OAuth client ID (type "Web application", authorised JS origin = the app origin).
 * Public by design (not a secret). VITE_GOOGLE_CLIENT_ID overrides it; empty = Drive backup disabled.
 */
export const GOOGLE_CLIENT_ID = '573865314392-g7am57a7k7be85rd1objrsfpgi3fk6k8.apps.googleusercontent.com'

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
