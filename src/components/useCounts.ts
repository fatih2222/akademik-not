import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../data'

/**
 * Lightweight live counts for sidebar badges. Uses index-only queries (count / keys): no note
 * document is ever loaded, so autosave writes do not trigger expensive re-scans.
 */
export function useLibraryCounts() {
  const notes = useLiveQuery(async () => (await db.notes.count()) - (await db.notes.where('deletedAt').above(0).count()), [])
  const sources = useLiveQuery(async () => (await db.sources.count()) - (await db.sources.where('deletedAt').above(0).count()), [])
  const collections = useLiveQuery(() => db.collections.count(), [])
  const trash = useLiveQuery(
    async () => (await db.notes.where('deletedAt').above(0).count()) + (await db.sources.where('deletedAt').above(0).count()),
    [],
  )
  return { notes, sources, collections, trash }
}
