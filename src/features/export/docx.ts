/**
 * Word (.docx) renderer. Loaded lazily (dynamic import from the dialog) so the `docx` package
 * never enters the main bundle.
 */
import { BorderStyle, Document, ExternalHyperlink, HeadingLevel, Packer, Paragraph, TextRun } from 'docx'
import { tableRowText, type Block, type ExportDocument, type ExportNote, type ExportSection, type Run } from './model'

const HEADINGS = [
  HeadingLevel.HEADING_1,
  HeadingLevel.HEADING_2,
  HeadingLevel.HEADING_3,
  HeadingLevel.HEADING_4,
  HeadingLevel.HEADING_5,
  HeadingLevel.HEADING_6,
] as const

const LIST_STEP = 360 // twips (0.25 inch)
const QUOTE_INDENT = 567 // 1 cm
const GREY = '6B6B6B'

interface Ctx {
  /** Nesting level of lists (0 = none). */
  level: number
  quote: boolean
}

const SAFE_HREF = /^(https?:|mailto:|tel:)/i
const HEX_COLOR = /^#[0-9a-f]{6}$/i

function runsToText(runs: Run[], extra: { color?: string; size?: number; italics?: boolean } = {}): (TextRun | ExternalHyperlink)[] {
  const out: (TextRun | ExternalHyperlink)[] = []
  for (const r of runs) {
    const isLink = !!r.href && SAFE_HREF.test(r.href)
    const shading =
      r.highlight !== undefined ? { fill: HEX_COLOR.test(r.highlight) ? r.highlight.slice(1) : 'FFF3B0' } : undefined
    const pieces = r.text.split('\n').map(
      (part, i) =>
        new TextRun({
          text: part,
          bold: r.bold,
          italics: r.italic || extra.italics,
          strike: r.strike,
          underline: r.underline || isLink ? {} : undefined,
          font: r.code ? 'Consolas' : undefined,
          shading,
          color: isLink ? '1155CC' : extra.color,
          size: extra.size,
          break: i > 0 ? 1 : undefined,
        }),
    )
    if (isLink) out.push(new ExternalHyperlink({ link: r.href!, children: pieces }))
    else out.push(...pieces)
  }
  return out
}

function bibHtmlToRuns(html: string): TextRun[] {
  const unescape = (s: string) =>
    s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
  const runs: TextRun[] = []
  for (const part of html.split(/(<i>[\s\S]*?<\/i>)/)) {
    if (!part) continue
    const m = /^<i>([\s\S]*)<\/i>$/.exec(part)
    runs.push(new TextRun({ text: unescape(m ? m[1] : part), italics: !!m }))
  }
  return runs
}

function baseLeft(ctx: Ctx): number {
  return (ctx.quote ? QUOTE_INDENT : 0) + ctx.level * LIST_STEP
}

