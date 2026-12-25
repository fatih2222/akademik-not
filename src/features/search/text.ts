/**
 * Turkish-aware text processing for search: folding, tokenizing, query parsing,
 * phrase matching and snippet/highlight building on the ORIGINAL text.
 */

const TR_FOLD: Record<string, string> = {
  ı: 'i',
  ç: 'c',
  ğ: 'g',
  ö: 'o',
  ş: 's',
  ü: 'u',
}
const TR_FOLD_RE = /[ıçğöşü]/g
const MARKS_RE = /\p{M}+/gu
// Drop Turkish case suffixes after an apostrophe ("Kant'ın" -> "kant"), but keep "Kur'an".
const APOSTROPHE_SUFFIX_RE = /(?<!(?:^|[^\p{L}\p{N}])kur)['’‘`´ʼ]\p{L}*/giu
const WORD_RE = /[\p{L}\p{N}]+/gu

/**
 * Lowercase with Turkish rules ('I' -> 'ı', 'İ' -> 'i'), fold Turkish letters to
 * ASCII and strip remaining combining diacritics. Used for indexing AND querying.
 */
export function foldTurkish(s: string): string {
  return s
    .toLocaleLowerCase('tr')
    .replace(TR_FOLD_RE, (c) => TR_FOLD[c])
    .normalize('NFD')
    .replace(MARKS_RE, '')
}

/** Splits already-folded or raw text into folded word tokens (apostrophes/punctuation split). */
export function tokenize(s: string): string[] {
  return foldTurkish(s).match(WORD_RE) ?? []
}

/**
 * Folds `s` and returns, for each UTF-16 unit of the folded string, the index in the original
 * string where its source code point starts. Plus `ends` (exclusive end in original).
 * Folding is done per code point so positions can be mapped back exactly.
 */
export function foldWithMap(s: string): { folded: string; starts: number[]; ends: number[] } {
  let folded = ''
  const starts: number[] = []
  const ends: number[] = []
  let i = 0
  while (i < s.length) {
    const cp = s.codePointAt(i)!
    const ch = String.fromCodePoint(cp)
    const f = foldTurkish(ch)
    for (let k = 0; k < f.length; k++) {
      starts.push(i)
      ends.push(i + ch.length)
    }
    folded += f
    i += ch.length
  }
  return { folded, starts, ends }
}

/** Minimal-length terms: single letters are noise, single digits are kept. */
export function keepTerm(term: string): boolean {
  return term.length > 1 || /\d/.test(term)
}

export interface ParsedQuery {
  /** Free terms (folded). */
  terms: string[]
  /** Quoted phrases (folded, whitespace-collapsed). */
  phrases: string[]
}

export function parseQuery(raw: string): ParsedQuery {
  const q = raw.replace(/[“”„«»]/g, '"')
  const phrases: string[] = []
  const rest = q.replace(/"([^"]*)"/g, (_m, p: string) => {
    const t = tokenize(p)
    if (t.length > 0) phrases.push(t.join(' '))
    return ' '
  })
  // Drop Turkish case suffixes after an apostrophe ("Kant'ın" -> "kant"): they are inflections, not content.
  const terms = tokenize(rest.replace(/"/g, ' ').replace(APOSTROPHE_SUFFIX_RE, '')).filter(keepTerm)
  return { terms, phrases }
}

/** Regex matching the phrase tokens in order, separated by any non-word characters. */
function phraseRegex(phrase: string): RegExp | null {
  const toks = tokenize(phrase)
  if (toks.length === 0) return null
  return new RegExp(toks.join(String.raw`[^\p{L}\p{N}]+`), 'gu')
}

/** True when the (folded or raw) text contains the phrase, ignoring punctuation/whitespace runs. */
export function textContainsPhrase(text: string, phrase: string): boolean {
  const re = phraseRegex(phrase)
  if (!re) return true
  return re.test(foldTurkish(text))
}

export interface Segment {
  text: string
  hit: boolean
}

export interface HighlightOptions {
  terms: string[]
  phrases?: string[]
}

/** Folded-space ranges [start,end) that match terms (token prefix/equality) or phrases. */
function findHitRanges(folded: string, { terms, phrases = [] }: HighlightOptions): [number, number][] {
  const ranges: [number, number][] = []
  const usable = terms.filter((t) => t.length > 0)
  if (usable.length > 0) {
    for (const m of folded.matchAll(WORD_RE)) {
      const tok = m[0]
      if (usable.some((t) => tok.startsWith(t))) ranges.push([m.index, m.index + tok.length])
    }
  }
  for (const p of phrases) {
    const re = phraseRegex(p)
    if (!re) continue
    for (const m of folded.matchAll(re)) ranges.push([m.index, m.index + m[0].length])
  }
  ranges.sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const merged: [number, number][] = []
  for (const r of ranges) {
    const last = merged[merged.length - 1]
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1])
    else merged.push([r[0], r[1]])
  }
  return merged
}

