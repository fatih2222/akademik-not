import { autoTitle, firstSentence } from './autoTitle'
/** Display-only helpers for note list items. Never used to modify stored content. */

const norm = (s: string) => s.replace(/\s+/g, ' ').trim()

/**
 * True when the title is an automatic one that just repeats the start of the body (its first
 * sentence, possibly cut with an ellipsis). A typed title that happens to be the body's first
 * word(s), like "Etik" over "Etik, ahlakın…", is still shown.
 */
export function titleRepeatsBody(title: string, body: string): boolean {
  const t = norm(title).replace(/…$/, '').toLocaleLowerCase('tr')
  if (!t) return true
  const b = norm(body).toLocaleLowerCase('tr')
  if (!b.startsWith(t)) return false
  if (/…$/.test(norm(title))) return true
  const lower = (x: string) => norm(x).toLocaleLowerCase('tr')
  return lower(autoTitle(body)) === t || lower(firstSentence(body)) === t
}

/** What a list item shows: an optional title line plus the body text. */
export function noteDisplayParts(
  note: { title: string; plainText: string },
  displayTitle: string,
): { title: string | null; body: string } {
  const body = norm(note.plainText)
  const title = norm(displayTitle)
  if (!body) return { title: title || null, body: '' }
  return { title: titleRepeatsBody(title, body) ? null : title, body }
}
