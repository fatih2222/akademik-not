/**
 * Length-preserving Turkish-insensitive folding: every UTF-16 unit maps to exactly one unit, so
 * offsets in the folded string are valid offsets in the original text.
 * Lowercases, strips diacritics (ş->s, ç->c, ğ->g, ö->o, ü->u, â->a ...), maps dotless/dotted i
 * to "i" and any whitespace to a single space.
 */
const SPECIAL: Record<string, string> = {
  ı: 'i',
  İ: 'i',
  ß: 's',
  ø: 'o',
  æ: 'a',
  œ: 'o',
  đ: 'd',
  ł: 'l',
}

export function foldChar(ch: string): string {
  const special = SPECIAL[ch]
  if (special) return special
  if (/\s/.test(ch)) return ' '
  let lower = ch.toLowerCase()
  if (lower.length !== 1) lower = lower[0]
  // Do not decompose CJK / Hangul etc. (decomposition would change what is matched).
  if (lower.charCodeAt(0) >= 0x2e80) return lower
  const base = lower.normalize('NFD')[0]
  return SPECIAL[base] ?? base
}

export function foldTurkish(s: string): string {
  let out = ''
  for (let i = 0; i < s.length; i++) out += foldChar(s[i])
  return out
}
