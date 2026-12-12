import type { CitationLang, FormattedCitation } from './types'

/**
 * Small rich-text model: a list of pieces, some italic. Styles build a Rich
 * value and render() produces both the plain text and the HTML form.
 */
export interface Piece {
  text: string
  italic?: boolean
}
export type Rich = Piece[]
export type Part = Rich | string | false | null | undefined
export type RefStyle = 'apa' | 'mla' | 'chicago' | 'harvard'

export function plain(text: string | false | null | undefined): Rich {
  const t = text ? text.trim() : ''
  return t ? [{ text: t }] : []
}

export function italic(text: string | false | null | undefined): Rich {
  const t = text ? text.trim() : ''
  return t ? [{ text: t, italic: true }] : []
}

export function plainText(r: Rich): string {
  return r.map((p) => p.text).join('')
}

/** Joins non-empty parts with a separator. Empty parts never produce dangling separators. */
export function joinRich(parts: Part[], sep: string): Rich {
  const out: Rich = []
  for (const part of parts) {
    const r: Rich = typeof part === 'string' ? plain(part) : part || []
    if (!plainText(r).trim()) continue
    if (out.length > 0) out.push({ text: sep })
    out.push(...r)
  }
  return out
}

/** Adds a closing period unless the text already ends in terminal punctuation. */
export function endWithDot(r: Rich): Rich {
  const text = plainText(r).trimEnd()
  if (!text || /[.?!…]$/.test(text)) return r
  return [...r, { text: '.' }]
}

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => HTML_ESCAPES[c])
}

export function render(r: Rich): FormattedCitation {
  let text = ''
  let html = ''
  for (const piece of r) {
    let t = piece.text.replace(/\s+/g, ' ')
    if (text.endsWith(' ')) t = t.replace(/^ +/, '')
    if (!t) continue
    text += t
    html += piece.italic ? `<i>${escapeHtml(t)}</i>` : escapeHtml(t)
  }
  return { text: text.trim(), html: html.trim() }
}

export interface Labels {
  lang: CitationLang
  noDate: string
  etAl: string
  and: string
  /** Ampersand word used in parenthetical in-text lists. */
  amp: string
  trans: string
  ed: string
  eds: string
  original: (year: number) => string
  translator: (names: string) => string
  edition: (edition: string, harvard?: boolean) => string
  accessed: (date: string, style: RefStyle) => string
  monthsLong: readonly string[]
  monthsShort: readonly string[]
}

const EN_MONTHS_LONG = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

const EN_MONTHS_SHORT = ['Jan.', 'Feb.', 'Mar.', 'Apr.', 'May', 'June', 'July', 'Aug.', 'Sept.', 'Oct.', 'Nov.', 'Dec.']

const TR_MONTHS = [
  'Ocak',
  'Şubat',
  'Mart',
  'Nisan',
  'Mayıs',
  'Haziran',
  'Temmuz',
  'Ağustos',
  'Eylül',
  'Ekim',
  'Kasım',
  'Aralık',
]

// Locative suffix (-de/-da/-te/-ta) by how the number's last word is pronounced.
const UNIT_SUFFIX = ['da', 'de', 'de', 'te', 'te', 'te', 'da', 'de', 'de', 'da'] // sıfır bir iki üç dört beş altı yedi sekiz dokuz
const TENS_SUFFIX = ['', 'da', 'de', 'da', 'ta', 'de', 'ta', 'te', 'de', 'da'] // on yirmi otuz kırk elli altmış yetmiş seksen doksan

/** Turkish locative suffix for a year or whole number: 1964 → "te", 1980 → "de", 2000 → "de". */
export function trLocativeSuffix(n: number): string {
  const v = Math.abs(Math.trunc(n))
  if (v === 0) return UNIT_SUFFIX[0]
  if (v % 10 !== 0) return UNIT_SUFFIX[v % 10]
  if (v % 100 !== 0) return TENS_SUFFIX[Math.floor(v / 10) % 10]
  return 'de' // yüz, bin
}

/** "1964'te", "1980'de". */
export function trYearLocative(year: number): string {
  return `${year}'${trLocativeSuffix(year)}`
}

