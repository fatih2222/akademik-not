const TR_FOLD: Record<string, string> = { ı: 'i', ç: 'c', ğ: 'g', ö: 'o', ş: 's', ü: 'u' }

/** Turkish-insensitive fold: lowercase (tr rules), ASCII letters, no combining marks. */
export function foldTurkish(s: string): string {
  return s
    .toLocaleLowerCase('tr')
    .replace(/[ıçğöşü]/g, (c) => TR_FOLD[c])
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
}

/** True when every whitespace-separated word of `query` occurs in one of the fields (folded). */
export function matchesQuery(fields: Array<string | undefined>, query: string): boolean {
  const words = foldTurkish(query).split(/\s+/).filter(Boolean)
  if (words.length === 0) return true
  const hay = foldTurkish(fields.filter(Boolean).join(' \n '))
  return words.every((w) => hay.includes(w))
}

/** ASCII file-name slug of a title, e.g. "Varlık ve Zaman" -> "varlik-ve-zaman". */
export function slugify(title: string, fallback = 'kaynak', maxLength = 60): string {
  const slug = foldTurkish(title)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLength)
    .replace(/-+$/g, '')
  return slug || fallback
}

/** Locale for upper-casing a name: Turkish only when it contains Turkish-specific letters. */
export function nameLocale(text: string): 'tr' | 'en' {
  return /[çğıöşüÇĞİÖŞÜ]/.test(text) ? 'tr' : 'en'
}
