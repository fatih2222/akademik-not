/**
 * Tag helpers. Tags are compared case-insensitively with Turkish rules
 * ("Işık" and "ışık" are the same tag, "Isık" is too; "I" lowercases to "ı").
 * Diacritics are intentionally NOT folded: "kor" and "kör" are different words.
 * The first spelling that was stored wins and is kept for display.
 */

/** Trims, strips leading "#", collapses inner whitespace. Returns "" for empty input. */
export function normalizeTag(raw: string): string {
  return raw.replace(/^[\s#]+/, '').replace(/\s+/g, ' ').trim()
}

/** Canonical comparison key of a tag. */
export function tagKey(tag: string): string {
  return normalizeTag(tag).toLocaleLowerCase('tr')
}

export function sameTag(a: string, b: string): boolean {
  return tagKey(a) === tagKey(b)
}

/** Removes duplicates (by key) keeping the first spelling and the original order. */
export function dedupeTags(tags: readonly string[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of tags) {
    const tag = normalizeTag(raw)
    if (!tag) continue
    const key = tagKey(tag)
    if (seen.has(key)) continue
    seen.add(key)
    out.push(tag)
  }
  return out
}

/** Returns the spelling of `raw` that is already known (existing tags), else the normalized input. */
export function canonicalTag(raw: string, known: readonly string[] = []): string {
  const tag = normalizeTag(raw)
  if (!tag) return ''
  const key = tagKey(tag)
  return known.find((k) => tagKey(k) === key) ?? tag
}

/**
 * Adds `raw` to `current` unless an equivalent tag is already present.
 * Existing spelling (from `known`) is adopted. Returns the same array when nothing changes.
 */
export function addTag(current: string[], raw: string, known: readonly string[] = []): string[] {
  const tag = canonicalTag(raw, known)
  if (!tag) return current
  if (current.some((t) => sameTag(t, tag))) return current
  return [...current, tag]
}

export function removeTag(current: string[], tag: string): string[] {
  return current.filter((t) => !sameTag(t, tag))
}

/** Union of two tag lists without equivalent duplicates. */
export function mergeTags(a: readonly string[], b: readonly string[], known: readonly string[] = []): string[] {
  return dedupeTags([...a, ...b.map((t) => canonicalTag(t, [...a, ...known]))])
}

export interface TagGroup {
  /** Display spelling: the most used variant. */
  tag: string
  /** Sum over all spellings. */
  count: number
  /** Every stored spelling of this tag. */
  variants: string[]
}

/** Groups raw `{tag,count}` rows by tag key; sorted by usage, then name (Turkish). */
export function groupTagVariants(rows: readonly { tag: string; count: number }[]): TagGroup[] {
  const map = new Map<string, { best: { tag: string; count: number }; count: number; variants: string[] }>()
  for (const row of rows) {
    const key = tagKey(row.tag)
    if (!key) continue
    const g = map.get(key)
    if (!g) {
      map.set(key, { best: row, count: row.count, variants: [row.tag] })
    } else {
      g.count += row.count
      g.variants.push(row.tag)
      if (row.count > g.best.count) g.best = row
    }
  }
  return [...map.values()]
    .map((g) => ({ tag: g.best.tag, count: g.count, variants: g.variants }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'tr'))
}