function blocksToParagraphs(blocks: Block[], ctx: Ctx): Paragraph[] {
  const out: Paragraph[] = []
  for (const b of blocks) {
    switch (b.type) {
      case 'heading':
        out.push(new Paragraph({ heading: HEADINGS[b.level - 1], children: runsToText(b.runs) }))
        break
      case 'paragraph':
        out.push(
          new Paragraph({
            children: runsToText(b.runs),
            indent: baseLeft(ctx) ? { left: baseLeft(ctx) } : undefined,
            border: ctx.quote
              ? { left: { style: BorderStyle.SINGLE, size: 12, color: 'A0A0A0', space: 8 } }
              : undefined,
            spacing: { after: 120 },
          }),
        )
        break
      case 'code':
        out.push(
          new Paragraph({
            children: b.text.split('\n').map((line, i) => new TextRun({ text: line, font: 'Consolas', size: 20, break: i > 0 ? 1 : undefined })),
            indent: { left: baseLeft(ctx) + LIST_STEP / 2 },
            shading: { fill: 'F5F5F3' },
            spacing: { after: 120 },
          }),
        )
        break
      case 'quote':
        out.push(...blocksToParagraphs(b.blocks, { ...ctx, quote: true }))
        break
      case 'table':
        // Simple fallback: one paragraph per row, cells joined by |.
        for (const row of b.rows) {
          const text = tableRowText(row.cells)
          if (text) out.push(...blocksToParagraphs([{ type: 'paragraph', runs: [{ text }] }], ctx))
        }
        break
      case 'drawing':
        out.push(...blocksToParagraphs([{ type: 'paragraph', runs: [{ text: '[Çizim]', italic: true }] }], ctx))
        break
      case 'list':
        b.items.forEach((item, i) => {
          const marker = b.ordered ? `${b.start + i}. ` : '• '
          const [first, ...rest] = item
          if (first && first.type === 'paragraph') {
            out.push(
              new Paragraph({
                children: runsToText([{ text: marker }, ...first.runs]),
                indent: { left: baseLeft(ctx) + LIST_STEP, hanging: LIST_STEP },
                border: ctx.quote
                  ? { left: { style: BorderStyle.SINGLE, size: 12, color: 'A0A0A0', space: 8 } }
                  : undefined,
                spacing: { after: 80 },
              }),
            )
          } else if (first) {
            out.push(...blocksToParagraphs([first], { ...ctx, level: ctx.level + 1 }))
          }
          if (rest.length) out.push(...blocksToParagraphs(rest, { ...ctx, level: ctx.level + 1 }))
        })
        break
    }
  }
  return out
}

function noteParagraphs(note: ExportNote): Paragraph[] {
  const title = note.title || (note.kindLabel ? '' : 'Başlıksız not')
  const text = note.kindLabel ? `${note.kindLabel}${title ? `: ${title}` : ''}` : title
  const head = `${note.number ? `${note.number} ` : ''}${text}`
  const meta = [note.pages, note.sourceTitle]
    .filter(Boolean)
    .join(' · ')
  const out = [new Paragraph({ heading: HEADINGS[Math.min(5, 2 + (note.depth ?? 0))], children: [new TextRun({ text: head })] })]
  if (meta) {
    out.push(
      new Paragraph({ children: [new TextRun({ text: meta, color: GREY, size: 18 })], spacing: { after: 120 } }),
    )
  }
  out.push(...blocksToParagraphs(note.blocks, { level: 0, quote: false }))
  return out
}

/** Builds the .docx file as a Blob. */
export async function renderDocx(doc: ExportDocument): Promise<Blob> {
  const children: Paragraph[] = [
    new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun({ text: doc.title })] }),
    new Paragraph({
      children: [new TextRun({ text: `Dışa aktarma tarihi: ${doc.dateLabel}`, color: GREY, italics: true })],
      spacing: { after: 240 },
    }),
  ]

  const emit = (section: ExportSection, heading: (typeof HEADINGS)[number]) => {
    const hasSub = (section.sub ?? []).some((s) => s.notes.length > 0)
    if (section.heading) children.push(new Paragraph({ heading, children: [new TextRun({ text: section.heading })] }))
    if (section.notes.length === 0 && !hasSub) {
      children.push(
        new Paragraph({ children: [new TextRun({ text: 'Bu kaynak için henüz not yok.', color: GREY, italics: true })] }),
      )
    }
    for (const note of section.notes) children.push(...noteParagraphs(note))
    for (const sub of section.sub ?? []) if (sub.notes.length > 0) emit(sub, HeadingLevel.HEADING_3)
  }
  for (const section of doc.sections) emit(section, HeadingLevel.HEADING_2)

  if (doc.bibliography.length > 0) {
    children.push(new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun({ text: 'Kaynakça' })] }))
    doc.bibliography.forEach((citation, i) => {
      const html = doc.bibliographyHtml?.[i]
      children.push(
        new Paragraph({
          children: html ? bibHtmlToRuns(html) : [new TextRun({ text: citation })],
          indent: { left: LIST_STEP * 2, hanging: LIST_STEP * 2 },
          spacing: { after: 120 },
        }),
      )
    })
  }

  const file = new Document({
    creator: 'Şerh',
    title: doc.title,
    styles: { default: { document: { run: { font: 'Calibri', size: 22 } } } },
    sections: [{ children }],
  })
  return Packer.toBlob(file)
}
