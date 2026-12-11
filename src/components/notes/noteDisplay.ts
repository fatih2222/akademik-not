/** Display-only helpers for note list items. Never used to modify stored content. */

const norm = (s: string) => s.replace(/\s+/g, ' ').trim()

/** Removes `#tag` tokens that are shown as tag chips; other hashtags stay. */
export function stripShownHashtags(text: string, tags: readonly string[]): string {
  if (tags.length === 0) return norm(text)
  const shown = new Set(tags.map((t) => t.toLocaleLowerCase('tr')))
  const out = text.replace(/(^|[\s(])#([\p{L}\p{N}_-]+)/gu, (m, pre: string, tag: string) => {
    const t = tag.replace(/[-_]+$/, '').toLocaleLowerCase('tr')
    return shown.has(t) ? pre : m
  })
  return norm(out)
}

/** True when the title just repeats the start of the body (auto titles are the first sentence). */
export function titleRepeatsBody(title: string, body: string): boolean {
  const t = norm(title).replace(/…$/, '').toLocaleLowerCase('tr')
  if (!t) return true
  return norm(body).toLocaleLowerCase('tr').startsWith(t)
}

/** What a list item shows: an optional title line plus the (tag-free) body text. */
export function noteDisplayParts(
  note: { title: string; plainText: string; tags: readonly string[] },
  displayTitle: string,
): { title: string | null; body: string } {
  const body = stripShownHashtags(note.plainText, note.tags)
  const title = stripShownHashtags(displayTitle, note.tags)
  if (!body) return { title: title || null, body: '' }
  return { title: titleRepeatsBody(title, body) ? null : title, body }
}
