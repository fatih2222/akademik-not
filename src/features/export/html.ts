/**
 * Print renderer: export document model -> one standalone, escaped HTML string with an embedded
 * print stylesheet (A4, black on white). Used by `print.ts` to let the browser "save as PDF";
 * text stays real text. Pure: no DOM access, so it is unit-testable.
 */
import { DRAWING_WIDTH, strokePath, type InkColor, type StoredStroke } from '../editor/drawing'
import type { Block, ExportDocument, ExportNote, Run } from './model'

export function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}

const INK_FILL: Record<InkColor, string> = {
  ink: '#111111',
  red: '#b3261e',
  green: '#1e7a3c',
  accent: '#7a4b21',
}
const HIGHLIGHT_FILL = '#ffd60a'

function runHtml(run: Run): string {
  if (run.text === '\n') return '<br>'
  let t = escapeHtml(run.text)
  if (run.bold) t = `<strong>${t}</strong>`
  if (run.italic) t = `<em>${t}</em>`
  if (run.underline) t = `<u>${t}</u>`
  if (run.strike) t = `<s>${t}</s>`
  return t
}

const inlineHtml = (runs: Run[]) => runs.map(runHtml).join('')

function drawingSvg(strokes: StoredStroke[], height: number): string {
  const paths = strokes
    .map((s) => {
      const d = strokePath(s)
      if (!d) return ''
      const hl = s.t === 'highlighter'
      const fill = hl && s.c === 'ink' ? HIGHLIGHT_FILL : INK_FILL[s.c]
      return `<path d="${d}" fill="${fill}"${hl ? ' opacity="0.45"' : ''}/>`
    })
    .join('')
  return (
    `<figure class="drawing"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${DRAWING_WIDTH} ${height}" ` +
    `width="100%" role="img" aria-label="Çizim">${paths}</svg></figure>`
  )
}

/** Content headings (levels 3..6 in the model) sit below the note title (h3). */
const contentHeadingLevel = (level: number) => Math.min(6, Math.max(4, level + 1))

function blocksHtml(blocks: Block[]): string {
  return blocks
    .map((b): string => {
      switch (b.type) {
        case 'heading': {
          const l = contentHeadingLevel(b.level)
          return `<h${l}>${inlineHtml(b.runs)}</h${l}>`
        }
        case 'paragraph':
          return `<p>${inlineHtml(b.runs)}</p>`
        case 'quote':
          return `<blockquote>${blocksHtml(b.blocks)}</blockquote>`
        case 'list': {
          const tag = b.ordered ? 'ol' : 'ul'
          const start = b.ordered && b.start !== 1 ? ` start="${b.start}"` : ''
          return `<${tag}${start}>${b.items.map((item) => `<li>${blocksHtml(item)}</li>`).join('')}</${tag}>`
        }
        case 'table': {
          const rows = b.rows
            .map((row) => {
              const tag = row.header ? 'th' : 'td'
              return `<tr>${row.cells.map((c) => `<${tag}>${inlineHtml(c)}</${tag}>`).join('')}</tr>`
            })
            .join('')
          return `<table>${rows}</table>`
        }
        case 'drawing':
          return drawingSvg(b.strokes, b.height)
      }
    })
    .join('')
}

/** Roughly short enough to keep on one page. */
const SHORT_BLOCKS = 6

function noteHtml(note: ExportNote): string {
  const head = `${escapeHtml(note.kindLabel)}${note.title ? `: ${escapeHtml(note.title)}` : ''}`
  const meta = [note.pages, note.sourceTitle, note.tags.length ? `Etiketler: ${note.tags.join(', ')}` : undefined]
    .filter(Boolean)
    .map((m) => escapeHtml(m!))
    .join(' · ')
  const hasDrawing = note.blocks.some((b) => b.type === 'drawing')
  const cls = note.blocks.length <= SHORT_BLOCKS && !hasDrawing ? 'note short' : 'note'
  return (
    `<article class="${cls}"><h3>${head}</h3>` +
    (meta ? `<p class="meta">${meta}</p>` : '') +
    `<div class="body">${blocksHtml(note.blocks)}</div></article>`
  )
}

