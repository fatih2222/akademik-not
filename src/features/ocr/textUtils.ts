/** Pure helpers for turning OCR lines into flowing quote text. */

export interface OcrLine {
  text: string
  /** True when a paragraph break precedes this line. */
  paragraphStart: boolean
}

/** Split raw OCR text into lines; blank lines become paragraph starts on the following line. */
export function parseOcrLines(raw: string): OcrLine[] {
  const out: OcrLine[] = []
  let gap = false
  for (const l of raw.replace(/\r/g, '').split('\n')) {
    const t = l.replace(/\s+/g, ' ').trim()
    if (!t) {
      gap = out.length > 0
      continue
    }
    out.push({ text: t, paragraphStart: gap })
    gap = false
  }
  return out
}

/** Join lines into flowing text: repairs hyphenated breaks, keeps paragraph breaks as blank lines. */
export function joinLines(lines: readonly OcrLine[]): string {
  let result = ''
  lines.forEach((line, i) => {
    const t = line.text.trim()
    if (!t) return
    if (i === 0 || !result) {
      result = t
    } else if (line.paragraphStart) {
      result += '\n\n' + t
    } else if (/[\p{L}]-$/u.test(result) && /^\p{Ll}/u.test(t)) {
      result = result.slice(0, -1) + t
    } else {
      result += ' ' + t
    }
  })
  return result
}

/** Convenience: raw OCR text to flowing text. */
export function flowText(raw: string): string {
  return joinLines(parseOcrLines(raw))
}
