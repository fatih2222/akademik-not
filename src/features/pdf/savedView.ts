/** Per-file reading position + zoom, remembered in localStorage. */

export interface SavedView {
  page: number
  zoom: 'fit' | number
}

const KEY_PREFIX = 'akademik-not:pdf-view:'

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>

function defaultStorage(): StorageLike | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

export function parseSavedView(raw: string | null): SavedView | null {
  if (!raw) return null
  try {
    const v = JSON.parse(raw) as { page?: unknown; zoom?: unknown }
    const page = typeof v.page === 'number' && Number.isInteger(v.page) && v.page >= 1 ? v.page : null
    if (page === null) return null
    const zoom = v.zoom === 'fit' ? 'fit' : typeof v.zoom === 'number' && v.zoom > 0 && v.zoom <= 8 ? v.zoom : 'fit'
    return { page, zoom }
  } catch {
    return null
  }
}

export function loadSavedView(fileId: string, storage: StorageLike | null = defaultStorage()): SavedView | null {
  try {
    return parseSavedView(storage?.getItem(KEY_PREFIX + fileId) ?? null)
  } catch {
    return null
  }
}

export function saveView(fileId: string, view: SavedView, storage: StorageLike | null = defaultStorage()): void {
  try {
    storage?.setItem(KEY_PREFIX + fileId, JSON.stringify(view))
  } catch {
    /* storage full / blocked */
  }
}
