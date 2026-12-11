import { useEffect, useMemo, useRef, useState } from 'react'

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error'

export interface AutosaveOptions<P extends object> {
  /** Persists a merged patch. Must reject on failure. */
  write: (patch: P) => Promise<void>
  /** Debounce before a write starts (default 500 ms). */
  delayMs?: number
  /** First retry delay after a failed write; doubles up to `maxRetryMs` (default 2 s / 30 s). */
  retryMs?: number
  maxRetryMs?: number
  /** Return true for errors that retrying cannot fix (the edit is kept, no retry is scheduled). */
  isFatal?: (error: unknown) => boolean
  /** Called on every status change. `error` is set for status 'error'. */
  onStatus?: (status: SaveStatus, error?: unknown) => void
}

export interface AutosaveController<P extends object> {
  /** Merges `patch` into the pending edit and (re)starts the debounce timer. */
  schedule: (patch: P) => void
  /** Writes pending changes now. Resolves true when nothing is left unsaved. */
  flush: () => Promise<boolean>
  hasPending: () => boolean
  status: () => SaveStatus
  /** Drops pending edits and timers (an in-flight write still completes). */
  discard: () => void
  /** Stops timers (pending edits are kept). Does not flush. */
  stop: () => void
}

/**
 * Debounced, retrying, serialized writer. Framework-free so it can be unit tested with fake timers.
 *
 * Guarantees: a pending patch is only dropped after `write` resolved; a failed write puts the patch
 * back (newer edits win on conflicting keys) and retries with backoff; writes never overlap.
 */
export function createAutosave<P extends object>(options: AutosaveOptions<P>): AutosaveController<P> {
  const delay = options.delayMs ?? 500
  const retryBase = options.retryMs ?? 2000
  const retryMax = options.maxRetryMs ?? 30000

  let pending: P | null = null
  let status: SaveStatus = 'idle'
  let failures = 0
  let debounce: ReturnType<typeof setTimeout> | undefined
  let retry: ReturnType<typeof setTimeout> | undefined
  let queue: Promise<unknown> = Promise.resolve()

  const setStatus = (next: SaveStatus, error?: unknown) => {
    status = next
    options.onStatus?.(next, error)
  }
  const clearTimers = () => {
    clearTimeout(debounce)
    clearTimeout(retry)
    debounce = undefined
    retry = undefined
  }

  async function writeOnce(): Promise<boolean> {
    if (!pending) return status !== 'error'
    const patch = pending
    pending = null
    setStatus('saving')
    try {
      await options.write(patch)
    } catch (error) {
      pending = pending ? (Object.assign({}, patch, pending) as P) : patch
      failures += 1
      setStatus('error', error)
      if (!options.isFatal?.(error)) {
        const wait = Math.min(retryBase * 2 ** (failures - 1), retryMax)
        clearTimeout(retry)
        retry = setTimeout(() => void flush(), wait)
      }
      return false
    }
    failures = 0
    // Edits that arrived during the write keep the status at "saving" until their own write ends.
    if (pending === null) setStatus('saved')
    return true
  }

  function flush(): Promise<boolean> {
    clearTimers()
    const run = queue.then(writeOnce)
    queue = run.catch(() => undefined)
    return run
  }

  return {
    schedule(patch) {
      pending = pending ? (Object.assign({}, pending, patch) as P) : patch
      if (status !== 'saving') setStatus('saving')
      clearTimeout(debounce)
      clearTimeout(retry)
      debounce = setTimeout(() => void flush(), delay)
    },
    flush,
    hasPending: () => pending !== null,
    status: () => status,
    discard() {
      pending = null
      failures = 0
      clearTimers()
      if (status !== 'idle') setStatus('idle')
    },
    stop: clearTimers,
  }
}

/* ------------------------- page lifecycle / app update ------------------------ */

type AnyController = AutosaveController<never>
const live = new Set<AnyController>()
let listenersInstalled = false

/** Flushes every registered autosave (used before the app reloads for an update). */
export async function flushAllAutosaves(): Promise<boolean> {
  const results = await Promise.all([...live].map((c) => c.flush()))
  return results.every(Boolean)
}

function flushQuietly() {
  for (const c of live) if (c.hasPending()) void c.flush()
}

function installListeners() {
  if (listenersInstalled || typeof window === 'undefined') return
  listenersInstalled = true
  // Hidden tab / app switch / lock screen: JS may be frozen or killed right after.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushQuietly()
  })
  window.addEventListener('pagehide', flushQuietly)
  window.addEventListener('beforeunload', (e) => {
    flushQuietly()
    // Only interrupt the user when an edit is stuck because writes keep failing.
    for (const c of live) {
      if (c.hasPending() && c.status() === 'error') {
        e.preventDefault()
        return
      }
    }
  })
}

export interface UseAutosave<P extends object> {
  save: (patch: P) => void
  flush: () => Promise<boolean>
  hasPending: () => boolean
  discard: () => void
  status: SaveStatus
}

/**
 * Autosave for one document. Flushes on unmount, `pagehide`, `visibilitychange` (hidden) and
 * `beforeunload`; failed writes stay pending and are retried (see createAutosave).
 */
export function useAutosave<P extends object>(
  write: (patch: P) => Promise<void>,
  options: Omit<AutosaveOptions<P>, 'write' | 'onStatus'> & {
    onStatus?: (status: SaveStatus, error?: unknown) => void
  } = {},
): UseAutosave<P> {
  const [status, setStatus] = useState<SaveStatus>('idle')
  const writeRef = useRef(write)
  const optionsRef = useRef(options)
  const mounted = useRef(true)
  useEffect(() => {
    writeRef.current = write
    optionsRef.current = options
  })

  const controller = useMemo(
    () =>
      createAutosave<P>({
        write: (patch) => writeRef.current(patch),
        delayMs: options.delayMs,
        retryMs: options.retryMs,
        maxRetryMs: options.maxRetryMs,
        isFatal: (e) => optionsRef.current.isFatal?.(e) ?? false,
        onStatus: (s, e) => {
          setStatus(s)
          optionsRef.current.onStatus?.(s, e)
        },
      }),
    // The controller is created once per component instance.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  useEffect(() => {
    mounted.current = true
    live.add(controller as unknown as AnyController)
    installListeners()
    return () => {
      mounted.current = false
      // Leaving the page: write what is left. If that fails the controller stays registered
      // (and keeps retrying in the background) so the edit is not lost.
      void controller.flush().then((ok) => {
        if (ok && !mounted.current) live.delete(controller as unknown as AnyController)
      })
    }
  }, [controller])

  return { save: controller.schedule, flush: controller.flush, hasPending: controller.hasPending, discard: controller.discard, status }
}
