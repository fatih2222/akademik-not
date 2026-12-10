import { sourceStatus, type ReadingStatus, type Source, type SourceType } from '../../data'
import { matchesQuery } from './text'

export type StatusTab = 'all' | ReadingStatus | 'favorites'

export interface LibraryFilter {
  tab: StatusTab
  type: SourceType | 'all'
  query: string
}

export const DEFAULT_FILTER: LibraryFilter = { tab: 'all', type: 'all', query: '' }

export function matchesSource(s: Source, f: Omit<LibraryFilter, 'tab'>): boolean {
  if (f.type !== 'all' && s.type !== f.type) return false
  if (f.query.trim() && !matchesQuery([s.title, s.subtitle, ...s.authors], f.query)) return false
  return true
}

function matchesTab(s: Source, tab: StatusTab): boolean {
  if (tab === 'all') return true
  if (tab === 'favorites') return !!s.favorite
  return sourceStatus(s) === tab
}

export function filterSources(list: Source[], f: LibraryFilter): Source[] {
  return list.filter((s) => matchesSource(s, f) && matchesTab(s, f.tab))
}

/** Counts per status tab, honouring the type and text filters (but not the tab itself). */
export function tabCounts(list: Source[], f: Omit<LibraryFilter, 'tab'>): Record<StatusTab, number> {
  const counts: Record<StatusTab, number> = {
    all: 0,
    'to-read': 0,
    reading: 0,
    finished: 0,
    abandoned: 0,
    favorites: 0,
  }
  for (const s of list) {
    if (!matchesSource(s, f)) continue
    counts.all++
    counts[sourceStatus(s)]++
    if (s.favorite) counts.favorites++
  }
  return counts
}

/** Reading progress 0..100, or null when it cannot be computed. */
export function progressPercent(s: Pick<Source, 'currentPage' | 'totalPages'>): number | null {
  if (!s.totalPages || s.totalPages <= 0 || s.currentPage == null) return null
  return Math.max(0, Math.min(100, Math.round((s.currentPage / s.totalPages) * 100)))
}
