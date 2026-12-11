/** `#kelime` tokens in free text (Turkish letters allowed). */
const TAG_RE = /(^|[\s(])#([\p{L}\p{N}_-]+)/gu

/** Lowercased (Turkish rules), deduped tags found in `text`. */
export function parseHashtags(text: string): string[] {
  const out: string[] = []
  for (const m of text.matchAll(TAG_RE)) {
    const t = m[2].replace(/[-_]+$/, '').toLocaleLowerCase('tr')
    if (t && !/^\d+$/.test(t) && !out.includes(t)) out.push(t)
  }
  return out
}

/** The hashtag being typed at the end of `text` (without "#"), or null. */
export function activeHashtag(text: string): string | null {
  const m = /(?:^|[\s(])#([\p{L}\p{N}_-]*)$/u.exec(text)
  return m ? m[1] : null
}

/** Replaces the trailing partial hashtag with the full `tag` and a space. */
export function completeHashtag(text: string, tag: string): string {
  return text.replace(/#[\p{L}\p{N}_-]*$/u, `#${tag} `)
}

export function suggestTags(all: readonly string[], partial: string, limit = 5): string[] {
  const p = partial.toLocaleLowerCase('tr')
  return all.filter((t) => t.toLocaleLowerCase('tr').startsWith(p) && t.toLocaleLowerCase('tr') !== p).slice(0, limit)
}
