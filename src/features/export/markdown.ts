import { tableRowText, type Block, type ExportDocument, type ExportNote, type ExportSection, type Run } from './model'

const escapeMd = (s: string) => s.replace(/[\\`*_[\]<>~]/g, '\\$&')

/** Wraps text in a marker while keeping surrounding whitespace outside it (so `** x **` never happens). */
function wrap(text: string, mark: string): string {
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(text)
  if (!m || m[2] === '') return text
  return `${m[1]}${mark}${m[2]}${mark}${m[3]}`
}

function runToMd(run: Run): string {
  if (run.text === '\n') return '  \n'
  if (run.missing) return escapeMd(run.text)
  if (run.row) return escapeMd(run.text)
  if (run.noteLink) return `[[${escapeMd(run.text)}]]`
  let t = escapeMd(run.text)
  if (run.bold) t = wrap(t, '**')
  if (run.italic) t = wrap(t, '*')
  if (run.strike) t = wrap(t, '~~')
  if (run.underline) t = `<u>${t}</u>`
  return t
}

const inlineMd = (runs: Run[]) => runs.map(runToMd).join('')

const indentLines = (text: string, prefix: string) =>
  text
    .split('\n')
    .map((l) => (l ? prefix + l : l))
    .join('\n')

/** Renders blocks as Markdown chunks (each chunk is one block; chunks are joined by blank lines or line breaks). */
function blocksToMd(blocks: Block[]): string[] {
  return blocks.map((b) => {
    switch (b.type) {
      case 'heading':
        return `${'#'.repeat(b.level)} ${inlineMd(b.runs)}`
      case 'paragraph':
        return inlineMd(b.runs)
      case 'quote':
        return blocksToMd(b.blocks)
          .join('\n\n')
          .split('\n')
          .map((l) => (l ? `> ${l}` : '>'))
          .join('\n')
      case 'table':
        return b.rows
          .map((row) => tableRowText(row.cells))
          .filter(Boolean)
          .map(escapeMd)
          .join('\n\n')
      case 'drawing':
        return '_[Çizim]_'
      case 'list':
        return b.items
          .map((item, i) => {
            const marker = b.ordered ? `${b.start + i}. ` : '- '
            const [first, ...rest] = item
            const head = first ? blocksToMd([first])[0] : ''
            const body = rest.length ? blocksToMd(rest).join('\n') : ''
            const nested = body ? `\n${indentLines(body, ' '.repeat(marker.length))}` : ''
            return `${marker}${head}${nested}`
          })
          .join('\n')
    }
  })
}

function noteToMd(note: ExportNote, base: number): string {
  const hashes = '#'.repeat(Math.min(6, base + (note.depth ?? 0)))
  const title = note.title || (note.kindLabel ? '' : 'Başlıksız not')
  const text = note.kindLabel ? `${note.kindLabel}${title ? `: ${escapeMd(title)}` : ''}` : escapeMd(title)
  const head = `${note.number ? `${note.number} ` : ''}${text}`
  const meta = [note.pages, note.sourceTitle && escapeMd(note.sourceTitle), note.tags.length && `Etiketler: ${note.tags.map(escapeMd).join(', ')}`]
    .filter(Boolean)
    .join(' · ')
  const parts = [`${hashes} ${head}`]
  if (meta) parts.push(`_${meta}_`)
  parts.push(...blocksToMd(note.blocks))
  return parts.join('\n\n')
}

/** Full Markdown document: title, one `##` section per source (or month), notes as `###`, then Kaynakça. */
export function renderMarkdown(doc: ExportDocument): string {
  const out: string[] = [`# ${escapeMd(doc.title)}`, `_Dışa aktarma tarihi: ${doc.dateLabel}_`]
  const emit = (section: ExportSection, level: number) => {
    const hasSub = (section.sub ?? []).some((s) => s.notes.length > 0)
    if (section.heading) out.push(`${'#'.repeat(level)} ${escapeMd(section.heading)}`)
    if (section.notes.length === 0 && !hasSub) out.push('_Bu kaynak için henüz not yok._')
    for (const note of section.notes) out.push(noteToMd(note, 3))
    for (const sub of section.sub ?? []) if (sub.notes.length > 0) emit(sub, 3)
  }
  for (const section of doc.sections) emit(section, 2)
  if (doc.bibliography.length > 0) {
    out.push('## Kaynakça')
    out.push(doc.bibliography.map((c) => `- ${escapeMd(c)}`).join('\n'))
  }
  return `${out.join('\n\n')}\n`
}
