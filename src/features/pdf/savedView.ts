/** Per-file reading position, remembered in localStorage. Zoom is never remembered. */

export interface SavedView {
  page: number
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
    const v = JSON.parse(raw) as { page?: unknown }
    const page = typeof v.page === 'number' && Number.isInteger(v.page) && v.page >= 1 ? v.page : null
    return page === null ? null : { page }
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
