import { lazy, type ComponentType } from 'react'
import { flushAllAutosaves } from '../notes/useAutosave'

const RELOAD_FLAG = 'akademik-not:chunk-reload'

/** True for the errors browsers throw when a code-split chunk cannot be fetched (typically after a deploy). */
export function isChunkLoadError(error: unknown): boolean {
  const msg = error instanceof Error ? `${error.name} ${error.message}` : String(error)
  return /dynamically imported module|importing a module script failed|failed to fetch|chunkloaderror|loading chunk|load failed/i.test(
    msg,
  )
}

/**
 * `React.lazy` that retries a failed chunk once and then reloads the page once (after flushing
 * pending edits). If it still fails, the error reaches the ErrorBoundary, which offers a reload.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function lazyWithRetry<T extends ComponentType<any>>(factory: () => Promise<{ default: T }>) {
  return lazy(async () => {
    try {
      const mod = await factory()
      clearChunkReloadFlag()
      return mod
    } catch (first) {
      if (!isChunkLoadError(first)) throw first
      try {
        await new Promise((r) => setTimeout(r, 400))
        const mod = await factory()
        clearChunkReloadFlag()
        return mod
      } catch (second) {
        if (isChunkLoadError(second) && !sessionStorage.getItem(RELOAD_FLAG)) {
          sessionStorage.setItem(RELOAD_FLAG, String(Date.now()))
          await flushAllAutosaves().catch(() => false)
          window.location.reload()
          // Never resolves: the page is going away.
          return new Promise<never>(() => {})
        }
        throw second
      }
    }
  })
}

/** Clears the reload guard once the app has booted successfully. */
export function clearChunkReloadFlag() {
  try {
    sessionStorage.removeItem(RELOAD_FLAG)
  } catch {
    /* ignore */
  }
}

/**
 * Last-resort recovery when the installed PWA keeps serving stale files: drops the service
 * worker and its caches (never IndexedDB, so notes are untouched) and reloads from the network.
 */
export async function hardRefreshApp() {
  try {
    await flushAllAutosaves().catch(() => false)
    const regs = (await navigator.serviceWorker?.getRegistrations?.()) ?? []
    await Promise.all(regs.map((r) => r.unregister()))
    if (typeof caches !== "undefined") {
      const keys = await caches.keys()
      await Promise.all(keys.map((k) => caches.delete(k)))
    }
  } finally {
    clearChunkReloadFlag()
    window.location.reload()
  }
}
