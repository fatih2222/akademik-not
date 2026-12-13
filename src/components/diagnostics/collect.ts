import { readErrorLog } from './errorLog'

declare const __APP_BUILD__: string

/** Gathers a plain-text report about the app version, service worker, caches and database. */
export async function collectDiagnostics(): Promise<string> {
  const lines: string[] = []
  const add = (k: string, v: unknown) => lines.push(`${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`)
  add('Sürüm', typeof __APP_BUILD__ === 'string' ? __APP_BUILD__ : 'bilinmiyor')
  add('Zaman', new Date().toISOString())
  add('Tarayıcı', navigator.userAgent)
  // The CSS size the app really gets (differs between a Chrome tab and the installed app).
  add('Ekran', `${window.innerWidth}×${window.innerHeight} · DPR ${window.devicePixelRatio} · ekran ${screen.width}×${screen.height} · yazı ${getComputedStyle(document.documentElement).fontSize}`)
  add('Açılış', matchMedia('(display-mode: standalone)').matches ? 'uygulama (ana ekrandan)' : 'tarayıcı sekmesi')
  add('Ekran modu', matchMedia('(display-mode: standalone)').matches ? 'uygulama (standalone)' : 'tarayıcı sekmesi')
  add('Çevrim içi', navigator.onLine)
  try {
    const regs = (await navigator.serviceWorker?.getRegistrations?.()) ?? []
    add(
      'Servis işçileri',
      regs.map((r) => ({
        scope: r.scope,
        active: r.active?.state ?? null,
        waiting: r.waiting?.state ?? null,
        installing: r.installing?.state ?? null,
      })),
    )
    add('Bu sayfayı yöneten SW', navigator.serviceWorker?.controller?.scriptURL ?? 'yok')
  } catch (e) {
    add('Servis işçileri', `hata: ${String(e)}`)
  }
  try {
    const keys = await caches.keys()
    const sizes = await Promise.all(keys.map(async (k) => `${k} (${(await (await caches.open(k)).keys()).length})`))
    add('Önbellekler', sizes)
  } catch (e) {
    add('Önbellekler', `hata: ${String(e)}`)
  }
  try {
    add('Veritabanları', (await indexedDB.databases?.()) ?? 'desteklenmiyor')
  } catch (e) {
    add('Veritabanları', `hata: ${String(e)}`)
  }
  try {
    const { db } = await import('../../data')
    await db.open()
    const counts: Record<string, number> = {}
    for (const t of db.tables) counts[t.name] = await t.count()
    add('Veritabanı (açık)', { verno: db.verno, counts })
  } catch (e) {
    add('Veritabanı açılamadı', e instanceof Error ? `${e.name}: ${e.message}` : String(e))
  }
  try {
    const est = await navigator.storage?.estimate?.()
    const persisted = await navigator.storage?.persisted?.()
    add('Depolama', { usageMB: est?.usage ? Math.round(est.usage / 1e6) : null, quotaMB: est?.quota ? Math.round(est.quota / 1e6) : null, persisted })
  } catch {
    /* ignore */
  }
  const errors = readErrorLog()
  lines.push(`Son hatalar (${errors.length}):`)
  for (const e of errors.slice(-10)) lines.push(`  ${new Date(e.at).toISOString()} ${e.path} — ${e.message}`)
  return lines.join('\n')
}
