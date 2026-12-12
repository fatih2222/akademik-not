/** Derived titles for notes without one. */

const MAX = 120

/** Words whose trailing dot does not end a sentence (compared lower-cased, Turkish locale). */
const ABBREVIATIONS = new Set([
  'bkz', 'bk', 's', 'ss', 'sf', 'vb', 'vs', 'vd', 'vb', 'dr', 'prof', 'doç', 'yrd', 'öğr', 'örn', 'no', 'çev', 'ed',
  'bs', 'md', 'yy', 'cf', 'cilt', 'c', 'böl', 'krş', 'age', 'agm', 'a.g.e', 'mö', 'ms', 'tdv', 'st', 'sn',
])

/** Index just after the first real sentence end in `t`, or -1. Skips numbering, abbreviations, initials. */
function sentenceEnd(t: string): number {
  const re = /[.!?]+(?=\s|$)/g
  let m: RegExpExecArray | null
  while ((m = re.exec(t))) {
    const end = m.index + m[0].length
    if (m[0].includes('!') || m[0].includes('?')) return end
    const word = /([\p{L}\p{N}.]+)$/u.exec(t.slice(0, m.index))?.[1] ?? ''
    const lower = word.toLocaleLowerCase('tr')
    if (word === '') continue
    if (/^\d+(\.\d+)*$/.test(word)) continue // "1.", "2.3." numbering, decimals, dates
    if (/^[ivxlcdm]+$/i.test(word) && word === word.toUpperCase()) continue // "I." "IV."
    if (ABBREVIATIONS.has(lower)) continue
    if (/^\p{Lu}$/u.test(word)) continue // initials: "A. Toynbee"
    if (/^\p{L}(\.\p{L})+$/u.test(word)) continue // "a.g.e"
    return end
  }
  return -1
}

/** First line of `text`; when that line is longer than `MAX`, only up to its first real sentence end; capped with "…". */
export function autoTitle(text: string): string {
  const line = text.split(/\r?\n/).map((l) => l.replace(/\s+/g, ' ').trim()).find(Boolean) ?? ''
  if (!line) return ''
  let first = line
  if (line.length > MAX) {
    const end = sentenceEnd(line)
    if (end > 0) first = line.slice(0, end)
  }
  if (first.length <= MAX) return first
  const cut = first.slice(0, MAX)
  const sp = cut.lastIndexOf(' ')
  const base = (sp > 20 ? cut.slice(0, sp) : cut).replace(/[\s,;:.\-–—]+$/, '')
  return `${base}…`
}

/** First real sentence of the whole text (the pre-line-based title form, still found on older notes). */
export function firstSentence(text: string): string {
  const t = text.replace(/\s+/g, ' ').trim()
  const end = sentenceEnd(t)
  return end > 0 ? t.slice(0, end) : t
}

/**
 * Title and body for a freshly typed note. When the text has several lines and its first line is
 * a complete title, the title is that line and the body is only the remaining lines (no repetition).
 * Otherwise the body stays the whole text.
 */
export function splitTitleBody(text: string): { title: string; body: string } {
  const body = text.trim()
  const lines = body.split(/\r?\n/)
  const first = lines[0].replace(/\s+/g, ' ').trim()
  const rest = lines.slice(1).join('\n').trim()
  const title = autoTitle(body)
  if (first && rest && title === first) return { title, body: rest }
  return { title, body }
}

/** Title shown in lists: the stored title, else one derived from the text, else "". */
export function displayTitle(note: { title: string; plainText: string }): string {
  return note.title.trim() || autoTitle(note.plainText)
}
