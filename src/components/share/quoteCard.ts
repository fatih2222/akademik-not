import { fitText, normalizeQuote } from './textLayout'

export const CARD_WIDTH = 1080
export const CARD_HEIGHT = 1350

export type QuoteCardStyleId = 'paper' | 'night' | 'sepia'

export interface QuoteCardStyle {
  id: QuoteCardStyleId
  label: string
  bg: string
  text: string
  muted: string
  accent: string
}

export const QUOTE_CARD_STYLES: QuoteCardStyle[] = [
  { id: 'paper', label: 'Kağıt', bg: '#f6efdf', text: '#2a241c', muted: '#6f6657', accent: '#9a7b45' },
  { id: 'night', label: 'Gece', bg: '#15171c', text: '#ece6d6', muted: '#9d978a', accent: '#c9a463' },
  { id: 'sepia', label: 'Sepya', bg: '#e6cfa3', text: '#3f2c17', muted: '#6b5230', accent: '#8a5a2b' },
]

export interface QuoteCardInput {
  text: string
  bookTitle?: string
  authors?: string[]
  page?: number
}

const PAD = 110
const INNER_WIDTH = CARD_WIDTH - PAD * 2
const QUOTE_TOP = 170
const QUOTE_BOTTOM = 1010
const RULE_Y = 1070
const ATTR_Y = 1110
const ATTR_MAX_HEIGHT = 100
const ATTR_SIZE = 34
const ATTR_LINE_RATIO = 1.35
const MARK_Y = 1250
const MARK_SIZE = 26
const FAMILY = "'Literata Variable', Georgia, 'Iowan Old Style', serif"

/** "— Yazar, Kitap, s. N"; parts that are missing are skipped. Null when there is nothing to show. */
export function quoteAttribution(input: Pick<QuoteCardInput, 'bookTitle' | 'authors' | 'page'>): string | null {
  const parts = [
    input.authors?.map((a) => a.trim()).filter(Boolean).join(', '),
    input.bookTitle?.trim(),
    input.page && input.page > 0 ? `s. ${input.page}` : undefined,
  ].filter((p): p is string => !!p)
  return parts.length ? `— ${parts.join(', ')}` : null
}

async function loadFonts(): Promise<void> {
  try {
    await document.fonts.load(`48px ${FAMILY}`)
  } catch {
    // Font face not available: canvas falls back to the generic serif.
  }
  await document.fonts.ready
}

function font(size: number): string {
  return `400 ${size}px ${FAMILY}`
}

/** Draws the quote card onto the canvas at CARD_WIDTH x CARD_HEIGHT. */
export async function renderQuoteCard(
  canvas: HTMLCanvasElement,
  input: QuoteCardInput,
  styleId: QuoteCardStyleId,
): Promise<void> {
  await loadFonts()
  const style = QUOTE_CARD_STYLES.find((s) => s.id === styleId) ?? QUOTE_CARD_STYLES[0]
  canvas.width = CARD_WIDTH
  canvas.height = CARD_HEIGHT
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas 2D context kullanılamıyor')

  const measureAt = (size: number) => (s: string) => {
    ctx.font = font(size)
    return ctx.measureText(s).width
  }

  // Background and thin frame.
  ctx.fillStyle = style.bg
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT)
  ctx.strokeStyle = style.accent
  ctx.globalAlpha = 0.35
  ctx.lineWidth = 2
  ctx.strokeRect(40, 40, CARD_WIDTH - 80, CARD_HEIGHT - 80)
  ctx.globalAlpha = 1

  ctx.textBaseline = 'middle'
  ctx.textAlign = 'left'

  // Quote, auto-sized to the box.
  const text = normalizeQuote(input.text)
  if (text) {
    const quote = fitText(`“${text}”`, {
      maxWidth: INNER_WIDTH,
      maxHeight: QUOTE_BOTTOM - QUOTE_TOP,
      minSize: 36,
      maxSize: 84,
      lineHeightRatio: 1.42,
      measureAt,
    })
    const blockHeight = quote.lines.length * quote.lineHeight
    const top = QUOTE_TOP + (QUOTE_BOTTOM - QUOTE_TOP - blockHeight) / 2
    ctx.font = font(quote.fontSize)
    ctx.fillStyle = style.text
    quote.lines.forEach((line, i) => {
      ctx.fillText(line, PAD, top + i * quote.lineHeight + quote.lineHeight / 2)
    })
  }

  // Attribution.
  const attribution = quoteAttribution(input)
  if (attribution) {
    ctx.fillStyle = style.accent
    ctx.fillRect(PAD, RULE_Y, 80, 4)
    const attr = fitText(attribution, {
      maxWidth: INNER_WIDTH,
      maxHeight: ATTR_MAX_HEIGHT,
      minSize: ATTR_SIZE,
      maxSize: ATTR_SIZE,
      lineHeightRatio: ATTR_LINE_RATIO,
      measureAt,
      maxLines: 2,
    })
    ctx.font = font(attr.fontSize)
    ctx.fillStyle = style.muted
    attr.lines.forEach((line, i) => {
      ctx.fillText(line, PAD, ATTR_Y + i * attr.lineHeight + attr.lineHeight / 2)
    })
  }

  // Tiny app mark.
  ctx.font = font(MARK_SIZE)
  ctx.fillStyle = style.muted
  ctx.fillText('Akademik Not', PAD, MARK_Y)
}

/** PNG blob of the already-drawn canvas. */
export function canvasToPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('PNG üretilemedi'))), 'image/png')
  })
}
