/**
 * Search operators, parsed from the raw query string (pure, no I/O):
 *
 *   etiket:felsefe          note/source has this tag (also etiket:"iki kelime")
 *   tür:alıntı              note kind (alıntı, düşünce, özet, serbest) or source type (kitap, makale, pdf, diğer)
 *   kaynak:"Saf Aklın"      source title contains the text
 *   yazar:kant              a source author contains the text
 *   sayfa:40-60 | sayfa:40  page range (notes by pageStart/pageEnd, PDF hits by page)
 *   -kelime / -"tam ifade"  exclude results containing that word / phrase
 *
 * Keys are case- and diacritic-insensitive (tür = tur = TÜR). Repeated operators all have to match (AND).
 * Anything else, including unknown `key:value` pairs, is left as free text.
 */
import { NOTE_KIND_LABELS, NOTE_KINDS, SOURCE_TYPE_LABELS, SOURCE_TYPES } from '../../data/types'
import type { NoteKind, SourceType } from '../../data/types'
import { foldTurkish, tokenize } from './text'

export interface OperatorFilters {
  /** Folded tags. */
  tags: string[]
  kinds: NoteKind[]
  sourceTypes: SourceType[]
  /** Folded source title fragments. */
  sources: string[]
  /** Folded author fragments. */
  authors: string[]
  pages: { from: number; to: number } | null
}

export interface ParsedInput {
  /** The query without operators and exclusions (what the full-text engine sees). */
  text: string
  filters: OperatorFilters
  /** Folded words / phrases that must NOT occur. */
  exclude: { terms: string[]; phrases: string[] }
  /** Operator tokens that could not be understood (for a hint in the UI). */
  invalid: string[]
  /** True when any operator or exclusion is present. */
  hasOperators: boolean
}

export const emptyFilters = (): OperatorFilters => ({ tags: [], kinds: [], sourceTypes: [], sources: [], authors: [], pages: null })

const KEY_ALIASES: Record<string, 'tag' | 'kind' | 'source' | 'author' | 'page'> = {
  etiket: 'tag',
  tag: 'tag',
  tur: 'kind',
  kaynak: 'source',
  yazar: 'author',
  sayfa: 'page',
}

const KIND_BY_NAME = new Map<string, NoteKind>()
for (const k of NOTE_KINDS) {
  KIND_BY_NAME.set(foldTurkish(NOTE_KIND_LABELS[k]), k)
  KIND_BY_NAME.set(k, k)
}
const TYPE_BY_NAME = new Map<string, SourceType>()
for (const t of SOURCE_TYPES) {
  TYPE_BY_NAME.set(foldTurkish(SOURCE_TYPE_LABELS[t]), t)
  TYPE_BY_NAME.set(t, t)
}

// start-of-token, optional "-", optional "key:", then a quoted phrase or a bare word
const TOKEN_RE = /(^|\s)(-?)(?:(\p{L}+):)?(?:"([^"]*)"|“([^”]*)”|([^\s]+))/gu
const PAGE_RE = /^(\d+)\s*(?:[-–—]\s*(\d+))?$/

export function parseSearchInput(raw: string): ParsedInput {
  const filters = emptyFilters()
  const exclude = { terms: [] as string[], phrases: [] as string[] }
  const invalid: string[] = []
  const free: string[] = []
  let hasOperators = false

  for (const m of raw.matchAll(TOKEN_RE)) {
    const neg = m[2] === '-'
    const key = m[3] ? KEY_ALIASES[foldTurkish(m[3])] : undefined
    const quoted = m[4] ?? m[5]
    const value = (quoted ?? m[6] ?? '').trim()
    const token = m[0].trim()

    if (key) {
      hasOperators = true
      if (neg) {
        invalid.push(token)
        continue
      }
      const folded = foldTurkish(value).replace(/\s+/g, ' ').trim()
      if (!folded) {
        invalid.push(token)
        continue
      }
      switch (key) {
        case 'tag':
          filters.tags.push(folded.replace(/^#/, ''))
          break
        case 'kind': {
          const kind = KIND_BY_NAME.get(folded)
          const type = TYPE_BY_NAME.get(folded)
          if (kind) filters.kinds.push(kind)
          else if (type) filters.sourceTypes.push(type)
          else invalid.push(token)
          break
        }
        case 'source':
          filters.sources.push(folded)
          break
        case 'author':
          filters.authors.push(folded)
          break
        case 'page': {
          const pm = PAGE_RE.exec(value)
          if (!pm) {
            invalid.push(token)
            break
          }
          const a = Number(pm[1])
          const b = pm[2] !== undefined ? Number(pm[2]) : a
          const from = Math.min(a, b)
          const to = Math.max(a, b)
          // several page operators: keep the intersection
          const cur = filters.pages
          filters.pages = cur ? { from: Math.max(cur.from, from), to: Math.min(cur.to, to) } : { from, to }
          break
        }
      }
      continue
    }

    if (neg) {
      const text = m[3] ? `${m[3]}:${value}` : value
      if (quoted !== undefined) {
        const t = tokenize(quoted)
        if (t.length) {
          exclude.phrases.push(t.join(' '))
          hasOperators = true
        }
      } else {
        const t = tokenize(text)
        if (t.length) {
          exclude.terms.push(...t)
          hasOperators = true
        }
      }
      continue
    }

    free.push(token)
  }

  return { text: free.join(' '), filters, exclude, invalid, hasOperators }
}

/** True when `pages` (an empty range after intersecting) can never match. */
export const pagesEmpty = (f: OperatorFilters): boolean => f.pages !== null && f.pages.from > f.pages.to

/** Do `[start, end]` and the operator's page range overlap? */
export function pageInRange(range: { from: number; to: number } | null, start: number | undefined, end?: number): boolean {
  if (!range) return true
  if (start == null) return false
  const e = end ?? start
  return start <= range.to && e >= range.from
}
