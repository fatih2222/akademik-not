/** Pure helpers for links between notes (`noteLink` nodes inside the editor JSON). */

/**
 * Collects the target note ids of every `noteLink` node in an editor document, in document order,
 * without duplicates. Tolerates any value (null, legacy `{type:'plain'}`, malformed trees).
 */
export function extractLinkedNoteIds(content: unknown): string[] {
  const found = new Set<string>()
  const stack: unknown[] = [content]
  while (stack.length) {
    const node = stack.pop()
    if (!node || typeof node !== 'object') continue
    if (Array.isArray(node)) {
      for (let i = node.length - 1; i >= 0; i--) stack.push(node[i])
      continue
    }
    const n = node as { type?: unknown; attrs?: unknown; content?: unknown }
    if (n.type === 'noteLink' && n.attrs && typeof n.attrs === 'object') {
      const id = (n.attrs as { noteId?: unknown }).noteId
      if (typeof id === 'string' && id) found.add(id)
    }
    if (n.content) stack.push(n.content)
  }
  return [...found]
}
