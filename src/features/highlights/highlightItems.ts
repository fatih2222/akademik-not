import type { Note } from '../../data'

/** A highlight reduced to what the book page renders (no editor document, no rects). */
export interface HighlightItem {
  id: string
  page: number
  color: string
  quote: string
  /** The reader's own remark attached to the highlight; '' when there is none. */
  remark: string
  createdAt: number
  /** Position on the page (top of the first rect, 0..1) for ordering. */
  y: number
  x: number
}

export interface HighlightGroup {
  page: number
  items: HighlightItem[]
}

const norm = (s: string) => s.replace(/\s+/g, ' ').trim()

/** Text of a highlight note beyond the quoted passage ('' when the note is just the quote). */
export function remarkOf(plainText: string, quote: string): string {
  const text = plainText.trim()
  const q = quote.trim()
  if (!text || text === q || norm(text) === norm(q)) return ''
  if (q && text.startsWith(q)) return text.slice(q.length).trim()
  // Multi-page selections or edited notes: show the note text unless it only repeats the quote.
  return norm(text).includes(norm(q)) && q ? norm(text).replace(norm(q), '').trim() : text
}

/** Strips a stored highlight note to its list item; null when the note has no PDF anchor. */
export function toHighlightItem(n: Pick<Note, 'id' | 'plainText' | 'title' | 'createdAt' | 'pdfAnchor'>): HighlightItem | null {
  const a = n.pdfAnchor
  if (!a || !a.page) return null
  const quote = a.selectedText.trim() || n.title.trim() || 'Vurgu'
  const first = a.rects?.[0]
  return {
    id: n.id,
    page: a.page,
    color: a.color,
    quote,
    remark: a.selectedText.trim() ? remarkOf(n.plainText, a.selectedText) : '',
    createdAt: n.createdAt,
    y: first?.y ?? 0,
    x: first?.x ?? 0,
  }
}

/** Page, then position on the page (top to bottom, left to right), then creation time. */
export function sortHighlights(items: readonly HighlightItem[]): HighlightItem[] {
  return [...items].sort(
    (a, b) => a.page - b.page || a.y - b.y || a.x - b.x || a.createdAt - b.createdAt || a.id.localeCompare(b.id),
  )
}

export function groupByPage(items: readonly HighlightItem[]): HighlightGroup[] {
  const groups: HighlightGroup[] = []
  for (const it of sortHighlights(items)) {
    const last = groups[groups.length - 1]
    if (last && last.page === it.page) last.items.push(it)
    else groups.push({ page: it.page, items: [it] })
  }
  return groups
}

const fold = (s: string) => s.toLocaleLowerCase('tr').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i')

export interface HighlightFilter {
  /** Lower-case hex colours to keep; empty keeps all. */
  colors?: readonly string[]
  query?: string
}

export function filterHighlights(items: readonly HighlightItem[], f: HighlightFilter): HighlightItem[] {
  const colors = new Set((f.colors ?? []).map((c) => c.toLowerCase()))
  const q = fold(f.query ?? '').trim()
  return items.filter((it) => {
    if (colors.size && !colors.has(it.color.toLowerCase())) return false
    if (q && !fold(`${it.quote} ${it.remark}`).includes(q)) return false
    return true
  })
}

/** Distinct colours present, in first-seen order of the sorted list. */
export function presentColors(items: readonly HighlightItem[]): string[] {
  const seen = new Map<string, string>()
  for (const it of sortHighlights(items)) if (!seen.has(it.color.toLowerCase())) seen.set(it.color.toLowerCase(), it.color)
  return [...seen.values()]
}

/** "> quote (s. 12)" followed by the remark, one block per highlight. */
export function highlightsToMarkdown(items: readonly HighlightItem[], title?: string): string {
  const blocks = sortHighlights(items).map((it) => {
    const quote = it.quote.split(/\n+/).map((l) => l.trim()).filter(Boolean)
    const lines = quote.map((l, i) => `> ${l}${i === quote.length - 1 ? ` (s. ${it.page})` : ''}`)
    return it.remark ? `${lines.join('\n')}\n\n${it.remark}` : lines.join('\n')
  })
  const head = title ? `# ${title}\n\n` : ''
  return `${head}${blocks.join('\n\n')}\n`
}
