export interface PersonName {
  given: string
  family: string
  /** True when there is no given name (corporate name, mononym, or braced name). */
  corporate: boolean
}

const PARTICLE_FALLBACK = /^\p{Ll}/u

/** A lowercase-initial token such as "van", "de", "der" that belongs to the family name. */
function isParticle(token: string): boolean {
  const first = token.charAt(0)
  if (!first) return false
  if (PARTICLE_FALLBACK.test(first)) return true
  return first === first.toLocaleLowerCase('tr') && first !== first.toLocaleUpperCase('tr')
}

/**
 * Parses one author display string.
 * - "{Name}" → corporate
 * - "Family, Given" → split at the first comma
 * - "Given Family" → last token is the family; lowercase particles before it join the family
 * - a single token → corporate/mononym
 */
export function parseName(raw: string): PersonName | null {
  const s = raw.replace(/\s+/g, ' ').trim()
  if (!s) return null

  const braced = /^\{(.+)\}$/.exec(s)
  if (braced) {
    const family = braced[1].trim()
    return family ? { given: '', family, corporate: true } : null
  }

  const comma = s.indexOf(',')
  if (comma >= 0) {
    const family = s.slice(0, comma).trim()
    const given = s.slice(comma + 1).trim()
    if (!family) return null
    return { given, family, corporate: given === '' }
  }

  const tokens = s.split(' ')
  let start = tokens.length - 1
  while (start > 0 && isParticle(tokens[start - 1])) start--
  return {
    given: tokens.slice(0, start).join(' '),
    family: tokens.slice(start).join(' '),
    corporate: start === 0,
  }
}

export function parseNames(list: readonly string[] | undefined): PersonName[] {
  const out: PersonName[] = []
  for (const raw of list ?? []) {
    const name = parseName(raw)
    if (name) out.push(name)
  }
  return out
}

/** "Ahmet Hamdi" → "A. H.", "Jean-Paul" → "J.-P.". */
export function initials(given: string): string {
  return given
    .split(/\s+|(?<=\.)(?=[^\s-])/)
    .filter(Boolean)
    .map((token) =>
      token
        .split('-')
        .filter(Boolean)
        .map((part) => `${Array.from(part)[0].toLocaleUpperCase('tr')}.`)
        .join('-'),
    )
    .join(' ')
}

const SPECIAL: Record<string, string> = {
  ı: 'i',
  ß: 'ss',
  æ: 'ae',
  ø: 'o',
  đ: 'd',
  ł: 'l',
  œ: 'oe',
  Ø: 'O',
  Æ: 'AE',
  Đ: 'D',
  Ł: 'L',
  Œ: 'OE',
}

/** Strips diacritics, including Turkish ç ğ ı ö ş ü İ, to plain ASCII. */
export function foldAscii(input: string): string {
  return input
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[ıßæøđłœØÆĐŁŒ]/g, (c) => SPECIAL[c] ?? c)
}
