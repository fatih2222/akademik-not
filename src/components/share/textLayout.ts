/** Pure text layout helpers for the quote card. No DOM access: text width is injected. */

export type Measure = (text: string) => number

/** Collapses whitespace and trims; keeps nothing else. */
export function normalizeQuote(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

/** Splits one word that is wider than maxWidth into pieces that each fit. */
function breakWord(word: string, maxWidth: number, measure: Measure): string[] {
  const pieces: string[] = []
  let current = ''
  for (const ch of word) {
    const next = current + ch
    if (current && measure(next) > maxWidth) {
      pieces.push(current)
      current = ch
    } else {
      current = next
    }
  }
  if (current) pieces.push(current)
  return pieces
}

/**
 * Greedy word wrap. Explicit newlines start a new paragraph line.
 * Words wider than maxWidth are broken by character.
 */
export function wrapText(text: string, maxWidth: number, measure: Measure): string[] {
  if (!text.trim()) return []
  const lines: string[] = []
  for (const paragraph of text.split(/\n/)) {
    const words = paragraph.split(/\s+/).filter(Boolean)
    if (words.length === 0) {
      lines.push('')
      continue
    }
    let line = ''
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word
      if (measure(candidate) <= maxWidth) {
        line = candidate
        continue
      }
      if (line) lines.push(line)
      if (measure(word) <= maxWidth) {
        line = word
      } else {
        const pieces = breakWord(word, maxWidth, measure)
        lines.push(...pieces.slice(0, -1))
        line = pieces[pieces.length - 1] ?? ''
      }
    }
    if (line) lines.push(line)
  }
  return lines
}

export interface FitOptions {
  maxWidth: number
  maxHeight: number
  minSize: number
  maxSize: number
  /** Multiplier applied to font size to get the line height. */
  lineHeightRatio: number
  /** Returns a measure function for a given font size. */
  measureAt: (size: number) => Measure
  /** Hard cap on lines; the last line gets an ellipsis when text is cut. */
  maxLines?: number
}

export interface FitResult {
  fontSize: number
  lineHeight: number
  lines: string[]
  truncated: boolean
}

const ELLIPSIS = '…'

/** Shrinks text to the last allowed line, appending an ellipsis that still fits. */
function truncateLines(lines: string[], maxWidth: number, measure: Measure): string[] {
  const kept = lines.slice()
  const last = kept.length - 1
  let s = kept[last].replace(/\s+$/, '')
  while (s && measure(s + ELLIPSIS) > maxWidth) s = s.slice(0, -1).replace(/\s+$/, '')
  kept[last] = s + ELLIPSIS
  return kept
}

/**
 * Finds the largest font size (in steps of 2) at which the wrapped text fits the box.
 * If even minSize does not fit, the text is cut and ellipsized.
 */
export function fitText(text: string, opts: FitOptions): FitResult {
  const { maxWidth, maxHeight, minSize, maxSize, lineHeightRatio, measureAt } = opts
  const layoutAt = (size: number) => {
    const measure = measureAt(size)
    const lineHeight = Math.round(size * lineHeightRatio)
    const lines = wrapText(text, maxWidth, measure)
    const capacity = Math.max(1, Math.floor(maxHeight / lineHeight))
    return { measure, lineHeight, lines, capacity: Math.min(capacity, opts.maxLines ?? capacity) }
  }

  for (let size = maxSize; size >= minSize; size -= 2) {
    const { lineHeight, lines, capacity } = layoutAt(size)
    if (lines.length <= capacity) return { fontSize: size, lineHeight, lines, truncated: false }
  }

  const { measure, lineHeight, lines, capacity } = layoutAt(minSize)
  if (lines.length <= capacity) return { fontSize: minSize, lineHeight, lines, truncated: false }
  const cut = lines.slice(0, capacity)
  return { fontSize: minSize, lineHeight, lines: truncateLines(cut, maxWidth, measure), truncated: true }
}
