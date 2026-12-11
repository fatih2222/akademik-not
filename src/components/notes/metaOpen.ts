const OPEN_KEY = 'akademik-not:note-meta-open'

/** Remembered open/closed state of the metadata panel. */
export function readMetaOpen(): boolean {
  try {
    return localStorage.getItem(OPEN_KEY) === '1'
  } catch {
    return false
  }
}
export function writeMetaOpen(open: boolean) {
  try {
    localStorage.setItem(OPEN_KEY, open ? '1' : '0')
  } catch {
    /* ignore */
  }
}
