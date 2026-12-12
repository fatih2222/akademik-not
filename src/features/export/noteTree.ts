/**
 * Pure helpers for the "Not ağacı" block of a note PDF: ancestor path, numbered subtree, breadcrumb.
 * Ordering and labels come from the page tree of `data/pages` (same as the sidebar). No I/O.
 */
import { NOTE_KIND_LABELS, buildPageTree, pageLabel, type Note } from '../../data'
import { hasOwnNumber, pageRange, placeTree } from './model'

export interface TreeAncestor {
  id: string
  title: string
  kindLabel: string
  /** Short citation of the note's source, when it has one. */
  source?: string
}

export interface TreeEntry {
  id: string
  /** Hierarchical number with the printed note as "1": "1.1", "1.1.2". */
  number: string
  /** The title already starts with its own number, so `number` is not printed. */
  ownNumbered: boolean
  /** 1 = direct child. */
  depth: number
  title: string
  kindLabel: string
  /** "s. 12–14" */
  pages?: string
  /** dd.mm.yyyy of the last edit. */
  edited: string
}

export interface NoteTreeInfo {
  ancestors: TreeAncestor[]
  /** `number` is "1" unless some title in the tree carries its own number (then the top note stays unnumbered). */
  current: { id: string; title: string; kindLabel: string; number?: string }
  /** Every living descendant in sidebar order (pre-order). */
  entries: TreeEntry[]
}

type TreeNote = Pick<
  Note,
  'id' | 'title' | 'plainText' | 'kind' | 'sourceId' | 'parentId' | 'position' | 'createdAt' | 'updatedAt' | 'pageStart' | 'pageEnd' | 'deletedAt'
>

export function formatDateDmy(ms: number): string {
  const d = new Date(ms)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()}`
}

/**
 * Tree facts for `noteId` from all notes. `sourceLabel` maps a source id to its short citation.
 * Returns null when the note is missing/trashed or has neither parent nor children.
 */
export function buildNoteTreeInfo(
  notes: readonly TreeNote[],
  noteId: string,
  sourceLabel: (sourceId: string) => string | undefined = () => undefined,
): NoteTreeInfo | null {
  const full = buildPageTree(notes as Note[])
  const me = full.byId.get(noteId)
  if (!me) return null
  const raw = new Map(notes.filter((n) => !n.deletedAt).map((n) => [n.id, n]))

  const ancestors: TreeAncestor[] = []
  const seen = new Set([noteId])
  for (let p = me.parentId ? full.byId.get(me.parentId) : undefined; p && !seen.has(p.id); p = p.parentId ? full.byId.get(p.parentId) : undefined) {
    seen.add(p.id)
    ancestors.unshift({
      id: p.id,
      title: pageLabel(p),
      kindLabel: NOTE_KIND_LABELS[p.kind],
      source: (p.sourceId && sourceLabel(p.sourceId)) || undefined,
    })
  }

  // The living subtree of the note (cycle-safe), numbered by the same function the book and shelf exports use.
  const subtree: Note[] = []
  const inTree = new Set([noteId])
  const queue = [noteId]
  while (queue.length > 0) {
    for (const c of full.children.get(queue.shift()!) ?? []) {
      const n = raw.get(c.id)
      if (!n || inTree.has(c.id) || seen.has(c.id)) continue
      inTree.add(c.id)
      subtree.push(n as Note)
      queue.push(c.id)
    }
  }
  const root = raw.get(noteId) as Note
  const entries: TreeEntry[] = placeTree([root, ...subtree])
    .filter((p) => p.note !== root)
    .map((p) => {
      const n = p.note
      return {
        id: n.id,
        // The printed note is "1", exactly as in the book and shelf exports.
        number: p.number,
        ownNumbered: hasOwnNumber(n.title),
        depth: p.depth,
        title: pageLabel(n),
        kindLabel: NOTE_KIND_LABELS[n.kind],
        pages: pageRange(n.pageStart, n.pageEnd),
        edited: formatDateDmy(n.updatedAt),
      }
    })

  if (ancestors.length === 0 && entries.length === 0) return null
  const anyOwn = hasOwnNumber(root.title) || entries.some((e) => e.ownNumbered)
  return {
    ancestors,
    current: { id: me.id, title: pageLabel(me), kindLabel: NOTE_KIND_LABELS[me.kind], number: anyOwn ? undefined : '1' },
    entries,
  }
}

/** "Üst not: A › B" or undefined for a top-level note. */
export function breadcrumbOf(ancestors: readonly { title: string }[]): string | undefined {
  return ancestors.length > 0 ? `Üst not: ${ancestors.map((a) => a.title).join(' › ')}` : undefined
}

/** Ancestors of a descendant inside the printed tree: those of the root note, the root, then entries above it. */
export function ancestorTitlesOf(info: NoteTreeInfo, entryId: string): { title: string }[] {
  const idx = info.entries.findIndex((e) => e.id === entryId)
  if (idx < 0) return info.ancestors
  const out: { title: string }[] = [...info.ancestors, info.current]
  const chain: TreeEntry[] = []
  let depth = info.entries[idx].depth
  for (let i = idx - 1; i >= 0 && depth > 1; i--) {
    if (info.entries[i].depth < depth) {
      chain.unshift(info.entries[i])
      depth = info.entries[i].depth
    }
  }
  return [...out, ...chain]
}