const STYLE = `
@page { size: A4; margin: 18mm 16mm; @bottom-center { content: counter(page); font: 9pt system-ui, sans-serif; color: #666; } }
* { box-sizing: border-box; }
html { background: #fff; color: #000; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { margin: 0 auto; max-width: 178mm; font: 11pt/1.55 'Literata Variable', Georgia, 'Iowan Old Style', 'Times New Roman', serif; color: #000; background: #fff; }
h1, h2, h3, h4, h5, h6 { font-family: 'Inter Variable', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; line-height: 1.25; margin: 1.1em 0 0.4em; break-after: avoid; page-break-after: avoid; }
h1 { font-size: 22pt; margin-top: 0; }
h2 { font-size: 15pt; margin-top: 1.6em; border-bottom: 0.5pt solid #bbb; padding-bottom: 0.2em; }
h3 { font-size: 12.5pt; margin-top: 1.2em; }
h4 { font-size: 11.5pt; } h5, h6 { font-size: 11pt; }
p { margin: 0 0 0.6em; orphans: 3; widows: 3; }
.date, .meta, .empty { color: #666; font-size: 9.5pt; }
.date { margin: 0 0 1.4em; font-style: italic; }
.meta { margin: -0.2em 0 0.6em; break-after: avoid; page-break-after: avoid; }
.empty { font-style: italic; }
.note { margin-bottom: 1.2em; }
.note.short { break-inside: avoid; page-break-inside: avoid; }
blockquote { margin: 0.6em 0 0.8em 0.4em; padding: 0.1em 0 0.1em 1em; border-left: 2.5pt solid #999; font-style: italic; font-size: 11.5pt; color: #222; break-inside: avoid; page-break-inside: avoid; }
blockquote p { margin-bottom: 0.4em; }
ul, ol { margin: 0 0 0.7em; padding-left: 1.4em; }
li > p { margin-bottom: 0.2em; }
table { width: 100%; border-collapse: collapse; margin: 0.6em 0 0.9em; font-size: 10pt; break-inside: avoid; page-break-inside: avoid; }
th, td { border: 0.5pt solid #999; padding: 0.3em 0.5em; text-align: left; vertical-align: top; }
th { background: #eee; font-weight: 700; }
tr { break-inside: avoid; page-break-inside: avoid; }
figure.drawing { margin: 0.6em 0 0.9em; break-inside: avoid; page-break-inside: avoid; }
figure.drawing svg { display: block; width: 100%; height: auto; }
.bib ol, .bib ul { list-style: none; padding: 0; }
.bib li { padding-left: 2em; text-indent: -2em; margin-bottom: 0.5em; }
@media screen { body { padding: 12mm 10mm; } }
`

function page(title: string, body: string): string {
  return (
    `<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>` +
    `<meta name="viewport" content="width=device-width, initial-scale=1"><style>${STYLE}</style></head>` +
    `<body>${body}</body></html>`
  )
}

/** A single note as its own page: note title as h1, optional citation line, pages/tags, body. */
export function renderNoteHtml(note: ExportNote, title: string, citation?: string): string {
  const meta = [note.pages, note.tags.length ? `Etiketler: ${note.tags.join(', ')}` : undefined]
    .filter(Boolean)
    .map((m) => escapeHtml(m!))
    .join(' · ')
  return page(
    title,
    `<header><h1>${escapeHtml(title)}</h1>` +
      (citation ? `<p class="meta">${escapeHtml(citation)}</p>` : '') +
      (meta ? `<p class="meta">${meta}</p>` : '') +
      `</header><div class="body">${blocksHtml(note.blocks)}</div>`,
  )
}

/** Renders the whole document as a standalone HTML page (all text escaped). */
export function renderHtml(doc: ExportDocument): string {
  const parts: string[] = [
    `<header><h1>${escapeHtml(doc.title)}</h1><p class="date">Dışa aktarma tarihi: ${escapeHtml(doc.dateLabel)}</p></header>`,
  ]
  for (const section of doc.sections) {
    parts.push(`<section><h2>${escapeHtml(section.heading)}</h2>`)
    if (section.notes.length === 0) parts.push('<p class="empty">Bu kaynak için henüz not yok.</p>')
    for (const note of section.notes) parts.push(noteHtml(note))
    parts.push('</section>')
  }
  if (doc.bibliography.length > 0) {
    parts.push(
      `<section class="bib"><h2>Kaynakça</h2><ul>${doc.bibliography.map((c) => `<li>${escapeHtml(c)}</li>`).join('')}</ul></section>`,
    )
  }
  return page(doc.title, parts.join(''))
}
