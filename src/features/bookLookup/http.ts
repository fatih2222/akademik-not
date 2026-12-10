import type { LookupOptions } from './types'

export const DEFAULT_TIMEOUT_MS = 8000

function resolveFetch(opts: LookupOptions): typeof fetch {
  const fetchFn = opts.fetchImpl ?? globalThis.fetch
  if (typeof fetchFn !== 'function') {
    throw new TypeError('fetch is not available in this environment; pass fetchImpl')
  }
  return fetchFn
}

/**
 * Runs one GET request with a timeout and the caller's abort signal.
 * Network errors, timeouts, aborts, bad status and bad bodies all resolve to null.
 */
async function request<T>(
  url: string,
  opts: LookupOptions,
  accept: string,
  read: (res: Response) => Promise<T | null>,
): Promise<T | null> {
  const fetchFn = resolveFetch(opts)
  if (opts.signal?.aborted) return null

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? DEFAULT_TIMEOUT_MS)
  const onAbort = () => controller.abort()
  opts.signal?.addEventListener('abort', onAbort, { once: true })

  try {
    const res = await fetchFn(url, { signal: controller.signal, headers: { Accept: accept } })
    return await read(res)
  } catch {
    return null
  } finally {
    clearTimeout(timer)
    opts.signal?.removeEventListener('abort', onAbort)
  }
}

export function requestJson(url: string, opts: LookupOptions): Promise<unknown> {
  return request(url, opts, 'application/json', async (res) => (res.ok ? ((await res.json()) as unknown) : null))
}

export function requestImageBlob(url: string, opts: LookupOptions): Promise<Blob | null> {
  return request(url, opts, 'image/*', async (res) => {
    if (!res.ok) return null
    const type = res.headers.get('content-type') ?? ''
    if (!type.startsWith('image/')) return null
    const blob = await res.blob()
    return blob.size > 0 ? blob : null
  })
}
