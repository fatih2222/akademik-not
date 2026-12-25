import type {
  CitableSource,
  CitationLang,
  CitationStyle,
  FormatCitationOptions,
  FormattedCitation,
  InTextOptions,
} from './types'
import { type PersonName, initials, parseNames } from './names'
import {
  type Labels,
  type Rich,
  bareDoi,
  doiUrl,
  endWithDot,
  formatAccessDate,
  fullTitle,
  italic,
  joinRich,
  labelsFor,
  normalizePages,
  plain,
  render,
} from './text'

interface Prepared {
  s: CitableSource
  L: Labels
  authors: PersonName[]
  editors: PersonName[]
  translators: PersonName[]
  title: string
  isArticle: boolean
  /** DOI URL if present, otherwise the plain URL. */
  link: string | undefined
  hasDoi: boolean
}

function prepare(s: CitableSource, lang: CitationLang): Prepared {
  const doi = doiUrl(s.doi)
  const url = s.url && s.url.trim() ? s.url.trim() : undefined
  return {
    s,
    L: labelsFor(lang),
    authors: parseNames(s.authors),
    editors: parseNames(s.editors),
    translators: parseNames(s.translators),
    title: fullTitle(s.title, s.subtitle),
    isArticle: s.type === 'article',
    link: doi ?? url,
    hasDoi: doi !== undefined,
  }
}

/** Year as it appears in the reference list (copy year, falling back to original). */
function refYear(p: Prepared): string {
  return String(p.s.year ?? p.s.originalYear ?? p.L.noDate)
}

/** "1781/1998" when a translation/reprint differs from the original, else the plain year. */
function inTextYear(p: Prepared): string {
  const { year, originalYear } = p.s
  if (year !== undefined && originalYear !== undefined && year !== originalYear) {
    return `${originalYear}/${year}`
  }
  return refYear(p)
}

function showOriginal(p: Prepared): boolean {
  const { year, originalYear } = p.s
  return year !== undefined && originalYear !== undefined && year !== originalYear
}

function quoteTitle(title: string): string {
  return `“${/[.?!…]$/.test(title) ? title : `${title}.`}”`
}

/** Joins items as "A, B, and C" with the given conjunction. */
function joinList(items: string[], and: string): string {
  if (items.length <= 1) return items[0] ?? ''
  if (items.length === 2) return `${items[0]} ${and} ${items[1]}`
  return `${items.slice(0, -1).join(', ')}, ${and} ${items[items.length - 1]}`
}

/** Places reference-list author block, title, and date in citation order. */
function assemble(name: Rich, date: Rich, title: Rich, rest: Rich[]): Rich {
  const head: Rich[] = name.length > 0 ? [name, date, title] : [title, date]
  return joinRich([...head, ...rest], ' ')
}

function accessed(p: Prepared, style: 'mla' | 'chicago' | 'harvard'): Rich {
  const date = formatAccessDate(p.s.accessedAt, p.L, style)
  return date ? plain(p.L.accessed(date, style)) : []
}

function editionOf(p: Prepared, harvard = false): string {
  const edition = p.s.edition && p.s.edition.trim()
  return edition ? p.L.edition(edition, harvard) : ''
}

function translatorPhrase(p: Prepared): string {
  return p.translators.length > 0 ? p.L.translator(joinList(p.translators.map(naturalName), p.L.and)) : ''
}

/** "Immanuel Kant" (natural order); corporate names unchanged. */
function naturalName(n: PersonName): string {
  return n.corporate ? n.family : `${n.given} ${n.family}`
}

/** "Kant, Immanuel" (inverted); corporate names unchanged. */
function invertedName(n: PersonName): string {
  return n.corporate ? n.family : `${n.family}, ${n.given}`
}

/** Publisher line: "City: Publisher" when both exist. */
function publisherLine(s: CitableSource): string | undefined {
  if (s.city && s.publisher) return `${s.city}: ${s.publisher}`
  return s.publisher || s.city || undefined
}

