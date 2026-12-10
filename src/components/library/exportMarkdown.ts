import { NOTE_KIND_LABELS, type Note } from '../../data'
import { formatPages } from '../../lib/format'

export interface MarkdownExportInput {
  title: string
  subtitle?: string
  authors: string[]
  /** Plain-text reference entry, if any. */
  citation?: string
  notes: Note[]
  exportedAt?: Date
}

const quoteLines = (text: string) =>
  text
    .split(/\r?\n/)
    .map((l) => `> ${l}`.trimEnd())
    .join('\n')

function noteBlock(n: Note): string {
  const text = n.plainText.trim()
  const pages = formatPages(n.pageStart, n.pageEnd)
  if (n.kind === 'quote') {
    const body = text || n.title.trim()
    return `${quoteLines(body)}${pages ? `\n>\n> — ${pages}` : ''}`
  }
  const head = `**${NOTE_KIND_LABELS[n.kind]}${n.title.trim() ? `: ${n.title.trim()}` : ''}**`
  return text ? `${head}\n\n${text}` : head
}

/** Notes grouped by their start page, in the given order (pageless notes last). */
export function groupNotesByPage(notes: Note[]): Array<{ page: number | null; notes: Note[] }> {
  const groups: Array<{ page: number | null; notes: Note[] }> = []
  for (const n of notes) {
    const page = n.pageStart ?? null
    const last = groups[groups.length - 1]
    if (last && last.page === page) last.notes.push(n)
    else groups.push({ page, notes: [n] })
  }
  return groups
}

/** Markdown document: title, citation, then notes ordered by page (quotes as blockquotes). */
export function buildNotesMarkdown(input: MarkdownExportInput): string {
  const out: string[] = [`# ${input.title}`]
  if (input.subtitle) out.push(`*${input.subtitle}*`)
  if (input.authors.length) out.push(`**${input.authors.join(', ')}**`)
  if (input.citation?.trim()) out.push(`## Kaynakça\n\n${input.citation.trim()}`)

  const ordered = [...input.notes].sort((a, b) => {
    const pa = a.pageStart ?? Number.POSITIVE_INFINITY
    const pb = b.pageStart ?? Number.POSITIVE_INFINITY
    return pa === pb ? a.createdAt - b.createdAt : pa < pb ? -1 : 1
  })
  if (ordered.length === 0) {
    out.push('## Notlar\n\n*Bu kaynak için henüz not yok.*')
  } else {
    out.push('## Notlar')
    for (const g of groupNotesByPage(ordered)) {
      out.push(`### ${g.page == null ? 'Sayfa belirtilmemiş' : `s. ${g.page}`}`)
      for (const n of g.notes) out.push(noteBlock(n))
    }
  }
  if (input.exportedAt) {
    const d = input.exportedAt
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    out.push(`---\n*Akademik Not ile ${iso} tarihinde dışa aktarıldı.*`)
  }
  return `${out.join('\n\n')}\n`
}
