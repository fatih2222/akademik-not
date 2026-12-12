import { buildNoteForest } from '../notes/noteForest'
import type { NoteLike } from '../notes/noteListing'

export interface PickerRow<T extends NoteLike> {
  note: T
  depth: number
  /** Path of titles above the note ("A › B"), empty at the top. */
  trail: string
}

export interface PickerList<T extends NoteLike> {
  /** Topic notes in tree order (children right below their parent, indented by `depth`). */
  tree: PickerRow<T>[]
  /** Highlight / quote notes, in page order. */
  highlights: T[]
}

const order = (n: NoteLike) => n.position ?? n.createdAt
const byPage = (a: NoteLike, b: NoteLike) =>
  (a.pageStart ?? Number.POSITIVE_INFINITY) - (b.pageStart ?? Number.POSITIVE_INFINITY) || a.createdAt - b.createdAt

/**
 * Pure: the note picker's list. Highlights (kind "quote") are kept apart at the end, sorted by page;
 * everything else is nested by `parentId`. `label` turns a note into the title shown in trails.
 */
export function buildPickerList<T extends NoteLike>(notes: readonly T[], label: (n: T) => string): PickerList<T> {
  const highlights = notes.filter((n) => n.kind === 'quote').sort(byPage)
  const topic = notes.filter((n) => n.kind !== 'quote').sort((a, b) => order(a) - order(b))
  const forest = buildNoteForest(topic)
  const tree: PickerRow<T>[] = []
  const seen = new Set<string>()
  const walk = (n: T, depth: number, trail: string) => {
    if (seen.has(n.id)) return
    seen.add(n.id)
    tree.push({ note: n, depth, trail })
    const next = trail ? `${trail} › ${label(n)}` : label(n)
    for (const k of forest.children.get(n.id) ?? []) walk(k, depth + 1, next)
  }
  for (const r of forest.roots) walk(r, 0, '')
  return { tree, highlights }
}

/** Case- and Turkish-i-insensitive "contains". */
export function matchesQuery(text: string, query: string): boolean {
  const fold = (s: string) => s.toLocaleLowerCase('tr').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ı/g, 'i')
  const q = fold(query.trim())
  return !q || fold(text).includes(q)
}
