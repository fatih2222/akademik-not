import { useLiveQuery } from 'dexie-react-hooks'
import { db, trashNotesWithSubpages, type Collection, type Note } from '../../data'
import type { NoteLike } from './noteListing'

const alive = (r: { deletedAt?: number | null }) => !r.deletedAt
/** Excerpts only need the start of the text; keeps list memory small. */
const EXCERPT_CHARS = 600

/** Drops the heavy editor document (and highlight rects) so lists keep only what they render. */
export function toNoteLike(n: Note): NoteLike {
  const { content: _content, ...rest } = n
  void _content
  return {
    ...rest,
    plainText: n.plainText.length > EXCERPT_CHARS ? n.plainText.slice(0, EXCERPT_CHARS) : n.plainText,
    pdfAnchor: n.pdfAnchor ? { ...n.pdfAnchor, rects: [] } : undefined,
  }
}

/** All non-trashed notes, most recently updated first, WITHOUT their editor documents. */
export function useNoteSummaries(): NoteLike[] | undefined {
  return useLiveQuery(async () => {
    const rows = await db.notes.orderBy('updatedAt').reverse().filter(alive).toArray()
    return rows.map(toNoteLike)
  }, [])
}

/** Pinned, non-trashed notes (most recently updated first). */
export function usePinnedNotes(limit = 6): NoteLike[] | undefined {
  return useLiveQuery(async () => {
    const rows = await db.notes.filter((n) => alive(n) && !!n.pinned).toArray()
    return rows
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, limit)
      .map(toNoteLike)
  }, [limit])
}

export interface ShelfCount {
  notes: number
  sources: number
}

/** Note/source counts per shelf. */
export function useShelfCounts(collections: Collection[] | undefined): Map<string, ShelfCount> | undefined {
  const ids = collections?.map((c) => c.id).join(',')
  return useLiveQuery(async () => {
    const out = new Map<string, ShelfCount>()
    for (const id of ids ? ids.split(',') : []) {
      const [notes, sources] = await Promise.all([
        db.notes.where('collectionIds').equals(id).filter(alive).count(),
        db.sources.where('collectionIds').equals(id).filter(alive).count(),
      ])
      out.set(id, { notes, sources })
    }
    return out
  }, [ids])
}

/* ---------------------------------- bulk edits --------------------------------- */

/** Moves notes to the trash in one transaction (same fields as trashNote). Returns the ids actually trashed. */
export async function trashNotes(ids: string[]): Promise<string[]> {
  return trashNotesWithSubpages(ids)
}

/** The ids plus every live sub-note under them, at any depth. */
export async function withSubnoteIds(ids: readonly string[]): Promise<string[]> {
  const all = new Set(ids)
  let frontier = [...ids]
  while (frontier.length > 0) {
    const kids = await db.notes.where('parentId').anyOf(frontier).filter(alive).primaryKeys()
    frontier = kids.filter((k) => !all.has(k))
    for (const k of frontier) all.add(k)
  }
  return [...all]
}

/** Adds a shelf to many notes (and, with `withSubnotes`, to everything nested under them). Returns how many notes are now on the shelf selection. */
export async function addNotesToCollection(
  ids: string[],
  collectionId: string,
  { withSubnotes = false }: { withSubnotes?: boolean } = {},
): Promise<number> {
  const now = Date.now()
  const targets = withSubnotes ? await withSubnoteIds(ids) : ids
  await db.notes
    .where('id')
    .anyOf(targets)
    .modify((n: Note) => {
      if (n.collectionIds.includes(collectionId)) return
      n.collectionIds = [...n.collectionIds, collectionId]
      n.updatedAt = now
    })
  return targets.length
}
