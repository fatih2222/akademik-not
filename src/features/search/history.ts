/**
 * Saved searches (pinned query + filters) and recent searches (last 10), stored in localStorage.
 * `createSearchHistory(storage)` is storage-agnostic (tests use an in-memory one); `searchHistory` is
 * the app-wide instance. `useSavedSearches()` / `useRecentSearches()` re-render on changes.
 */
import { useSyncExternalStore } from 'react'

export const SAVED_KEY = 'akademik-not:savedSearches'
export const RECENT_KEY = 'akademik-not:recentSearches'
export const MAX_RECENT = 10
export const MAX_SAVED = 50

export interface SearchFilters {
  /** Note kind key (quote, thought, ...). */
  k?: string
  /** Source id. */
  s?: string
  /** Tag. */
  g?: string
  /** Collection id. */
  c?: string
  /** 'newest' or empty. */
  o?: string
  /** Result tab: note | source | pdf. */
  t?: string
}

export interface SavedSearch {
  id: string
  name: string
  query: string
  filters: SearchFilters
  createdAt: number
}

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

const FILTER_KEYS: (keyof SearchFilters)[] = ['k', 's', 'g', 'c', 'o', 't']

/** Drops empty filter values. */
export function cleanFilters(f: SearchFilters): SearchFilters {
  const out: SearchFilters = {}
  for (const k of FILTER_KEYS) if (f[k]) out[k] = f[k]
  return out
}

function readList<T>(storage: StorageLike | null, key: string, ok: (v: unknown) => v is T): T[] {
  if (!storage) return []
  try {
    const raw = storage.getItem(key)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter(ok) : []
  } catch {
    return []
  }
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null
const isSaved = (v: unknown): v is SavedSearch =>
  isRecord(v) && typeof v.id === 'string' && typeof v.name === 'string' && typeof v.query === 'string' && isRecord(v.filters) && typeof v.createdAt === 'number'
const isStr = (v: unknown): v is string => typeof v === 'string'

export function createSearchHistory(storage: StorageLike | null) {
  const listeners = new Set<() => void>()
  let cache: { saved: SavedSearch[]; recent: string[] } | null = null

  const load = () => {
    cache ??= { saved: readList(storage, SAVED_KEY, isSaved), recent: readList(storage, RECENT_KEY, isStr).slice(0, MAX_RECENT) }
    return cache
  }
  const write = (key: string, value: unknown) => {
    try {
      storage?.setItem(key, JSON.stringify(value))
    } catch {
      // quota / private mode: keep in memory only
    }
  }
  const changed = () => listeners.forEach((l) => l())

  return {
    subscribe(fn: () => void) {
      listeners.add(fn)
      return () => void listeners.delete(fn)
    },
    getSaved: (): SavedSearch[] => load().saved,
    getRecent: (): string[] => load().recent,

    save(input: { name: string; query: string; filters?: SearchFilters }, now = Date.now()): SavedSearch | null {
      const query = input.query.trim()
      const filters = cleanFilters(input.filters ?? {})
      if (!query && Object.keys(filters).length === 0) return null
      const name = input.name.trim() || query || 'Kayıtlı arama'
      const state = load()
      // the same query+filters replaces the old entry (keeps the list free of duplicates)
      const sig = JSON.stringify([query, filters])
      const existing = state.saved.find((s) => JSON.stringify([s.query, s.filters]) === sig)
      const entry: SavedSearch = { id: existing?.id ?? `${now.toString(36)}-${Math.random().toString(36).slice(2, 8)}`, name, query, filters, createdAt: existing?.createdAt ?? now }
      state.saved = [entry, ...state.saved.filter((s) => s.id !== entry.id)].slice(0, MAX_SAVED)
      write(SAVED_KEY, state.saved)
      state.saved = [...state.saved]
      changed()
      return entry
    },
    removeSaved(id: string) {
      const state = load()
      state.saved = state.saved.filter((s) => s.id !== id)
      write(SAVED_KEY, state.saved)
      changed()
    },
    /** True when an identical query+filters is already pinned. */
    isSaved(query: string, filters: SearchFilters = {}): boolean {
      const sig = JSON.stringify([query.trim(), cleanFilters(filters)])
      return load().saved.some((s) => JSON.stringify([s.query, s.filters]) === sig)
    },

    /** Adds to the front, case-insensitively de-duplicated, keeps the last 10. */
    addRecent(query: string) {
      const q = query.trim().replace(/\s+/g, ' ')
      if (q.length < 2) return
      const state = load()
      const key = q.toLocaleLowerCase('tr')
      state.recent = [q, ...state.recent.filter((r) => r.toLocaleLowerCase('tr') !== key)].slice(0, MAX_RECENT)
      write(RECENT_KEY, state.recent)
      changed()
    },
    removeRecent(query: string) {
      const state = load()
      state.recent = state.recent.filter((r) => r !== query)
      write(RECENT_KEY, state.recent)
      changed()
    },
    clearRecent() {
      const state = load()
      state.recent = []
      write(RECENT_KEY, state.recent)
      changed()
    },
    /** Forget the in-memory copy (re-read from storage next time), e.g. after another tab wrote. */
    invalidate() {
      cache = null
      changed()
    },
  }
}

export type SearchHistory = ReturnType<typeof createSearchHistory>

function browserStorage(): StorageLike | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

export const searchHistory: SearchHistory = createSearchHistory(browserStorage())
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === SAVED_KEY || e.key === RECENT_KEY) searchHistory.invalidate()
  })
}

export const useSavedSearches = (): SavedSearch[] => useSyncExternalStore(searchHistory.subscribe, searchHistory.getSaved)
export const useRecentSearches = (): string[] => useSyncExternalStore(searchHistory.subscribe, searchHistory.getRecent)
