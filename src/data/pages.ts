import { useLiveQuery } from 'dexie-react-hooks'
import { useRef } from 'react'
import { db } from './db'
import { sourceCoverColor } from './cover'
import { createNote } from './repo'
import type { Note, NoteKind, Source } from './types'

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
  // First non-empty line, without a "/" menu command still being typed ("/h2", "Metin /liste").
  const body =
    (n.excerpt ?? n.plainText ?? '')
      .split(/\r?\n/)
      .map((l) => l.replace(/(^|\s)\/[^\s/]*$/, '').replace(/\s+/g, ' ').trim())
      .find(Boolean) ?? ''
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
  // Crossing moves on two devices can merge into a loop: cut it, or the whole loop would be hidden.
  for (const node of byId.values()) {
    const seen = new Set<string>()
    let up = node.parentId ? byId.get(node.parentId) : undefined
    while (up && up !== node && !seen.has(up.id)) {
      seen.add(up.id)
      up = up.parentId ? byId.get(up.parentId) : undefined
    }
    if (up === node) node.parentId = null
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

/** A book row of the sidebar tree. */
export interface LibraryBook {
  id: string
  title: string
  color: string
}

/** One tree for the sidebar: books with their notes, plus free notes. Structure always follows `parentId`. */
export interface LibraryTree {
  books: LibraryBook[]
  /** Top-level notes per book id (books without notes have no entry). */
  bookRoots: Map<string, PageNode[]>
  /** Top-level notes without a (living) book. */
  freeRoots: PageNode[]
  children: Map<string, PageNode[]>
  byId: Map<string, PageNode>
}

/** Pure: builds the sidebar tree. Notes whose book is missing or trashed count as free notes. */
export function buildLibraryTree(notes: readonly Note[], sources: readonly Pick<Source, 'id' | 'title' | 'coverColor' | 'deletedAt'>[]): LibraryTree {
  const base = buildPageTree(notes)
  const live = sources.filter((s) => !s.deletedAt)
  const bookIds = new Set(live.map((s) => s.id))
  const bookRoots = new Map<string, PageNode[]>()
  const freeRoots: PageNode[] = []
  for (const node of base.byId.values()) {
    if (node.parentId && base.byId.has(node.parentId)) continue
    if (node.sourceId && bookIds.has(node.sourceId)) {
      const list = bookRoots.get(node.sourceId)
      if (list) list.push(node)
      else bookRoots.set(node.sourceId, [node])
    } else freeRoots.push(node)
  }
  freeRoots.sort(byPosition)
  for (const list of bookRoots.values()) list.sort(byPosition)
  const books = live
    .map((s) => ({ id: s.id, title: s.title.trim() || 'Adsız kaynak', color: sourceCoverColor(s) }))
    .sort((a, b) => a.title.localeCompare(b.title, 'tr'))
  return { books, bookRoots, freeRoots, children: base.children, byId: base.byId }
}

/**
 * Reuses the previous tree's node objects and list arrays where nothing changed, so memoised rows
 * do not re-render on every autosave of an unrelated note.
 */
export function stabilizeLibraryTree(prev: LibraryTree | undefined, next: LibraryTree): LibraryTree {
  if (!prev) return next
  const same = (a: PageNode, b: PageNode) =>
    a.title === b.title && a.excerpt === b.excerpt && a.kind === b.kind && a.sourceId === b.sourceId && a.parentId === b.parentId && a.position === b.position && a.childCount === b.childCount
  const byId = new Map<string, PageNode>()
  for (const [id, n] of next.byId) {
    const old = prev.byId.get(id)
    byId.set(id, old && same(old, n) ? old : n)
  }
  const list = (a: PageNode[], old: PageNode[] | undefined): PageNode[] => {
    const mapped = a.map((n) => byId.get(n.id)!)
    return old && old.length === mapped.length && old.every((n, i) => n === mapped[i]) ? old : mapped
  }
  const children = new Map<string, PageNode[]>()
  for (const [id, kids] of next.children) children.set(id, list(kids, prev.children.get(id)))
  const bookRoots = new Map<string, PageNode[]>()
  for (const [id, roots] of next.bookRoots) bookRoots.set(id, list(roots, prev.bookRoots.get(id)))
  const booksSame =
    prev.books.length === next.books.length && prev.books.every((b, i) => b.id === next.books[i].id && b.title === next.books[i].title && b.color === next.books[i].color)
  return { books: booksSame ? prev.books : next.books, bookRoots, freeRoots: list(next.freeRoots, prev.freeRoots), children, byId }
}

/** Sets the book of a note and of everything below it (`null` = no book). Call inside a transaction. */
async function setSourceDeep(id: string, sourceId: string | null): Promise<void> {
  const now = Date.now()
  const seen = new Set<string>()
  const stack = [id]
  while (stack.length) {
    const cur = stack.pop()!
    if (seen.has(cur)) continue
    seen.add(cur)
    await db.notes.update(cur, { sourceId, updatedAt: now })
    for (const k of await db.notes.where('parentId').equals(cur).primaryKeys()) stack.push(k as string)
  }
}

/** Makes a note a top-level note of a book (or a free note when `sourceId` is null), with its sub-notes. */
export async function placeNoteInBook(id: string, sourceId: string | null, target: PlaceTarget = {}): Promise<void> {
  await db.transaction('rw', db.notes, async () => {
    await placeNote(id, { parentId: null, ...target })
    await setSourceDeep(id, sourceId)
  })
}

export function useLibraryTree(): LibraryTree | undefined {
  const prev = useRef<LibraryTree | undefined>(undefined)
  return useLiveQuery(async () => {
    const [notes, sources] = await Promise.all([db.notes.toArray(), db.sources.toArray()])
    const next = stabilizeLibraryTree(prev.current, buildLibraryTree(notes, sources))
    prev.current = next
    return next
  }, [])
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

export interface PlaceTarget {
  /** New parent (null = top level). Ignored when `before` / `after` is given (the anchor's parent wins). */
  parentId?: string | null
  /** Place right before / after this sibling. */
  before?: string
  after?: string
}

const GAP = 1024

/**
 * Moves a note to a spot in the tree: under `parentId` as the last child, or right before/after a
 * sibling. Computes a position between the neighbours (renumbering the siblings when there is no gap)
 * and refuses moves into the note's own subtree ('cycle'), all in one transaction.
 */
export async function placeNote(id: string, target: PlaceTarget): Promise<void> {
  await db.transaction('rw', db.notes, async () => {
    const anchorId = target.before ?? target.after
    if (anchorId === id) throw new Error('cycle')
    const anchor = anchorId ? await db.notes.get(anchorId) : undefined
    if (anchorId && (!anchor || anchor.deletedAt)) throw new Error('missing')
    const parentId = anchor ? (anchor.parentId ?? null) : (target.parentId ?? null)
    if (parentId === id) throw new Error('cycle')
    // Walk up from the new parent: reaching `id` means the move would create a loop.
    let cursor = parentId
    for (let guard = 0; cursor && guard < 1000; guard++) {
      if (cursor === id) throw new Error('cycle')
      const p = await db.notes.get(cursor)
      cursor = p?.parentId ?? null
    }

    const now = Date.now()
    const posOf = (n: Note) => n.position ?? n.createdAt
    const rows = parentId
      ? await db.notes.where('parentId').equals(parentId).filter(alive).toArray()
      : await db.notes.filter((n) => alive(n) && !n.parentId).toArray()
    const siblings = rows.filter((n) => n.id !== id).sort((a, b) => posOf(a) - posOf(b) || a.id.localeCompare(b.id))

    let index = siblings.length // default: last child
    if (anchor) {
      const at = siblings.findIndex((n) => n.id === anchor.id)
      index = target.before ? at : at + 1
    }
    const prev = siblings[index - 1]
    const next = siblings[index]
    let position: number
    if (prev && next) position = (posOf(prev) + posOf(next)) / 2
    else if (next) position = posOf(next) - GAP
    else if (prev) position = anchor ? posOf(prev) + GAP : Math.max(posOf(prev) + 1, now)
    else position = now

    if (prev && next && !(position > posOf(prev) && position < posOf(next))) {
      // No room between the neighbours: renumber the siblings with even gaps.
      const ordered = [...siblings.slice(0, index), null, ...siblings.slice(index)]
      for (let i = 0; i < ordered.length; i++) {
        const n = ordered[i]
        if (n) await db.notes.update(n.id, { position: (i + 1) * GAP })
        else position = (i + 1) * GAP
      }
    }
    await db.notes.update(id, { parentId, position, updatedAt: now })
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