function pageRef(page: string, L: Labels, englishLabel: boolean): string {
  const multi = /[-–—,]/.test(page)
  if (L.lang === 'tr') return `${multi ? 'ss.' : 's.'} ${page}`
  return englishLabel ? `${multi ? 'pp.' : 'p.'} ${page}` : page
}

// ---------------------------------------------------------------- APA 7

function apaRefNames(list: PersonName[]): string {
  const items = list.map((n) => (n.corporate ? n.family : `${n.family}, ${initials(n.given)}`))
  const count = items.length
  if (count <= 1) return items[0] ?? ''
  if (count <= 20) return `${items.slice(0, -1).join(', ')}, & ${items[count - 1]}`
  return `${items.slice(0, 19).join(', ')}, … ${items[count - 1]}`
}

function apaTranslatorNames(list: PersonName[]): string {
  return list.map((n) => (n.corporate ? n.family : `${initials(n.given)} ${n.family}`)).join(' & ')
}

function apaReference(p: Prepared): Rich {
  const { L, s } = p
  const editorsOnly = p.authors.length === 0 && p.editors.length > 0
  const names = apaRefNames(editorsOnly ? p.editors : p.authors)
  const editorLabel = editorsOnly ? (p.editors.length > 1 ? L.eds : L.ed) : ''
  const nameRich = names ? endWithDot(joinRich([names, editorLabel], ' ')) : []
  const date = plain(`(${refYear(p)}).`)

  let titleRich: Rich
  const rest: Rich[] = []
  if (p.isArticle) {
    const volume: Rich = s.volume ? [...italic(s.volume), ...plain(s.issue ? `(${s.issue})` : '')] : []
    const source = joinRich([italic(s.journal), volume, normalizePages(s.pages)], ', ')
    titleRich = endWithDot(plain(p.title))
    rest.push(endWithDot(source), plain(p.link))
  } else {
    const paren = [
      s.edition ? L.edition(s.edition) : '',
      p.translators.length > 0 ? `${apaTranslatorNames(p.translators)}, ${L.trans}` : '',
    ]
      .filter(Boolean)
      .join(', ')
    titleRich = endWithDot(joinRich([italic(p.title), paren ? `(${paren})` : ''], ' '))
    const origin: Rich =
      s.originalYear !== undefined && showOriginal(p) ? plain(`(${L.original(s.originalYear)}).`) : []
    rest.push(endWithDot(plain(s.publisher)), origin, plain(p.link))
  }
  return assemble(nameRich, date, titleRich, rest)
}

function apaInTextNames(fams: string[], L: Labels): string {
  if (fams.length === 1) return fams[0]
  if (fams.length === 2) return `${fams[0]} ${L.amp} ${fams[1]}`
  return `${fams[0]} ${L.etAl}`
}

// ---------------------------------------------------------------- MLA 9

function mlaRefNames(list: PersonName[], L: Labels): string {
  if (list.length === 0) return ''
  if (list.length === 1) return invertedName(list[0])
  if (list.length === 2) return `${invertedName(list[0])}, ${L.and} ${naturalName(list[1])}`
  return `${invertedName(list[0])}, ${L.etAl}`
}

function mlaReference(p: Prepared): Rich {
  const { L, s } = p
  const editorsOnly = p.authors.length === 0 && p.editors.length > 0
  const names = mlaRefNames(editorsOnly ? p.editors : p.authors, L)
  const edSuffix = editorsOnly ? (L.lang === 'tr' ? ', ed.' : p.editors.length > 1 ? ', editors' : ', editor') : ''
  const nameRich = names ? endWithDot(plain(`${names}${edSuffix}`)) : []
  const year = String(s.year ?? s.originalYear ?? L.noDate)

  if (p.isArticle) {
    const pages = normalizePages(s.pages)
    const source = joinRich(
      [
        italic(s.journal),
        s.volume ? `vol. ${s.volume}` : '',
        s.issue ? `no. ${s.issue}` : '',
        year,
        pages ? pageRef(pages, L, true) : '',
      ],
      ', ',
    )
    return assemble(nameRich, [], plain(quoteTitle(p.title)), [endWithDot(source), plain(p.link)])
  }

  const tail = endWithDot(
    joinRich([translatorPhrase(p), editionOf(p), s.publisher, year, p.link], ', '),
  )
  const accessedPart = p.link ? endWithDot(accessed(p, 'mla')) : []
  return assemble(nameRich, [], endWithDot(italic(p.title)), [tail, accessedPart])
}

