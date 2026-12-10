/** Helpers for reading loosely typed provider JSON. */

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function text(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const t = value.trim()
  return t || undefined
}

export function finiteNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined
}

/** Array of strings, or of objects with a `name` field (Open Library style). */
export function nameList(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const out: string[] = []
  for (const item of value) {
    const name = typeof item === 'string' ? text(item) : isRecord(item) ? text(item.name) : undefined
    if (name) out.push(name)
  }
  return out
}

/** First 4-digit year that looks like a publication year. */
export function parseYear(value: unknown): number | undefined {
  const raw = typeof value === 'number' ? String(value) : typeof value === 'string' ? value : ''
  const match = /\b(1[5-9]\d{2}|20\d{2}|21\d{2})\b/.exec(raw)
  return match ? Number(match[1]) : undefined
}

const LANGUAGE_CODES: Record<string, string> = {
  eng: 'en',
  tur: 'tr',
  ger: 'de',
  deu: 'de',
  fre: 'fr',
  fra: 'fr',
  spa: 'es',
  ita: 'it',
  por: 'pt',
  ara: 'ar',
  rus: 'ru',
  per: 'fa',
  fas: 'fa',
  lat: 'la',
  gre: 'el',
  ell: 'el',
  dut: 'nl',
  nld: 'nl',
  jpn: 'ja',
  chi: 'zh',
  zho: 'zh',
  pol: 'pl',
  swe: 'sv',
  heb: 'he',
}

/** "/languages/eng" or "eng" → "en"; unknown codes are returned lowercased. */
export function normalizeLanguage(raw: unknown): string | undefined {
  const value = text(raw)
  if (!value) return undefined
  const code = value.replace(/^\/languages\//, '').toLowerCase()
  return LANGUAGE_CODES[code] ?? code
}
