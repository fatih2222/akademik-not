/** Helpers to append a page quote (editor `pageQuote` node) to a stored note document. */

export interface QuoteRequest {
  /** Unique per request so a repeated quote of the same text still fires. */
  id: number
  page: number
  text: string
}

interface DocNode {
  type: string
  attrs?: Record<string, unknown>
  content?: DocNode[]
  text?: string
}

function plainToDoc(text: string): DocNode {
  const lines = text.split('\n')
  return {
    type: 'doc',
    content: lines.map((l) => (l ? { type: 'paragraph', content: [{ type: 'text', text: l }] } : { type: 'paragraph' })),
  }
}

/** Returns a doc JSON equal to `content` plus a trailing pageQuote and an empty paragraph to type in. */
export function appendPageQuote(content: unknown, page: number, text: string): unknown {
  const body = text.trim().replace(/\s+/g, ' ')
  let doc: DocNode
  const c = content as DocNode | null
  if (c && c.type === 'doc' && Array.isArray(c.content)) doc = { ...c, content: [...c.content] }
  else if (c && c.type === 'plain' && typeof (c as { text?: unknown }).text === 'string') doc = plainToDoc((c as { text: string }).text)
  else doc = { type: 'doc', content: [] }
  // Drop a trailing empty paragraph so quotes do not drift apart.
  const last = doc.content![doc.content!.length - 1]
  if (last && last.type === 'paragraph' && !last.content?.length) doc.content!.pop()
  if (body) doc.content!.push({ type: 'pageQuote', attrs: { page }, content: [{ type: 'text', text: body }] })
  doc.content!.push({ type: 'paragraph' })
  return doc
}
