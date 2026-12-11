import { useLiveQuery } from 'dexie-react-hooks'
import { db } from './db'
import { createNote } from './repo'
import type { Note, NoteKind } from './types'

/* Page tree (Notion-like): every note can hold sub-pages via `parentId`. */

/** A lightweight tree row (no editor document). */
export interface PageNode {
  id: string
  title: string
  /** First characters of the text, used when the title is empty. */
  excerpt: string
  kind: NoteKind
  sourceId: string | null
  parentId: string | null
  position: number
  childCount: number
}

export interface PageTree {
  /** Top-level pages: notes without a (living) parent that are not plain book notes, or that hold sub-pages. */
  roots: PageNode[]
  /** Children by parent id, already sorted. */
  children: Map<string, PageNode[]>
  byId: Map<string, PageNode>
}

const alive = (n: Note) => !n.deletedAt

/** Display label of a page: its title, else the start of its text. */
export function pageLabel(n: { title: string; excerpt?: string; plainText?: string }): string {
  const t = n.title.trim()
  if (t) return t
  const body = (n.excerpt ?? n.plainText ?? '').replace(/\s+/g, ' ').trim()
  return body ? (body.length > 48 ? `${body.slice(0, 48)}…` : body) : 'Başlıksız not'
}

const byPosition = (a: PageNode, b: PageNode) => a.position - b.position || a.title.localeCompare(b.title, 'tr')

/** Pure: builds the tree from notes. Book notes stay out of the top level unless they hold sub-pages. */
export function buildPageTree(notes: readonly Note[]): PageTree {
  const living = notes.filter(alive)
  const byId = new Map<string, PageNode>()
  for (const n of living) {
    byId.set(n.id, {
      id: n.id,
      title: n.title,
      excerpt: n.title.trim() ? '' : n.plainText.slice(0, 80),
      kind: n.kind,
      sourceId: n.sourceId,
      parentId: n.parentId ?? null,
      position: n.position ?? n.createdAt,
      childCount: 0,
    })
  }
  const children = new Map<string, PageNode[]>()
  const roots: PageNode[] = []
  for (const node of byId.values()) {
    const parent = node.parentId ? byId.get(node.parentId) : undefined
    if (parent) {
      parent.childCount++
      const list = children.get(parent.id)
      if (list) list.push(node)
      else children.set(parent.id, [node])
    }
  }
  for (const node of byId.values()) {
    const hasParent = !!node.parentId && byId.has(node.parentId)
    if (hasParent) continue
    if (!node.sourceId || node.childCount > 0) roots.push(node)
  }
  roots.sort(byPosition)
  for (const list of children.values()) list.sort(byPosition)
  return { roots, children, byId }
}

/** The ids of `id` and everything below it (for cycle checks). */
export function descendantIds(tree: Pick<PageTree, 'children'>, id: string): Set<string> {
  const out = new Set<string>([id])
  const stack = [id]
  while (stack.length) {
    for (const c of tree.children.get(stack.pop()!) ?? []) {
      if (!out.has(c.id)) {
        out.add(c.id)
        stack.push(c.id)
      }
    }
  }
  return out
}

/** Moves a note under `parentId` (null = top level), as the last child. Refuses moves into its own subtree. */
export async function moveNote(id: string, parentId: string | null): Promise<void> {
  await db.transaction('rw', db.notes, async () => {
    if (parentId === id) throw new Error('cycle')
    // Walk up from the new parent: reaching `id` means the move would create a loop.
    let cursor = parentId
    for (let guard = 0; cursor && guard < 1000; guard++) {
      if (cursor === id) throw new Error('cycle')
      const p = await db.notes.get(cursor)
      cursor = p?.parentId ?? null
    }
    const now = Date.now()
    await db.notes.update(id, { parentId, position: now, updatedAt: now })
  })
}

/** Ancestors of a note, top-most first (stops at trashed or missing pages). */
export async function listAncestors(id: string): Promise<Note[]> {
  const out: Note[] = []
  const seen = new Set([id])
  let n = await db.notes.get(id)
  while (n?.parentId && !seen.has(n.parentId)) {
    seen.add(n.parentId)
    const p = await db.notes.get(n.parentId)
    if (!p || p.deletedAt) break
    out.unshift(p)
    n = p
  }
  return out
}

/** Living sub-pages of a note, in order. */
export async function listSubpages(id: string): Promise<Note[]> {
  const rows = await db.notes.where('parentId').equals(id).filter(alive).toArray()
  return rows.sort((a, b) => (a.position ?? a.createdAt) - (b.position ?? b.createdAt))
}

export function usePageTree(): PageTree | undefined {
  return useLiveQuery(async () => buildPageTree(await db.notes.toArray()), [])
}

export function useAncestors(id: string | undefined): Note[] | undefined {
  return useLiveQuery(async () => (id ? listAncestors(id) : []), [id])
}

export function useSubpages(id: string | undefined): Note[] | undefined {
  return useLiveQuery(async () => (id ? listSubpages(id) : []), [id])
}

/**
 * Creates a page; a sub-page starts with its parent's source (book) so it lands in the same
 * book folder. The caller may change it afterwards. Returns the note and the inherited source id.
 */
export async function createPage(parentId: string | null, init: { title?: string } = {}): Promise<{ note: Note; inheritedSourceId: string | null }> {
  const parent = parentId ? await db.notes.get(parentId) : undefined
  const source = parent?.sourceId ? await db.sources.get(parent.sourceId) : undefined
  const inheritedSourceId = source && !source.deletedAt ? source.id : null
  const note = await createNote({
    kind: 'free',
    parentId: parent && !parent.deletedAt ? parent.id : null,
    position: Date.now(),
    title: init.title ?? '',
    sourceId: inheritedSourceId,
  })
  return { note, inheritedSourceId }
}
