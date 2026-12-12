/**
 * Prints an HTML string through the browser's print dialog ("PDF olarak kaydet" on Android/desktop Chrome).
 * Uses a hidden same-origin iframe so the app is never navigated away; falls back to a new window.
 */

const CLEANUP_FALLBACK_MS = 120_000

/** Resolves when fonts and images of the document are ready (never rejects, never hangs long). */
async function waitForAssets(doc: Document): Promise<void> {
  const tasks: Promise<unknown>[] = []
  if (doc.fonts?.ready) tasks.push(doc.fonts.ready)
  for (const img of Array.from(doc.images)) {
    if (!img.complete) tasks.push(new Promise((r) => { img.onload = img.onerror = () => r(null) }))
  }
  await Promise.race([Promise.allSettled(tasks), new Promise((r) => window.setTimeout(r, 3000))])
}

function printInIframe(html: string, title: string): Promise<boolean> {
  return new Promise((resolve) => {
    const frame = document.createElement('iframe')
    frame.setAttribute('aria-hidden', 'true')
    frame.title = title
    // Off-screen but laid out (display:none would give an empty print on some engines).
    frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:794px;height:1123px;border:0;opacity:0;pointer-events:none'
    let done = false
    const cleanup = () => {
      if (done) return
      done = true
      frame.remove()
    }
    frame.addEventListener('load', () => {
      void (async () => {
        const win = frame.contentWindow
        if (!win || typeof win.print !== 'function') {
          cleanup()
          resolve(false)
          return
        }
        try {
          await waitForAssets(win.document)
          win.addEventListener('afterprint', () => window.setTimeout(cleanup, 500))
          window.setTimeout(cleanup, CLEANUP_FALLBACK_MS)
          win.focus()
          win.print()
          resolve(true)
        } catch {
          cleanup()
          resolve(false)
        }
      })()
    })
    frame.srcdoc = html
    document.body.appendChild(frame)
  })
}

function printInWindow(html: string): boolean {
  const win = window.open('', '_blank')
  if (!win) return false
  win.document.open()
  win.document.write(html)
  win.document.close()
  const go = () => {
    win.focus()
    win.print()
  }
  if (win.document.readyState === 'complete') window.setTimeout(go, 300)
  else win.addEventListener('load', () => window.setTimeout(go, 300))
  return true
}

/** Opens the print dialog for `html`. Throws when no printing route is available. */
export async function printHtml(html: string, title: string): Promise<void> {
  if (await printInIframe(html, title)) return
  if (printInWindow(html)) return
  throw new Error('Yazdırma başlatılamadı.')
}
