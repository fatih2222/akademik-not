import { docToPlainText } from '../pages/templates'
import { markdownToDoc } from './markdownImport'

export const MARKDOWN_MAX_BYTES = 2 * 1024 * 1024

interface DocNode {
  type?: string
  text?: string
  attrs?: Record<string, unknown>
  content?: DocNode[]
}

function collectText(node: DocNode): string {
  if (typeof node.text === 'string') return node.text
  if (!Array.isArray(node.content)) return ''
  return node.content.map(collectText).join('')
}

function titleFromFileName(fileName?: string): string {
  if (!fileName) return ''
  return fileName.replace(/\.(?:md|markdown|txt)$/i, '').trim()
}

/**
 * Converts a Markdown string into a note payload (`title`, TipTap `content`, `plainText`).
 * If the document begins with an H1 heading, it becomes the title and is stripped from the body;
 * otherwise the file name (without `.md`/`.markdown`/`.txt`) is used as the title.
 */
export function markdownNote(
  md: string,
  fileName?: string,
): { title: string; content: Record<string, unknown>; plainText: string } {
  const doc = markdownToDoc(md)
  const blocks = Array.isArray(doc.content) ? (doc.content as DocNode[]) : []
  const first = blocks[0]

  let title: string
  let bodyBlocks: DocNode[]

  if (first && first.type === 'heading' && first.attrs?.level === 1) {
    title = collectText(first).trim()
    const rest = blocks.slice(1)
    bodyBlocks = rest.length > 0 ? rest : [{ type: 'paragraph' }]
  } else {
    title = titleFromFileName(fileName)
    bodyBlocks = blocks.length > 0 ? blocks : [{ type: 'paragraph' }]
  }

  const content: Record<string, unknown> = { type: 'doc', content: bodyBlocks }
  const plainText = docToPlainText(content)
  return { title, content, plainText }
}

const MARKDOWN_SIGNALS: readonly RegExp[] = [
  /^#{1,6} /m,
  /^[ \t]*[-*+] /m,
  /^[ \t]*\d+[.)] /m,
  /^[ \t]*> /m,
  /^[ \t]*(?:```|~~~)/m,
  /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/m,
  /\*\*[^*\n]+\*\*/,
  /\[[^\]\n]+\]\(https?:\/\/[^)\s]+\)/,
]

/**
 * Returns true if `text` contains at least two distinct Markdown syntax signals.
 * Avoids false positives on plain prose or single accidental markers like `2 * 3 = 6`.
 */
export function looksLikeMarkdown(text: string): boolean {
  if (!text || !text.trim()) return false
  let matches = 0
  for (const pattern of MARKDOWN_SIGNALS) {
    if (pattern.test(text)) {
      matches++
      if (matches >= 2) return true
    }
  }
  return false
}
