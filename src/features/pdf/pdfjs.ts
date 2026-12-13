import * as pdfjs from 'pdfjs-dist'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl

/**
 * pdf.js needs binary resources (CMaps for CJK / legacy encodings, standard fonts for
 * non-embedded fonts, wasm image decoders). They are bundled as hashed Vite assets (the URL map
 * below is resolved at build time, so it works under any `base`, e.g. `/akademik-not/`) and served
 * to pdf.js through a custom BinaryDataFactory. Fetched files are kept in Cache Storage so that
 * documents using them keep rendering offline after first use.
 */
type Loader = () => Promise<string>

function byBasename(glob: Record<string, Loader>): Record<string, Loader> {
  const out: Record<string, Loader> = {}
  for (const [path, loader] of Object.entries(glob)) out[path.slice(path.lastIndexOf('/') + 1)] = loader
  return out
}

const RESOURCES: Record<string, Record<string, Loader>> = {
  cMapUrl: byBasename(
    import.meta.glob<string>('/node_modules/pdfjs-dist/cmaps/*.bcmap', { query: '?url', import: 'default' }),
  ),
  standardFontDataUrl: byBasename(
    import.meta.glob<string>('/node_modules/pdfjs-dist/standard_fonts/*.{pfb,ttf}', {
      query: '?url',
      import: 'default',
    }),
  ),
  wasmUrl: byBasename(
    import.meta.glob<string>('/node_modules/pdfjs-dist/wasm/*.{wasm,js}', { query: '?url', import: 'default' }),
  ),
}

const CACHE_NAME = 'pdfjs-assets-v1'

async function fetchCached(url: string): Promise<Uint8Array> {
  try {
    if (typeof caches !== 'undefined') {
      const cache = await caches.open(CACHE_NAME)
      let res = await cache.match(url)
      if (!res) {
        res = await fetch(url)
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        await cache.put(url, res.clone())
      }
      return new Uint8Array(await res.arrayBuffer())
    }
  } catch {
    /* fall through to a plain fetch */
  }
  const res = await fetch(url)
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return new Uint8Array(await res.arrayBuffer())
}

class BundledBinaryDataFactory {
  async fetch({ kind, filename }: { kind: string; filename: string }): Promise<Uint8Array> {
    const loader = RESOURCES[kind]?.[filename]
    if (!loader) throw new Error(`pdf.js resource not bundled: ${kind}/${filename}`)
    return fetchCached(await loader())
  }
}

/** Open a stored PDF blob. Caller owns the returned task (call `destroy()`). */
export async function openPdfBlob(blob: Blob) {
  const data = new Uint8Array(await blob.arrayBuffer())
  return pdfjs.getDocument({
    data,
    BinaryDataFactory: BundledBinaryDataFactory,
    useWorkerFetch: false,
    cMapPacked: true,
    // A scanned page with a gigantic embedded image would be decoded at full size and can exhaust a
    // tablet's memory; such images are skipped instead (30M pixels is far above normal scans).
    maxImageSize: 30_000_000,
  })
}

export type { PDFDocumentProxy }
export { pdfjs }
