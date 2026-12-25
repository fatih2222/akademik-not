/** Tiny localStorage helper: what the user opened last (for "Kaldığın yerden devam" and palette recents). */
const KEY = 'akademik-not:lastOpened'
const RECENT_KEY = 'akademik-not:paletteRecents'
const MAX_RECENTS = 6

export interface LastOpened {
  pdf?: { fileId: string; page?: number; at: number }
  source?: { id: string; at: number }
  note?: { id: string; at: number }
}

export interface RecentItem {
  label: string
  to: string
  hint?: string
}

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* storage unavailable */
  }
}

export function readLastOpened(): LastOpened {
  return read<LastOpened>(KEY, {})
}

/** Derives what to remember from a route; ignores everything else. */
export function trackLocation(pathname: string, search: string, now = Date.now()) {
  const pdf = /^\/pdf\/([^/]+)$/.exec(pathname)
  const src = /^\/sources\/([^/]+)$/.exec(pathname)
  const note = /^\/notes\/([^/]+)$/.exec(pathname)
  if (!pdf && !src && !note) return
  const last = readLastOpened()
  if (pdf) {
    const fileId = decodeURIComponent(pdf[1])
    const page = Number(new URLSearchParams(search).get('page'))
    last.pdf = { fileId, page: page > 0 ? page : last.pdf?.fileId === fileId ? last.pdf.page : undefined, at: now }
  } else if (src) last.source = { id: decodeURIComponent(src[1]), at: now }
  else if (note) last.note = { id: decodeURIComponent(note[1]), at: now }
  write(KEY, last)
}

export function readRecents(): RecentItem[] {
  return read<RecentItem[]>(RECENT_KEY, [])
}

export function pushRecent(item: RecentItem) {
  const list = [item, ...readRecents().filter((r) => r.to !== item.to)].slice(0, MAX_RECENTS)
  write(RECENT_KEY, list)
}
