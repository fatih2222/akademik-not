function checksum10(s: string): boolean {
  let sum = 0
  for (let i = 0; i < 10; i++) {
    const ch = s[i]
    const value = ch === 'X' ? 10 : Number(ch)
    sum += value * (10 - i)
  }
  return sum % 11 === 0
}

function checksum13(s: string): boolean {
  let sum = 0
  for (let i = 0; i < 13; i++) {
    sum += Number(s[i]) * (i % 2 === 0 ? 1 : 3)
  }
  return sum % 10 === 0
}

/** Converts a valid ISBN-10 body to ISBN-13 (prefix 978, recomputed check digit). */
function toIsbn13(isbn10: string): string {
  const base = `978${isbn10.slice(0, 9)}`
  let sum = 0
  for (let i = 0; i < 12; i++) sum += Number(base[i]) * (i % 2 === 0 ? 1 : 3)
  return base + String((10 - (sum % 10)) % 10)
}

/**
 * Accepts ISBN-10 or ISBN-13 with hyphens/spaces and an optional "ISBN" prefix.
 * Returns a checked ISBN-13 (digits only), or null when the input is not a valid ISBN.
 */
export function normalizeIsbn(raw: string): string | null {
  if (typeof raw !== 'string') return null
  const compact = raw
    .trim()
    .replace(/^isbn(?:-1[03])?\s*:?\s*/i, '')
    .replace(/[\s-]/g, '')
    .toUpperCase()

  if (/^\d{13}$/.test(compact)) {
    return /^97[89]/.test(compact) && checksum13(compact) ? compact : null
  }
  if (/^\d{9}[\dX]$/.test(compact)) {
    return checksum10(compact) ? toIsbn13(compact) : null
  }
  return null
}