function mlaInTextNames(fams: string[], L: Labels): string {
  if (fams.length === 1) return fams[0]
  if (fams.length === 2) return `${fams[0]} ${L.and} ${fams[1]}`
  return `${fams[0]} ${L.etAl}`
}

// ---------------------------------------------------------------- Chicago (author-date)

function chicagoRefNames(list: PersonName[], L: Labels): string {
  const count = list.length
  if (count === 0) return ''
  if (count > 10) {
    const shown = list.slice(0, 7).map((n, i) => (i === 0 ? invertedName(n) : naturalName(n)))
    return `${shown.join(', ')}, ${L.etAl}`
  }
  const items = list.map((n, i) => (i === 0 ? invertedName(n) : naturalName(n)))
  if (count === 1) return items[0]
  return `${items.slice(0, -1).join(', ')}, ${L.and} ${items[count - 1]}`
}

function chicagoReference(p: Prepared): Rich {
  const { L, s } = p
  const editorsOnly = p.authors.length === 0 && p.editors.length > 0
  const names = chicagoRefNames(editorsOnly ? p.editors : p.authors, L)
  const edSuffix = editorsOnly ? (L.lang === 'tr' ? ', ed.' : p.editors.length > 1 ? ', eds.' : ', ed.') : ''
  const nameRich = names ? endWithDot(plain(`${names}${edSuffix}`)) : []
  const yearValue = showOriginal(p)
    ? `(${String(s.originalYear)}) ${String(s.year)}.`
    : `${String(s.year ?? s.originalYear ?? L.noDate)}.`
  const date = plain(yearValue)

  if (p.isArticle) {
    const journal = joinRich([italic(s.journal), s.volume, s.issue ? `(${s.issue})` : ''], ' ')
    const pages = normalizePages(s.pages)
    const source = joinRich([journal, pages ? `: ${pages}` : ''], '')
    return assemble(nameRich, date, plain(quoteTitle(p.title)), [endWithDot(source), plain(p.link)])
  }

  return assemble(nameRich, date, endWithDot(italic(p.title)), [
    endWithDot(plain(editionOf(p))),
    endWithDot(plain(translatorPhrase(p))),
    endWithDot(plain(publisherLine(s))),
    p.link ? endWithDot(accessed(p, 'chicago')) : [],
    plain(p.link),
  ])
}

function chicagoInTextNames(fams: string[], L: Labels): string {
  if (fams.length === 1) return fams[0]
  if (fams.length === 2) return `${fams[0]} ${L.and} ${fams[1]}`
  if (fams.length === 3) return `${fams[0]}, ${fams[1]}, ${L.and} ${fams[2]}`
  return `${fams[0]} ${L.etAl}`
}

// ---------------------------------------------------------------- Harvard

function harvardRefNames(list: PersonName[], L: Labels): string {
  const items = list.map((n) => (n.corporate ? n.family : `${n.family}, ${initials(n.given)}`))
  if (items.length === 0) return ''
  if (items.length === 1) return items[0]
  if (items.length === 2) return `${items[0]} ${L.and} ${items[1]}`
  if (items.length === 3) return `${items[0]}, ${items[1]} ${L.and} ${items[2]}`
  return `${items[0]} ${L.etAl}`
}

function harvardLink(p: Prepared): Rich {
  if (!p.link) return []
  if (p.hasDoi) return endWithDot(plain(`doi: ${bareDoi(p.s.doi)}`))
  const acc = accessed(p, 'harvard')
  return endWithDot(joinRich([`Available at: ${p.link}`, acc], ' '))
}