/** "5", "5.", "5. baskı", "5 baskı" → "5. baskı"; free text such as "Genişletilmiş" gets " baskı" once. */
export function trEditionLabel(edition: string): string {
  const t = edition.trim().replace(/\s*baskı\.?$/i, '').trim()
  return /^\d+\.?$/.test(t) ? `${t.replace(/\.$/, '')}. baskı` : `${t} baskı`
}

function ordinal(n: number): string {
  const mod100 = n % 100
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`
  switch (n % 10) {
    case 1:
      return `${n}st`
    case 2:
      return `${n}nd`
    case 3:
      return `${n}rd`
    default:
      return `${n}th`
  }
}

const EN: Labels = {
  lang: 'en',
  noDate: 'n.d.',
  etAl: 'et al.',
  and: 'and',
  amp: '&',
  trans: 'Trans.',
  ed: '(Ed.)',
  eds: '(Eds.)',
  original: (year) => `Original work published ${year}`,
  translator: (names) => `Translated by ${names}`,
  edition: (edition, harvard) => {
    const label = harvard ? 'edn' : 'ed.'
    return `${/^\d+$/.test(edition) ? ordinal(Number(edition)) : edition} ${label}`
  },
  accessed: (date, style) => (style === 'harvard' ? `(Accessed: ${date})` : `Accessed ${date}`),
  monthsLong: EN_MONTHS_LONG,
  monthsShort: EN_MONTHS_SHORT,
}

const TR: Labels = {
  lang: 'tr',
  noDate: 't.y.',
  etAl: 'vd.',
  and: 've',
  amp: 've',
  trans: 'Çev.',
  ed: '(Ed.)',
  eds: '(Ed.)',
  original: (year) => `Orijinal eser ${trYearLocative(year)} yayımlandı`,
  translator: (names) => `Çev. ${names}`,
  edition: (edition) => trEditionLabel(edition),
  accessed: (date, style) => (style === 'harvard' ? `(Erişim: ${date})` : `Erişim: ${date}`),
  monthsLong: TR_MONTHS,
  monthsShort: TR_MONTHS,
}

export function labelsFor(lang: CitationLang): Labels {
  return lang === 'en' ? EN : TR
}

/** Splits an epoch-ms timestamp into local calendar parts (m is 0-based). */
export function localDate(ms: number | undefined): { y: number; m: number; d: number } | undefined {
  if (ms === undefined || !Number.isFinite(ms)) return undefined
  const date = new Date(ms)
  if (Number.isNaN(date.getTime())) return undefined
  return { y: date.getFullYear(), m: date.getMonth(), d: date.getDate() }
}

export function formatAccessDate(ms: number | undefined, L: Labels, style: RefStyle): string {
  const parts = localDate(ms)
  if (!parts) return ''
  const { y, m, d } = parts
  if (L.lang === 'tr') return `${d} ${L.monthsLong[m]} ${y}`
  if (style === 'mla') return `${d} ${L.monthsShort[m]} ${y}`
  if (style === 'chicago') return `${L.monthsLong[m]} ${d}, ${y}`
  return `${d} ${L.monthsLong[m]} ${y}`
}

/** Title with subtitle. A title already ending in punctuation joins with a space instead of a colon. */
export function fullTitle(title: string, subtitle?: string): string {
  const t = title.trim()
  const st = subtitle ? subtitle.trim() : ''
  if (!st) return t
  if (!t) return st
  return /[.?!…]$/.test(t) ? `${t} ${st}` : `${t}: ${st}`
}

/** Bare DOI without any doi.org or "doi:" prefix. */
export function bareDoi(doi: string | undefined): string | undefined {
  const d = doi
    ? doi
        .trim()
        .replace(/^(https?:\/\/)?(dx\.)?doi\.org\//i, '')
        .replace(/^doi:\s*/i, '')
        .trim()
    : ''
  return d || undefined
}

export function doiUrl(doi: string | undefined): string | undefined {
  const d = bareDoi(doi)
  return d ? `https://doi.org/${d}` : undefined
}

/** Page ranges use an en dash: "10-20" → "10–20". */
export function normalizePages(pages: string | undefined): string | undefined {
  const p = pages ? pages.trim().replace(/\s*[-–—]+\s*/g, '–') : ''
  return p || undefined
}
