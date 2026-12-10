import type { CitableSource } from './types'
import { type PersonName, foldAscii, parseNames } from './names'
import { bareDoi, fullTitle, localDate, normalizePages } from './text'

function bibName(n: PersonName): string {
  return n.corporate ? `{${n.family}}` : `${n.family}, ${n.given}`
}

function bibNaturalName(n: PersonName): string {
  return n.corporate ? n.family : `${n.given} ${n.family}`
}

/** Escapes LaTeX special characters in free-text BibTeX fields. */
function bibEscape(value: string): string {
  return value.replace(/([&%$#_])/g, '\\$1')
}

function isoDate(ms: number | undefined): string | undefined {
  const d = localDate(ms)
  if (!d) return undefined
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.y}-${pad(d.m + 1)}-${pad(d.d)}`
}

function risDate(ms: number | undefined): string | undefined {
  const d = localDate(ms)
  if (!d) return undefined
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.y}/${pad(d.m + 1)}/${pad(d.d)}`
}

/** Citation key such as "kant1781saf": family + year + first title word, ASCII-folded. */
export function bibtexKey(s: CitableSource): string {
  const first = parseNames(s.authors)[0]
  const clean = (value: string) => foldAscii(value).toLowerCase().replace(/[^a-z0-9]/g, '')
  const who = clean(first ? first.family : '') || 'kaynak'
  const year = s.year ?? s.originalYear ?? 'nd'
  const firstWord = s.title.trim().split(/\s+/)[0] ?? ''
  return `${who}${year}${clean(firstWord)}`
}

const BIBTEX_TYPES: Record<CitableSource['type'], string> = {
  book: 'book',
  article: 'article',
  pdf: 'misc',
  other: 'misc',
}

/** BibTeX entry. Translator and original-year information goes into the note field. */
export function toBibTeX(s: CitableSource, key?: string): string {
  const entryType = BIBTEX_TYPES[s.type]
  const translators = parseNames(s.translators).map(bibNaturalName).join(' and ')
  const notes: string[] = []
  if (translators) notes.push(`Translated by ${translators}`)
  if (s.originalYear !== undefined) notes.push(`Original work published ${s.originalYear}`)

  const fields: Array<[string, string | undefined, boolean]> = [
    ['author', parseNames(s.authors).map(bibName).join(' and '), true],
    ['editor', parseNames(s.editors).map(bibName).join(' and '), true],
    ['title', fullTitle(s.title, s.subtitle), true],
    ['journal', s.journal, true],
    ['volume', s.volume, true],
    ['number', s.issue, true],
    ['pages', normalizePages(s.pages)?.replace(/–/g, '--'), false],
    ['year', s.year !== undefined ? String(s.year) : undefined, false],
    ['edition', s.edition, true],
    ['publisher', s.publisher, true],
    ['address', s.city, true],
    ['doi', bareDoi(s.doi), false],
    ['url', s.url?.trim(), false],
    ['isbn', s.isbn?.trim(), false],
    ['language', s.language?.trim(), false],
    ['urldate', isoDate(s.accessedAt), false],
    ['note', notes.join('; '), true],
  ]

  const lines: string[] = []
  for (const [name, raw, escape] of fields) {
    const value = raw ? raw.trim() : ''
    if (!value) continue
    lines.push(`  ${name} = {${escape ? bibEscape(value) : value}}`)
  }
  const citeKey = key && key.trim() ? key.trim() : bibtexKey(s)
  return `@${entryType}{${citeKey},\n${lines.join(',\n')}${lines.length ? '\n' : ''}}`
}

const RIS_TYPES = (s: CitableSource): string => {
  if (s.type === 'book') return 'BOOK'
  if (s.type === 'article') return 'JOUR'
  return s.url ? 'ELEC' : 'GEN'
}

/** RIS record, CRLF line endings, one tag per line. */
export function toRIS(s: CitableSource): string {
  const lines: string[] = []
  const add = (tag: string, value: string | undefined) => {
    const v = value ? value.replace(/\s+/g, ' ').trim() : ''
    if (v) lines.push(`${tag}  - ${v}`)
  }
  const risName = (n: PersonName) => (n.corporate ? n.family : `${n.family}, ${n.given}`)

  add('TY', RIS_TYPES(s))
  for (const n of parseNames(s.authors)) add('AU', risName(n))
  for (const n of parseNames(s.editors)) add('ED', risName(n))
  add('TI', fullTitle(s.title, s.subtitle))
  add('JO', s.journal)
  add('PY', s.year !== undefined ? String(s.year) : undefined)
  add('VL', s.volume)
  add('IS', s.issue)
  const pages = normalizePages(s.pages)
  if (pages) {
    const range = /^(.+?)–(.+)$/.exec(pages)
    if (range) {
      add('SP', range[1])
      add('EP', range[2])
    } else {
      add('SP', pages)
    }
  }
  add('ET', s.edition)
  add('PB', s.publisher)
  add('CY', s.city)
  add('DO', bareDoi(s.doi))
  add('UR', s.url)
  add('SN', s.isbn)
  add('LA', s.language)
  const translators = parseNames(s.translators).map(bibNaturalName)
  if (translators.length) add('N1', `Translated by ${translators.join(' and ')}`)
  if (s.originalYear !== undefined) add('N1', `Original work published ${s.originalYear}`)
  add('Y2', risDate(s.accessedAt))
  lines.push('ER  - ')
  return `${lines.join('\r\n')}\r\n`
}
