/** Pure helpers for the `[[` note-link picker. */
import { foldForMenu } from './slash'

export interface LinkCandidate {
  id: string
  title: string
  plainText: string
  updatedAt: number
}

/** Detect `[[query` at the end of the text before the cursor. `length` = characters to delete. */
export function matchNoteLink(textBefore: string): { query: string; length: number } | null {
  const m = /\[\[([^[\]\n]{0,60})$/.exec(textBefore)
  if (!m) return null
  return { query: m[1], length: m[1].length + 2 }
}

/** True when the characters of `q` appear in `s` in order. */
function isSubsequence(q: string, s: string): boolean {
  let i = 0
  for (let j = 0; j < s.length && i < q.length; j++) if (s[j] === q[i]) i++
  return i === q.length
}

/**
 * Ranks notes for a query (Turkish-insensitive): title prefix, title word prefix, title substring,
 * fuzzy title subsequence, then body text. Empty query = most recently edited. Ties: newest edit first.
 */
export function rankLinkCandidates(query: string, notes: readonly LinkCandidate[], limit = 8, excludeId?: string): LinkCandidate[] {
  const q = foldForMenu(query.trim())
  const pool = notes.filter((n) => n.id !== excludeId)
  if (!q) return [...pool].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, limit)
  const scored: { n: LinkCandidate; score: number }[] = []
  for (const n of pool) {
    const title = foldForMenu(n.title)
    let score = -1
    if (title.startsWith(q)) score = 0
    else if (title.split(/\s+/).some((w) => w.startsWith(q))) score = 1
    else if (title.includes(q)) score = 2
    else if (q.length >= 2 && isSubsequence(q, title)) score = 3
    else if (foldForMenu(n.plainText).includes(q)) score = 4
    if (score >= 0) scored.push({ n, score })
  }
  return scored.sort((a, b) => a.score - b.score || b.n.updatedAt - a.n.updatedAt).slice(0, limit).map((s) => s.n)
}

/** Label stored in the link node for a note title. */
export function linkLabel(title: string): string {
  return title.trim() || 'Başlıksız not'
}

/** Label of the first `noteLink` to `noteId` inside an editor document (null when none). */
export function findLinkLabel(content: unknown, noteId: string): string | null {
  const stack: unknown[] = [content]
  while (stack.length) {
    const node = stack.pop()
    if (!node || typeof node !== 'object') continue
    if (Array.isArray(node)) {
      for (let i = node.length - 1; i >= 0; i--) stack.push(node[i])
      continue
    }
    const n = node as { type?: unknown; attrs?: { noteId?: unknown; label?: unknown }; content?: unknown }
    if (n.type === 'noteLink' && n.attrs?.noteId === noteId && typeof n.attrs.label === 'string') return n.attrs.label
    if (n.content) stack.push(n.content)
  }
  return null
}

/** Short excerpt of `plainText` around `[[label]]` (or the start of the text when not found). */
export function backlinkSnippet(plainText: string, label: string | null, max = 140): string {
  const text = plainText.replace(/\s+/g, ' ').trim()
  if (text.length <= max) return text
  const at = label ? text.indexOf(`[[${label}]]`) : -1
  if (at < 0) return `${text.slice(0, max).trimEnd()}…`
  const start = Math.max(0, at - Math.floor((max - label!.length) / 2))
  const end = Math.min(text.length, start + max)
  return `${start > 0 ? '…' : ''}${text.slice(start, end).trim()}${end < text.length ? '…' : ''}`
}
