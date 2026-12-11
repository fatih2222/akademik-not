/** Canvas helpers: load, rotate, downscale, crop and contrast-boost a photo before OCR. */

const MAX_SIDE = 2000

export interface CropRect {
  /** Fractions (0..1) of the rotated image. */
  x: number
  y: number
  w: number
  h: number
}

export async function loadImage(file: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    return img
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** Draw the image rotated by `quarterTurns` * 90deg, downscaled so the long side is <= 2000px. */
export function renderRotated(img: HTMLImageElement, quarterTurns: number): HTMLCanvasElement {
  const turns = ((quarterTurns % 4) + 4) % 4
  const sw = img.naturalWidth
  const sh = img.naturalHeight
  const scale = Math.min(1, MAX_SIDE / Math.max(sw, sh))
  const w = Math.round(sw * scale)
  const h = Math.round(sh * scale)
  const canvas = document.createElement('canvas')
  const swap = turns % 2 === 1
  canvas.width = swap ? h : w
  canvas.height = swap ? w : h
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('canvas')
  ctx.translate(canvas.width / 2, canvas.height / 2)
  ctx.rotate((turns * Math.PI) / 2)
  ctx.drawImage(img, -w / 2, -h / 2, w, h)
  return canvas
}

/** Crop (optional) then convert to grayscale with a linear contrast stretch. */
export function preprocess(source: HTMLCanvasElement, crop: CropRect | null): HTMLCanvasElement {
  const sx = crop ? Math.round(crop.x * source.width) : 0
  const sy = crop ? Math.round(crop.y * source.height) : 0
  const sw = crop ? Math.max(1, Math.round(crop.w * source.width)) : source.width
  const sh = crop ? Math.max(1, Math.round(crop.h * source.height)) : source.height
  const out = document.createElement('canvas')
  out.width = sw
  out.height = sh
  const ctx = out.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('canvas')
  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, sw, sh)
  const data = ctx.getImageData(0, 0, sw, sh)
  const px = data.data
  const hist = new Uint32Array(256)
  for (let i = 0; i < px.length; i += 4) {
    const g = Math.round(px[i] * 0.299 + px[i + 1] * 0.587 + px[i + 2] * 0.114)
    px[i] = g
    hist[g]++
  }
  // Stretch between the 1st and 99th percentile.
  const total = sw * sh
  let lo = 0
  let hi = 255
  let acc = 0
  while (lo < 255 && (acc += hist[lo]) < total * 0.01) lo++
  acc = 0
  while (hi > 0 && (acc += hist[hi]) < total * 0.01) hi--
  const range = Math.max(1, hi - lo)
  for (let i = 0; i < px.length; i += 4) {
    const v = Math.max(0, Math.min(255, ((px[i] - lo) * 255) / range))
    px[i] = px[i + 1] = px[i + 2] = v
  }
  ctx.putImageData(data, 0, 0)
  return out
}
