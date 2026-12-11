import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo } from 'react'
import { db } from '../data'
import { groupTagVariants, type TagGroup } from './notes/tags'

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

/**
 * Tag usage counts (notes + sources, trashed rows excluded), read from the multi-entry `tags`
 * indexes only. The query re-runs only when tags or trash state change, not on every edit.
 */
export function useTagCounts(): { tag: string; count: number }[] | undefined {
  return useLiveQuery(async () => {
    const counts = new Map<string, number>()
    const bump = (tag: string, by: number) => counts.set(tag, (counts.get(tag) ?? 0) + by)
    const [noteKeys, sourceKeys, trashedNotes, trashedSources] = await Promise.all([
      db.notes.orderBy('tags').keys(),
      db.sources.orderBy('tags').keys(),
      db.notes.where('deletedAt').above(0).toArray(),
      db.sources.where('deletedAt').above(0).toArray(),
    ])
    for (const k of [...noteKeys, ...sourceKeys]) bump(String(k), 1)
    for (const row of [...trashedNotes, ...trashedSources]) for (const t of new Set(row.tags)) bump(t, -1)
    return [...counts.entries()].filter(([, c]) => c > 0).map(([tag, count]) => ({ tag, count }))
  }, [])
}

/** Tag counts grouped by case-insensitive key (memoized). */
export function useTagGroups(): TagGroup[] | undefined {
  const rows = useTagCounts()
  return useMemo(() => (rows ? groupTagVariants(rows) : undefined), [rows])
}