/** Hit ranges mapped back to indices of the ORIGINAL text. */
export function findOriginalRanges(text: string, opts: HighlightOptions): [number, number][] {
  const { folded, starts, ends } = foldWithMap(text)
  const out: [number, number][] = []
  for (const [s, e] of findHitRanges(folded, opts)) {
    if (e <= s || s >= starts.length) continue
    const os = starts[s]
    const oe = ends[Math.min(e, ends.length) - 1]
    const last = out[out.length - 1]
    if (last && os <= last[1]) last[1] = Math.max(last[1], oe)
    else out.push([os, oe])
  }
  return out
}

function segmentsFor(text: string, from: number, to: number, ranges: [number, number][]): Segment[] {
  const segs: Segment[] = []
  let pos = from
  for (const [s, e] of ranges) {
    if (e <= from || s >= to) continue
    const cs = Math.max(s, from)
    const ce = Math.min(e, to)
    if (cs > pos) segs.push({ text: text.slice(pos, cs), hit: false })
    segs.push({ text: text.slice(cs, ce), hit: true })
    pos = ce
  }
  if (pos < to) segs.push({ text: text.slice(pos, to), hit: false })
  return segs
}

/** Highlights the whole text (for titles etc.). */
export function highlight(text: string, opts: HighlightOptions): Segment[] {
  if (!text) return []
  return segmentsFor(text, 0, text.length, findOriginalRanges(text, opts))
}

export interface Snippet {
  segments: Segment[]
  /** True when at least one hit is in the snippet. */
  hasHit: boolean
}

/** ~maxLen chars of ORIGINAL text around the first match, with hits marked. */
export function buildSnippet(text: string, opts: HighlightOptions, maxLen = 160): Snippet {
  const clean = text
  if (!clean) return { segments: [], hasHit: false }
  const ranges = findOriginalRanges(clean, opts)
  let from = 0
  if (ranges.length > 0) {
    from = Math.max(0, ranges[0][0] - Math.floor(maxLen / 3))
    // snap back to a word boundary (within 20 chars)
    let k = from
    while (k > 0 && from - k < 20 && !/\s/.test(clean[k - 1])) k--
    if (k === 0 || /\s/.test(clean[k - 1])) from = k
  }
  let to = Math.min(clean.length, from + maxLen)
  if (to < clean.length) {
    const fwd = clean.slice(to, to + 20).search(/\s/)
    if (fwd >= 0) to += fwd
  }
  // never start/end in the middle of a surrogate pair
  if (from > 0 && /[\uDC00-\uDFFF]/.test(clean[from])) from--
  if (to < clean.length && /[\uD800-\uDBFF]/.test(clean[to - 1])) to++
  const segments = segmentsFor(clean, from, to, ranges)
  if (from > 0) segments.unshift({ text: '…', hit: false })
  if (to < clean.length) segments.push({ text: '…', hit: false })
  return { segments, hasHit: ranges.some(([s, e]) => e > from && s < to) }
}
