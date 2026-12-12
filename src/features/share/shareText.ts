export interface SharedText {
  title?: string | null
  text?: string | null
  url?: string | null
}

const clean = (s: string | null | undefined) => (s ?? '').trim()

/** Builds the note body for shared title/text/url: title first, then text, then the URL unless the text already has it. */
export function buildShareNote({ title, text, url }: SharedText): string {
  const t = clean(title)
  const body = clean(text)
  const u = clean(url)
  const lines: string[] = []
  if (t && !body.startsWith(t) && t !== u) lines.push(t)
  if (body) lines.push(body)
  if (u && !body.includes(u)) lines.push(u)
  return lines.join('\n\n')
}

export function hasSharedText(s: SharedText): boolean {
  return buildShareNote(s) !== ''
}