function harvardReference(p: Prepared): Rich {
  const { L, s } = p
  const editorsOnly = p.authors.length === 0 && p.editors.length > 0
  const names = harvardRefNames(editorsOnly ? p.editors : p.authors, L)
  const edSuffix = editorsOnly ? (L.lang === 'tr' ? ' (ed.)' : p.editors.length > 1 ? ' (eds.)' : ' (ed.)') : ''
  const nameRich = names ? plain(`${names}${edSuffix}`) : []
  const date = plain(`(${inTextYear(p)})`)

  if (p.isArticle) {
    const hasSource = Boolean(s.journal || s.volume || s.pages)
    const volume = s.volume ? `${s.volume}${s.issue ? `(${s.issue})` : ''}` : ''
    const pages = normalizePages(s.pages)
    const source = joinRich([italic(s.journal), volume, pages ? pageRef(pages, L, true) : ''], ', ')
    const titleRich = nameRich.length === 0 ? plain(`'${p.title}'`) : hasSource ? plain(`'${p.title}',`) : endWithDot(plain(`'${p.title}'`))
    return assemble(nameRich, date, titleRich, [endWithDot(source), harvardLink(p)])
  }

  return assemble(nameRich, date, nameRich.length === 0 ? italic(p.title) : endWithDot(italic(p.title)), [
    endWithDot(joinRich([editionOf(p, true), translatorPhrase(p)], ', ')),
    endWithDot(plain(publisherLine(s))),
    harvardLink(p),
  ])
}

function harvardInTextNames(fams: string[], L: Labels): string {
  if (fams.length === 1) return fams[0]
  if (fams.length === 2) return `${fams[0]} ${L.and} ${fams[1]}`
  if (fams.length === 3) return `${fams[0]}, ${fams[1]} ${L.and} ${fams[2]}`
  return `${fams[0]} ${L.etAl}`
}

// ---------------------------------------------------------------- Public API

function referenceFor(p: Prepared, style: CitationStyle): Rich {
  switch (style) {
    case 'apa':
      return apaReference(p)
    case 'mla':
      return mlaReference(p)
    case 'chicago':
      return chicagoReference(p)
    case 'harvard':
      return harvardReference(p)
    default:
      throw new TypeError(`Unknown citation style: ${String(style)}`)
  }
}

/** Full reference-list entry in the requested style. */
export function formatCitation(
  source: CitableSource,
  style: CitationStyle,
  opts: FormatCitationOptions = {},
): FormattedCitation {
  return render(referenceFor(prepare(source, opts.lang ?? 'tr'), style))
}

function inTextFor(p: Prepared, style: CitationStyle, page: string | number | undefined): FormattedCitation {
  const { L } = p
  const list = p.authors.length > 0 ? p.authors : p.editors
  const fams = list.map((n) => n.family)
  let names: string
  if (fams.length === 0) names = p.title
  else if (style === 'apa') names = apaInTextNames(fams, L)
  else if (style === 'mla') names = mlaInTextNames(fams, L)
  else if (style === 'chicago') names = chicagoInTextNames(fams, L)
  else names = harvardInTextNames(fams, L)

  const pageText = page === undefined ? '' : String(page).trim()
  const pages = pageText ? normalizePages(pageText) : undefined
  const pageStr = pages ? pageRef(pages, L, style === 'apa' || style === 'harvard') : ''
  const year = inTextYear(p)

  let body: string
  if (style === 'chicago') {
    body = [`${names} ${year}`, pageStr].filter(Boolean).join(', ')
  } else if (style === 'mla') {
    body = [names, pageStr].filter(Boolean).join(L.lang === 'tr' ? ', ' : ' ')
  } else {
    body = [names, year, pageStr].filter(Boolean).join(', ')
  }
  return render(plain(`(${body})`))
}

/**
 * Parenthetical in-text citation, e.g. APA "(Kant, 1781/1998, s. 42)".
 * The third argument may be a page or an options object. lang defaults to 'tr'.
 */
export function formatInText(
  source: CitableSource,
  style: CitationStyle,
  opts?: InTextOptions | string | number,
): FormattedCitation {
  const o: InTextOptions = typeof opts === 'object' ? opts : { page: opts }
  return inTextFor(prepare(source, o.lang ?? 'tr'), style, o.page)
}
