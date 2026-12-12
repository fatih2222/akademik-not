export interface SharePayload {
  title: string
  text: string
  url: string
  files: File[]
}

const SHARE_CACHE = 'share-target'

/** Reads (and deletes) a payload stashed by public/share-target-sw.js. Null when missing or expired. */
export async function takeSharePayload(id: string): Promise<SharePayload | null> {
  if (typeof caches === 'undefined' || !/^[a-z0-9]+$/i.test(id)) return null
  const cache = await caches.open(SHARE_CACHE)
  const base = new URL(`share-payload/${id}/`, new URL(import.meta.env.BASE_URL, location.origin)).href
  const metaRes = await cache.match(base + 'meta')
  if (!metaRes) return null
  const meta = (await metaRes.json()) as { title?: string; text?: string; url?: string; files?: number }
  const files: File[] = []
  for (let i = 0; i < (meta.files ?? 0); i++) {
    const res = await cache.match(`${base}file/${i}`)
    if (!res) continue
    const name = decodeURIComponent(res.headers.get('X-File-Name') ?? 'paylasilan.pdf')
    const blob = await res.blob()
    files.push(new File([blob], name, { type: blob.type || 'application/pdf' }))
  }
  const keys = await cache.keys()
  await Promise.all(keys.filter((k) => k.url.startsWith(base)).map((k) => cache.delete(k)))
  return { title: meta.title ?? '', text: meta.text ?? '', url: meta.url ?? '', files }
}
