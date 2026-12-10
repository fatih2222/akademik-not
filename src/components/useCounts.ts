import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../data'

// Soft-deleted rows (trash) carry a `deletedAt` timestamp and must not be counted.
const alive = (row: object) => (row as { deletedAt?: number | null }).deletedAt == null

/** Lightweight live counts for sidebar badges (does not materialize note contents). */
export function useLibraryCounts() {
  const notes = useLiveQuery(() => db.notes.filter(alive).count(), [])
  const sources = useLiveQuery(() => db.sources.filter(alive).count(), [])
  const collections = useLiveQuery(() => db.collections.count(), [])
  return { notes, sources, collections }
}
