/** Pure helpers converting stored note values into TipTap documents. */

export interface DocJSON {
  type: 'doc'
  content: Record<string, unknown>[]
}

const EMPTY_DOC: DocJSON = { type: 'doc', content: [{ type: 'paragraph' }] }

export function emptyDoc(): DocJSON {
  return { type: 'doc', content: [{ type: 'paragraph' }] }
}

/** Convert plain text into a doc: one paragraph per line (empty lines kept as empty paragraphs). */
export function plainTextToDoc(text: string): DocJSON {
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  const content = lines.map((line) =>
    line === ''
      ? { type: 'paragraph' }
      : { type: 'paragraph', content: [{ type: 'text', text: line }] },
  )
  return { type: 'doc', content: content.length ? content : EMPTY_DOC.content }
}

/**
 * Normalize any stored note content into a TipTap doc JSON.
 * - `{ type: 'plain', text }` (legacy placeholder / PDF highlights) -> paragraphs
 * - `{ type: 'doc', ... }` -> returned as is
 * - anything else (null, strings, malformed) -> empty doc
 */
export function toEditorDoc(value: unknown): DocJSON {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const v = value as { type?: unknown; text?: unknown; content?: unknown }
    if (v.type === 'plain') {
      return typeof v.text === 'string' ? plainTextToDoc(v.text) : emptyDoc()
    }
    if (v.type === 'doc') {
      if (Array.isArray(v.content) && v.content.length > 0) return value as DocJSON
      return emptyDoc()
    }
  }
  return emptyDoc()
}
