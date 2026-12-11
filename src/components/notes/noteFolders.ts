import type { NoteLike } from './noteListing'

/** Notes page "folders": everything, pinned, notes without a book, or one book. */
export type FolderKey = 'all' | 'pinned' | 'none' | { sourceId: string }

export interface BookFolder {
  sourceId: string
  count: number
  /** Most recent note update in this book (folders are listed by it). */
  lastUpdated: number
}

export interface FolderSummary {
  all: number
  pinned: number
  none: number
  books: BookFolder[]
}

/** Pure: counts per folder; books ordered by their latest note. Unknown/trashed sources count as "none". */
export function summarizeFolders(notes: readonly NoteLike[], knownSources: ReadonlySet<string>): FolderSummary {
  const books = new Map<string, BookFolder>()
  let pinned = 0
  let none = 0
  for (const n of notes) {
    if (n.pinned) pinned++
    if (!n.sourceId || !knownSources.has(n.sourceId)) {
      none++
      continue
    }
    const b = books.get(n.sourceId)
    if (b) {
      b.count++
      b.lastUpdated = Math.max(b.lastUpdated, n.updatedAt)
    } else books.set(n.sourceId, { sourceId: n.sourceId, count: 1, lastUpdated: n.updatedAt })
  }
  return { all: notes.length, pinned, none, books: [...books.values()].sort((a, b) => b.lastUpdated - a.lastUpdated) }
}

/** URL value <-> folder. `klasor` = tum | sabit | yok | <sourceId>; the old `kaynak` param is still read. */
export function folderFromParams(params: URLSearchParams): FolderKey {
  const k = params.get('klasor') ?? params.get('kaynak')
  if (!k || k === 'tum') return params.get('sabit') === '1' ? 'pinned' : 'all'
  if (k === 'sabit') return 'pinned'
  if (k === 'yok' || k === 'none') return 'none'
  return { sourceId: k }
}

export function folderParam(f: FolderKey): string | null {
  if (f === 'all') return null
  if (f === 'pinned') return 'sabit'
  if (f === 'none') return 'yok'
  return f.sourceId
}

export function inFolder(n: NoteLike, f: FolderKey, knownSources: ReadonlySet<string>): boolean {
  if (f === 'all') return true
  if (f === 'pinned') return !!n.pinned
  if (f === 'none') return !n.sourceId || !knownSources.has(n.sourceId)
  return n.sourceId === f.sourceId
}

/** Pure: the selected ids that are still listed, in list order (hidden notes must never be bulk-edited). */
export function visibleSelection(visible: readonly { id: string }[], selected: ReadonlySet<string>): string[] {
  return visible.filter((n) => selected.has(n.id)).map((n) => n.id)
}
