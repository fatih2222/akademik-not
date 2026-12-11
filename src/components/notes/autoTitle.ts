/** Derived titles for notes without one. */

const MAX = 60

/** First sentence or first ~60 chars of `text`, cut at a word boundary, with "…" when shortened. */
export function autoTitle(text: string): string {
  const t = text.replace(/\s+/g, ' ').trim()
  if (!t) return ''
  const m = /^.*?[.!?](?=\s|$)/.exec(t)
  const first = m ? m[0] : t
  if (first.length <= MAX) return first
  const cut = first.slice(0, MAX)
  const sp = cut.lastIndexOf(' ')
  const base = (sp > 20 ? cut.slice(0, sp) : cut).replace(/[\s,;:.\-–—]+$/, '')
  return `${base}…`
}

/** Title shown in lists: the stored title, else one derived from the text, else "". */
export function displayTitle(note: { title: string; plainText: string }): string {
  return note.title.trim() || autoTitle(note.plainText)
}
