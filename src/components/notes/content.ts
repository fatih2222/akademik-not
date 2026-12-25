/** Editor-document helpers for the pages (the editor feature keeps its own copy private). */

type Json = Record<string, unknown>

/** Plain text -> editor document: one paragraph per line. */
export function plainTextToDoc(text: string): Json {
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  return {
    type: 'doc',
    content: lines.map((line) =>
      line === '' ? { type: 'paragraph' } : { type: 'paragraph', content: [{ type: 'text', text: line }] },
    ),
  }
}

/* ---------------------------------- markdown ---------------------------------- */

interface MdNode {
  type?: string
  text?: string
  attrs?: Record<string, unknown>
  marks?: { type: string; attrs?: Record<string, unknown> }[]
  content?: MdNode[]
}

function inline(nodes: MdNode[] = []): string {
  return nodes
    .map((n) => {
      if (n.type === 'hardBreak') return '  \n'
      if (n.type === 'noteLink') return `[[${String(n.attrs?.label ?? '')}]]`
      let t = n.text ?? inline(n.content)
      if (!t) return ''
      for (const m of n.marks ?? []) {
        if (m.type === 'bold') t = `**${t}**`
        else if (m.type === 'italic') t = `*${t}*`
        else if (m.type === 'underline') t = `<u>${t}</u>`
        else if (m.type === 'strike') t = `~~${t}~~`
        else if (m.type === 'code') t = `\`${t}\``
        else if (m.type === 'highlight') t = `==${t}==`
        else if (m.type === 'link' && typeof m.attrs?.href === 'string') t = `[${t}](${m.attrs.href})`
      }
      return t
    })
    .join('')
}

function indent(text: string, prefix: string): string {
  return text
    .split('\n')
    .map((l, i) => (i === 0 ? l : l ? prefix + l : l))
    .join('\n')
}

function block(node: MdNode, depth = 0): string {
  const kids = node.content ?? []
  switch (node.type) {
    case 'paragraph':
      return inline(kids)
    case 'heading': {
      const level = Math.min(6, Math.max(1, Number(node.attrs?.level) || 1))
      return `${'#'.repeat(level)} ${inline(kids)}`
    }
    case 'blockquote':
      return kids
        .map((k) => block(k, depth))
        .join('\n\n')
        .split('\n')
        .map((l) => `> ${l}`.trimEnd())
        .join('\n')
    case 'pageQuote': {
      const body = inline(kids)
      const page = typeof node.attrs?.page === 'number' && node.attrs.page > 0 ? ` (s. ${node.attrs.page})` : ''
      return `${body}${page}`
        .split('\n')
        .map((l) => `> ${l}`.trimEnd())
        .join('\n')
    }
    case 'drawing':
      return '_[Çizim]_'
    case 'codeBlock':
      return `\`\`\`\n${inline(kids)}\n\`\`\``
    case 'horizontalRule':
      return '---'
    case 'bulletList':
    case 'taskList':
      return kids.map((k) => listItem(k, '- ', depth)).join('\n')
    case 'orderedList': {
      const start = Number(node.attrs?.start) || 1
      return kids.map((k, i) => listItem(k, `${start + i}. `, depth)).join('\n')
    }
    case 'table':
      return table(kids)
    default:
      return kids.length ? kids.map((k) => block(k, depth)).join('\n\n') : (node.text ?? '')
  }
}

function listItem(node: MdNode, bullet: string, depth: number): string {
  const checked = node.type === 'taskItem' ? (node.attrs?.checked ? '[x] ' : '[ ] ') : ''
  const body = (node.content ?? []).map((k) => block(k, depth + 1)).join('\n')
  return `${bullet}${checked}${indent(body, ' '.repeat(bullet.length))}`
}

function cellText(cell: MdNode): string {
  const parts: string[] = []
  const visit = (n: MdNode) => {
    if (n.type === 'paragraph' || n.type === 'heading' || n.type === 'pageQuote') {
      const t = inline(n.content).replace(/\s*\n\s*/g, ' ').trim()
      if (t) parts.push(t)
    } else if (n.content?.length) {
      n.content.forEach(visit)
    } else if (n.text) {
      parts.push(n.text)
    }
  }
  ;(cell.content ?? []).forEach(visit)
  return parts.join(' ').replace(/\|/g, '\\|')
}

function table(rows: MdNode[]): string {
  const cells = rows.map((r) => (r.content ?? []).map(cellText))
  if (cells.length === 0) return ''
  const width = Math.max(...cells.map((r) => r.length))
  const pad = (r: string[]) => `| ${Array.from({ length: width }, (_, i) => r[i] ?? '').join(' | ')} |`
  const [head, ...rest] = cells
  return [pad(head), `| ${Array.from({ length: width }, () => '---').join(' | ')} |`, ...rest.map(pad)].join('\n')
}

export interface MarkdownInput {
  title: string
  content: unknown
  plainText: string
  sourceTitle?: string
  pages?: string
}

/** Note -> Markdown (title, source line, body). Falls back to plain text for legacy/unknown content. */
export function noteToMarkdown({ title, content, plainText, sourceTitle, pages }: MarkdownInput): string {
  let body = ''
  const c = content as MdNode | null
  if (c && typeof c === 'object' && c.type === 'doc') {
    body = (c.content ?? []).map((n) => block(n)).join('\n\n')
  } else if (c && typeof c === 'object' && c.type === 'plain' && typeof c.text === 'string') {
    body = c.text
  } else {
    body = plainText
  }
  const parts: string[] = []
  parts.push(`# ${title.trim() || 'Başlıksız not'}`)
  const ref = [sourceTitle, pages].filter(Boolean).join(', ')
  if (ref) parts.push(`*${ref}*`)
  if (body.trim()) parts.push(body.trim())
  return `${parts.join('\n\n')}\n`
}
