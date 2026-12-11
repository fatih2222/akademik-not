import type { NoteLike } from './noteListing'

export interface NoteForest<T extends NoteLike = NoteLike> {
  /** Notes whose parent is not in the list, in the list's (sorted) order. */
  roots: T[]
  /** Parent id -> its sub-notes, in page order (position, then creation). */
  children: Map<string, T[]>
}

/**
 * Pure: nests an already filtered, sorted list by `parentId`. A note whose parent is not in the
 * list (other folder, filtered out, trashed) becomes a root, so nothing is hidden. Cycles are cut.
 */
export function buildNoteForest<T extends NoteLike>(notes: readonly T[]): NoteForest<T> {
  const byId = new Map(notes.map((n) => [n.id, n]))
  const children = new Map<string, T[]>()
  const roots: T[] = []
  for (const n of notes) {
    const parent = n.parentId ? byId.get(n.parentId) : undefined
    if (!parent || inCycle(n, byId)) {
      roots.push(n)
      continue
    }
    const list = children.get(parent.id)
    if (list) list.push(n)
    else children.set(parent.id, [n])
  }
  const order = (n: T) => n.position ?? n.createdAt
  for (const list of children.values()) list.sort((a, b) => order(a) - order(b))
  return { roots, children }
}

function inCycle(n: NoteLike, byId: ReadonlyMap<string, NoteLike>): boolean {
  const seen = new Set([n.id])
  let p = n.parentId ? byId.get(n.parentId) : undefined
  while (p) {
    if (seen.has(p.id)) return true
    seen.add(p.id)
    p = p.parentId ? byId.get(p.parentId) : undefined
  }
  return false
}

/** Number of notes below `id` (all levels). */
export function countDescendants(forest: NoteForest, id: string, guard = new Set<string>()): number {
  if (guard.has(id)) return 0
  guard.add(id)
  return (forest.children.get(id) ?? []).reduce((sum, k) => sum + 1 + countDescendants(forest, k.id, guard), 0)
}
