/**
 * Page-level text recognition with the lazy tesseract.js worker (Turkish + English), shared with the
 * photo dialog's setup. A worker is created on demand and must be released with `closePageOcr()`.
 */
import { wordsFromBlocks, type RawWord } from './ocrWords'

interface TesseractWorker {
  recognize: (
    image: HTMLCanvasElement,
    options?: object,
    output?: object,
  ) => Promise<{ data: { text: string; blocks?: Parameters<typeof wordsFromBlocks>[0] } }>
  terminate: () => Promise<unknown>
}

let worker: Promise<TesseractWorker> | null = null

function getWorker(): Promise<TesseractWorker> {
  if (!worker) {
    const p = import('tesseract.js').then((m) => m.createWorker(['tur', 'eng'], 1) as unknown as Promise<TesseractWorker>)
    p.catch(() => {
      if (worker === p) worker = null
    })
    worker = p
  }
  return worker
}

export interface PageOcrResult {
  text: string
  words: RawWord[]
}

/** Recognise one page image (greyscale canvas). Rejects when the language data cannot be loaded. */
export async function recognizePageCanvas(canvas: HTMLCanvasElement): Promise<PageOcrResult> {
  const w = await getWorker()
  const res = await w.recognize(canvas, {}, { text: true, blocks: true })
  return { text: res.data.text ?? '', words: wordsFromBlocks(res.data.blocks) }
}

/** Free the worker (and its memory). Safe to call when none exists. */
export function closePageOcr(): void {
  const w = worker
  worker = null
  void w?.then((x) => x.terminate()).catch(() => {})
}
