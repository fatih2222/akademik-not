export interface TextItemLike {
  str?: string
  hasEOL?: boolean
}

/** Join pdf.js text items into readable text, honouring end-of-line markers. */
export function joinTextItems(items: readonly TextItemLike[]): string {
  let out = ''
  for (const item of items) {
    if (typeof item.str !== 'string') continue // marked-content entries
    out += item.str
    if (item.hasEOL) out += '\n'
  }
  return out
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}
