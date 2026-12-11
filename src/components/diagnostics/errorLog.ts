/** Small ring buffer of runtime errors in localStorage, shown in Ayarlar → Tanılama. */
const KEY = 'akademik-not:errors'
const MAX = 25

export interface LoggedError {
  at: number
  path: string
  message: string
}

export function readErrorLog(): LoggedError[] {
  try {
    const raw = localStorage.getItem(KEY)
    return raw ? (JSON.parse(raw) as LoggedError[]) : []
  } catch {
    return []
  }
}

export function logError(message: string) {
  try {
    const list = readErrorLog()
    list.push({ at: Date.now(), path: location.pathname, message: message.slice(0, 500) })
    localStorage.setItem(KEY, JSON.stringify(list.slice(-MAX)))
  } catch {
    /* storage full or unavailable: ignore */
  }
}

export function clearErrorLog() {
  try {
    localStorage.removeItem(KEY)
  } catch {
    /* ignore */
  }
}

/** Call once at startup: records uncaught errors and unhandled promise rejections. */
export function installErrorLogger() {
  window.addEventListener('error', (e) => logError(`${e.message} @ ${e.filename}:${e.lineno}`))
  window.addEventListener('unhandledrejection', (e) => {
    const r = e.reason as unknown
    logError(`Promise: ${r instanceof Error ? `${r.name}: ${r.message}` : String(r)}`)
  })
}
