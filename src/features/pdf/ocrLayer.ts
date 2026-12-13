import type { OcrWord } from '../../data'

let measureCtx: CanvasRenderingContext2D | null | undefined

function measure(text: string, fontPx: number): number {
  if (measureCtx === undefined) measureCtx = document.createElement('canvas').getContext('2d')
  if (!measureCtx) return 0
  measureCtx.font = `${fontPx}px sans-serif`
  return measureCtx.measureText(text).width
}

/**
 * Selectable (transparent) text layer for an OCR'd page: one absolutely positioned span per recognised
 * word, stretched to the word's box. It has the same shape as the pdf.js text layer (a container of
 * spans), so selection, highlighting and in-page search work on it unchanged.
 */
export function buildOcrTextLayer(
  words: readonly OcrWord[],
  widthPx: number,
  heightPx: number,
  classNames: { layer: string; end: string },
  totalScale: number,
): HTMLDivElement {
  const container = document.createElement('div')
  container.className = classNames.layer
  container.dataset.ocr = ''
  container.style.setProperty('--total-scale-factor', String(totalScale))
  const frag = document.createDocumentFragment()
  for (const w of words) {
    const span = document.createElement('span')
    // The trailing space keeps words apart when the selection is read back as text.
    span.textContent = `${w.t} `
    const boxW = w.w * widthPx
    const boxH = w.h * heightPx
    const font = Math.max(4, boxH)
    const natural = measure(w.t, font)
    const sx = natural > 0 ? Math.min(5, Math.max(0.2, boxW / natural)) : 1
    span.style.left = `${w.x * widthPx}px`
    span.style.top = `${w.y * heightPx}px`
    span.style.fontSize = `${font}px`
    span.style.transform = `scaleX(${sx})`
    frag.append(span)
  }
  container.append(frag)
  const end = document.createElement('div')
  end.className = classNames.end
  container.append(end)
  return container
}
