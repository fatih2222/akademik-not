/**
 * Print renderer: export document model -> one standalone, escaped HTML string with an embedded
 * print stylesheet (A4, black on white). Used by `print.ts` to let the browser "save as PDF";
 * text stays real text. Pure: no DOM access, so it is unit-testable.
 */
import { DRAWING_WIDTH, strokePath, type InkColor, type StoredStroke } from '../editor/drawing'
import type { Block, ExportDocument, ExportNote, ExportSection, Run } from './model'
import type { NoteTreeInfo } from './noteTree'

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

/** Ids of the notes printed in the document being rendered: links to them become in-document anchors. */
let printedIds: ReadonlySet<string> = new Set()
const anchorOf = (id: string) => `n-${id}`

const SAFE_HREF = /^(https?:|mailto:|tel:)/i
const HEX_COLOR = /^#[0-9a-f]{6}$/i

function runHtml(run: Run): string {
  if (run.text === '\n') return '<br>'
  if (run.missing) return `<em class="gone">${escapeHtml(run.text)}</em>`
  if (run.noteLink) {
    const title = escapeHtml(run.text)
    return printedIds.has(run.noteLink)
      ? `<a class="nl" href="#${escapeHtml(anchorOf(run.noteLink))}">→ ${title}</a>`
      : `<em>${title}</em>`
  }
  let t = escapeHtml(run.text)
  if (run.code) t = `<code>${t}</code>`
  if (run.bold) t = `<strong>${t}</strong>`
  if (run.italic) t = `<em>${t}</em>`
  if (run.underline) t = `<u>${t}</u>`
  if (run.strike) t = `<s>${t}</s>`
  if (run.highlight !== undefined) {
    const style = HEX_COLOR.test(run.highlight) ? ` style="background:${run.highlight}"` : ''
    t = `<mark${style}>${t}</mark>`
  }
  if (run.href && SAFE_HREF.test(run.href)) t = `<a href="${escapeHtml(run.href)}">${t}</a>`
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
        case 'code':
          return `<pre><code>${escapeHtml(b.text)}</code></pre>`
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

/** Roughly short enough to keep on one page (about six lines). */
const SHORT_BLOCKS = 6
const isShort = (note: ExportNote) => note.blocks.length <= SHORT_BLOCKS && !note.blocks.some((b) => b.type === 'drawing')

/** "Kind: Title" (free notes: just the title), with the tree number in front. */
function noteHead(note: ExportNote): string {
  const title = note.title || (note.kindLabel ? '' : 'Başlıksız not')
  const text = note.kindLabel ? `${note.kindLabel}${title ? `: ${title}` : ''}` : title
  return `${note.number ? `${escapeHtml(note.number)} ` : ''}${escapeHtml(text)}`
}

/** Note title level by tree depth: depth 0 = base, one smaller step per level, never below h6. */
const levelFor = (base: number, depth: number | undefined) => Math.min(6, base + (depth ?? 0))

function noteHtml(note: ExportNote): string {
  const level = levelFor(3, note.depth)
  const head = noteHead(note)
  const meta = [note.pages, note.sourceTitle]
    .filter(Boolean)
    .map((m) => escapeHtml(m!))
    .join(' · ')
  const short = isShort(note)
  // Sub-notes start on a new page unless they are very short.
  const cls = ['note', short ? 'short' : '', (note.depth ?? 0) > 0 && !short ? 'brk' : ''].filter(Boolean).join(' ')
  return (
    `<article class="${cls}"${note.id ? ` id="${escapeHtml(anchorOf(note.id))}"` : ''}><h${level}${level > 3 ? ' class="nh"' : ''}>${head}</h${level}>` +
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
.note.brk { break-before: page; page-break-before: always; }
.note.short { break-inside: avoid; page-break-inside: avoid; }
blockquote { margin: 0.6em 0 0.8em 0.4em; padding: 0.1em 0 0.1em 1em; border-left: 2.5pt solid #999; font-style: italic; font-size: 11.5pt; color: #222; break-inside: avoid; page-break-inside: avoid; }
blockquote p { margin-bottom: 0.4em; }
code { font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace; font-size: 9.5pt; }
pre { margin: 0.6em 0 0.9em; padding: 0.55em 0.75em; background: #f5f5f3; border-radius: 4pt; white-space: pre-wrap; overflow-wrap: anywhere; break-inside: avoid; page-break-inside: avoid; }
mark { background: #fff3b0; color: inherit; padding: 0 0.1em; }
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
h4.nh, h5.nh, h6.nh { font-size: 11.5pt; margin-top: 1em; }
.body h4, .body h5, .body h6 { font-size: 11pt; }
a.nl { color: #000; text-decoration: none; border-bottom: 0.5pt solid #888; font-style: italic; }
em.gone { color: #777; }
.notepage h2 { font-size: 15pt; margin-top: 0; border-bottom: 0; padding-bottom: 0; }
.notepage h3 { font-size: 13pt; margin-top: 0; }
.notepage h4 { font-size: 11.5pt; margin-top: 0; }
.notepage h5, .notepage h6 { font-size: 11pt; margin-top: 0; }
.tree.toc { margin-bottom: 1.8em; }
.tree.toc a { color: inherit; text-decoration: none; }
.tree.toc .num { margin-right: 0.1em; }
.toc .up > .n .t { color: #444; font-weight: 650; }
.notepage.brk { break-before: page; page-break-before: always; }
.tree { margin: 1em 0 1.6em; padding: 0.9em 1.1em 0.8em; border-radius: 6pt; background: #f7f7f5; font-family: 'Inter Variable', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; font-size: 9.5pt; line-height: 1.35; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.tree.short { break-inside: avoid; page-break-inside: avoid; }
.tree h2 { font-size: 8pt; margin: 0 0 0.7em; padding: 0; border: 0; color: #777; font-weight: 600; text-transform: uppercase; letter-spacing: 0.08em; }
.tree ul { list-style: none; margin: 0; padding: 0 0 0 2.6pt; }
.tree > ul { padding-left: 0; }
.tree li { position: relative; margin: 0; padding: 0.22em 0 0.22em 16pt; break-inside: avoid; page-break-inside: avoid; }
.tree > ul > li { padding-left: 0; }
/* Branches: an elbow into each node, and the trunk continuing past every node but the last. */
.tree ul ul > li::before { content: ''; position: absolute; left: 0; top: 0; width: 11pt; height: 0.95em; border-left: 0.9pt solid #b8b8b2; border-bottom: 0.9pt solid #b8b8b2; border-bottom-left-radius: 5pt; }
.tree ul ul > li:not(:last-child)::after { content: ''; position: absolute; left: 0; top: 0; bottom: 0; border-left: 0.9pt solid #b8b8b2; }
.tree .n { display: flex; align-items: baseline; gap: 0.45em; }
.tree .dot { flex: none; width: 5pt; height: 5pt; border-radius: 50%; background: #b8b8b2; transform: translateY(-0.05em); }
.tree .t { font-weight: 500; }
.tree .tm { color: #888; font-weight: 400; font-size: 8.5pt; }
.tree .num { color: #999; font-variant-numeric: tabular-nums; font-size: 8.5pt; }
.tree .dt { margin-left: auto; padding-left: 1em; color: #999; font-size: 8.5pt; font-variant-numeric: tabular-nums; white-space: nowrap; }
.tree .up .t { color: #555; }
.tree .up > .n .dot { background: #fff; border: 0.9pt solid #999; }
.tree .me > .n .t { font-weight: 700; color: #000; }
.tree .me > .n .dot { width: 7pt; height: 7pt; background: #111; }
.tree .me > .n .t::after { content: 'bu not'; margin-left: 0.5em; padding: 0.05em 0.45em; border-radius: 3pt; background: #111; color: #fff; font-size: 7pt; font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase; vertical-align: 0.1em; }
.tree .d1 > .n .t { font-weight: 650; }
.tree .d1:not(:last-child) { padding-bottom: 0.6em; }
@media screen { body { padding: 12mm 10mm; } }
`

function page(title: string, body: string): string {
  return (
    `<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>` +
    `<meta name="viewport" content="width=device-width, initial-scale=1"><style>${STYLE}</style></head>` +
    `<body>${body}</body></html>`
  )
}

/** The "Not ağacı" block: one branching diagram from the top ancestor down through this note to its subtree. */
export function treeBlockHtml(info: NoteTreeInfo, showNumbers = true): string {
  const muted = (parts: (string | undefined)[]) => {
    const t = parts
      .filter(Boolean)
      .map((p) => escapeHtml(p!))
      .join(' · ')
    return t ? ` <span class="tm">${t}</span>` : ''
  }
  const node = (inner: string) => `<div class="n"><span class="dot"></span>${inner}</div>`

  // Subtree (pre-order with depths) -> nested lists.
  let sub = ''
  let depth = 0
  for (const e of info.entries) {
    if (e.depth > depth) sub += '<ul>'.repeat(e.depth - depth)
    else sub += '</li>' + '</ul></li>'.repeat(depth - e.depth)
    depth = e.depth
    sub +=
      `<li class="d${e.depth}">` +
      node(
        `${showNumbers && !e.ownNumbered ? `<span class="num">${escapeHtml(e.number)}</span>` : ''}<span class="t">${escapeHtml(e.title)}</span>${muted([e.kindLabel, e.pages])}<span class="dt">${escapeHtml(e.edited)}</span>`,
      )
  }
  if (depth > 0) sub += '</li>' + '</ul></li>'.repeat(depth - 1) + '</ul>'

  let html =
    `<li class="me">` + node(`${showNumbers && info.current.number ? `<span class="num">${escapeHtml(info.current.number)}</span>` : ''}<span class="t">${escapeHtml(info.current.title)}</span>${muted([info.current.kindLabel])}`) + sub + '</li>'
  for (let i = info.ancestors.length - 1; i >= 0; i--) {
    const a = info.ancestors[i]
    html = `<li class="up">` + node(`<span class="t">${escapeHtml(a.title)}</span>${muted([a.kindLabel, a.source])}`) + `<ul>${html}</ul></li>`
  }
  const cls = info.ancestors.length + info.entries.length <= 14 ? 'tree short' : 'tree'
  return `<section class="${cls}" aria-label="Not ağacı"><h2>Not ağacı</h2><ul>${html}</ul></section>`
}

export interface NotePageInput {
  note: ExportNote
  title: string
  citation?: string
  /** Tree numbering prefix shown before the title ("1.2"). */
  number?: string
  tree?: NoteTreeInfo
  /** One-line "Üst not: A › B". */
  breadcrumb?: string
  /** Level in the printed tree (0 = the note printed first); smaller headings further down. */
  depth?: number
  /** Print tree numbers in the "Not ağacı" block (default true). */
  showNumbers?: boolean
}

function notePageHtml(item: NotePageInput, pageBreak: boolean): string {
  const { note } = item
  const meta = [note.pages]
    .filter(Boolean)
    .map((m) => escapeHtml(m!))
    .join(' · ')
  const heading = `${item.number ? `${escapeHtml(item.number)} ` : ''}${escapeHtml(item.title)}`
  const level = levelFor(1, item.depth)
  return (
    `<section class="notepage${pageBreak ? ' brk' : ''}"${note.id ? ` id="${escapeHtml(anchorOf(note.id))}"` : ''}><header><h${level}>${heading}</h${level}>` +
    (item.breadcrumb ? `<p class="meta">${escapeHtml(item.breadcrumb)}</p>` : '') +
    (item.citation ? `<p class="meta">${escapeHtml(item.citation)}</p>` : '') +
    (meta ? `<p class="meta">${meta}</p>` : '') +
    (item.tree ? treeBlockHtml(item.tree, item.showNumbers ?? true) : '') +
    `</header><div class="body">${blocksHtml(note.blocks)}</div></section>`
  )
}

/** A single note as its own page: note title as h1, optional citation line, pages, tree, body. */
export function renderNoteHtml(note: ExportNote, title: string, citation?: string, tree?: NoteTreeInfo): string {
  printedIds = new Set(note.id ? [note.id] : [])
  return page(title, notePageHtml({ note, title, citation, tree }, false))
}

/** Several notes in one document, each starting on a new page. */
export function renderNotesHtml(items: NotePageInput[], docTitle: string): string {
  printedIds = new Set(items.map((it) => it.note.id).filter((id): id is string => !!id))
  return page(docTitle, items.map((it, i) => notePageHtml(it, i > 0 && !isShort(it.note))).join(''))
}

interface TocNode {
  id?: string
  label: string
  number?: string
  meta?: string
  children: TocNode[]
}

/** Nested contents nodes from a flat, depth-tagged note list. */
function tocNodes(notes: ExportNote[]): TocNode[] {
  const roots: TocNode[] = []
  const stack: { depth: number; node: TocNode }[] = []
  for (const n of notes) {
    const node: TocNode = {
      id: n.id,
      label: n.title || (n.kindLabel ? n.kindLabel : 'Başlıksız not'),
      number: n.number,
      meta: n.pages,
      children: [],
    }
    const depth = n.depth ?? 0
    while (stack.length > 0 && stack[stack.length - 1].depth >= depth) stack.pop()
    const parent = stack[stack.length - 1]
    if (parent) parent.node.children.push(node)
    else roots.push(node)
    stack.push({ depth, node })
  }
  return roots
}

function sectionToc(section: ExportSection): TocNode[] {
  const own = tocNodes(section.notes)
  const subs = (section.sub ?? []).filter((s) => s.notes.length > 0).map((s) => ({ label: s.heading, children: tocNodes(s.notes) }))
  const label = section.tocLabel ?? section.heading
  // A shelf without sources has no heading of its own: its notes are the roots.
  return label ? [{ label, children: [...own, ...subs] }] : [...own, ...subs]
}

function tocHtml(doc: ExportDocument): string {
  const count = doc.sections.reduce((n, s) => n + s.notes.length + (s.sub ?? []).reduce((m, x) => m + x.notes.length, 0), 0)
  if (count < 2) return ''
  const list = (nodes: TocNode[]): string =>
    `<ul>${nodes
      .map((n) => {
        const label = n.id ? `<a href="#${escapeHtml(anchorOf(n.id))}">${escapeHtml(n.label)}</a>` : escapeHtml(n.label)
        const num = n.number ? `<span class="num">${escapeHtml(n.number)}</span>` : ''
        const meta = n.meta ? ` <span class="tm">${escapeHtml(n.meta)}</span>` : ''
        const cls = !n.id && n.children.length > 0 ? ' class="up"' : ''
        return `<li${cls}><div class="n"><span class="dot"></span>${num}<span class="t">${label}</span>${meta}</div>${n.children.length > 0 ? list(n.children) : ''}</li>`
      })
      .join('')}</ul>`
  // With a single section the document title already is the root of the contents.
  const roots = doc.sections.length === 1 ? (doc.sections[0].tocLabel ?? doc.sections[0].heading ? (sectionToc(doc.sections[0])[0]?.children ?? []) : sectionToc(doc.sections[0])) : doc.sections.flatMap(sectionToc)
  return `<section class="tree toc" aria-label="İçindekiler"><h2>İçindekiler</h2>${list(roots)}</section>`
}

function sectionHtml(section: ExportSection, level: 2 | 3, parts: string[]): void {
  const hasSub = (section.sub ?? []).some((s) => s.notes.length > 0)
  parts.push(`<section>`)
  if (section.heading) parts.push(`<h${level}>${escapeHtml(section.heading)}</h${level}>`)
  if (section.notes.length === 0 && !hasSub) parts.push('<p class="empty">Bu kaynak için henüz not yok.</p>')
  for (const note of section.notes) parts.push(noteHtml(note))
  for (const sub of section.sub ?? []) if (sub.notes.length > 0) sectionHtml(sub, 3, parts)
  parts.push('</section>')
}

function allNoteIds(doc: ExportDocument): Set<string> {
  const ids = new Set<string>()
  const visit = (s: ExportSection) => {
    for (const n of s.notes) if (n.id) ids.add(n.id)
    s.sub?.forEach(visit)
  }
  doc.sections.forEach(visit)
  return ids
}

/** Renders the whole document as a standalone HTML page (all text escaped). */
export function renderHtml(doc: ExportDocument): string {
  printedIds = allNoteIds(doc)
  const parts: string[] = [
    `<header><h1>${escapeHtml(doc.title)}</h1><p class="date">Dışa aktarma tarihi: ${escapeHtml(doc.dateLabel)}</p></header>`,
    tocHtml(doc),
  ]
  for (const section of doc.sections) sectionHtml(section, 2, parts)
  if (doc.bibliography.length > 0) {
    parts.push(
      `<section class="bib"><h2>Kaynakça</h2><ul>${doc.bibliography.map((c, i) => `<li>${doc.bibliographyHtml?.[i] ?? escapeHtml(c)}</li>`).join('')}</ul></section>`,
    )
  }
  return page(doc.title, parts.join(''))
}
