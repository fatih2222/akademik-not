import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../../data'

/** sourceId -> number of (non-trashed) notes. undefined while loading. */
export function useNoteCounts(): Record<string, number> | undefined {
  return useLiveQuery(async () => {
    const counts: Record<string, number> = {}
    await db.notes.each((n) => {
      if (!n.deletedAt && n.sourceId) counts[n.sourceId] = (counts[n.sourceId] ?? 0) + 1
    })
    return counts
  }, [])
}
