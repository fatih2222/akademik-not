// Web Share Target handler, loaded into the generated service worker via workbox importScripts.
// Android posts shared text/files here; we stash them in a Cache and redirect to the app's /share page.
const SHARE_CACHE = 'share-target'

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'POST') return
  const scope = self.registration.scope
  if (req.url.split('?')[0] !== scope + 'share-target') return
  event.respondWith(handleShare(req, scope))
})

async function handleShare(req, scope) {
  try {
    const form = await req.formData()
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8)
    const cache = await caches.open(SHARE_CACHE)
    const field = (k) => (typeof form.get(k) === 'string' ? form.get(k) : '')
    const files = form.getAll('files').filter((f) => typeof f !== 'string')
    const meta = { title: field('title'), text: field('text'), url: field('url'), files: files.length, at: Date.now() }
    await cache.put(scope + 'share-payload/' + id + '/meta', new Response(JSON.stringify(meta), { headers: { 'Content-Type': 'application/json' } }))
    for (let i = 0; i < files.length; i++) {
      const f = files[i]
      await cache.put(
        scope + 'share-payload/' + id + '/file/' + i,
        new Response(f, { headers: { 'Content-Type': f.type || 'application/pdf', 'X-File-Name': encodeURIComponent(f.name || 'paylasilan.pdf') } }),
      )
    }
    return Response.redirect(scope + 'share?id=' + id, 303)
  } catch {
    return Response.redirect(scope + 'share?hata=1', 303)
  }
}
