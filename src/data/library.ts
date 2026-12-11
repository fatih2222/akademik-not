import { db } from './db'
import type { CoverRecord, Note, ReadingStatus, Source } from './types'

const alive = <T extends { deletedAt?: number | null }>(r: T) => !r.deletedAt

/** Missing status counts as 'to-read'. */
export const sourceStatus = (s: Pick<Source, 'status'>): ReadingStatus => s.status ?? 'to-read'

/* ------------------------------ reading state ----------------------------- */

export async function setReadingStatus(sourceId: string, status: ReadingStatus): Promise<void> {
  await db.transaction('rw', db.sources, async () => {
    const s = await db.sources.get(sourceId)
    if (!s) return
    const now = Date.now()
    const patch: Partial<Source> = { status, updatedAt: now }
    switch (status) {
      case 'to-read':
        patch.startedAt = undefined
        patch.finishedAt = undefined
        break
      case 'reading':
        patch.startedAt = s.startedAt ?? now
        patch.finishedAt = undefined
        break
      case 'finished':
        patch.startedAt = s.startedAt ?? now
        patch.finishedAt = now
        if (s.totalPages) patch.currentPage = s.totalPages
        break
      case 'abandoned':
        patch.startedAt = s.startedAt ?? now
        patch.finishedAt = undefined
        break
    }
    await db.sources.update(sourceId, patch)
  })
}

/** Sets the current page; a not-yet-started source flips to 'reading'. */
/** Rounds a page number into 0..totalPages (when the total is known). */
export function clampPage(page: number, totalPages?: number): number {
  const p = Math.max(0, Math.round(Number.isFinite(page) ? page : 0))
  return totalPages && totalPages > 0 ? Math.min(p, totalPages) : p
}

export async function updateReadingProgress(sourceId: string, currentPage: number): Promise<void> {
  await db.transaction('rw', db.sources, async () => {
    const s = await db.sources.get(sourceId)
    if (!s) return
    const now = Date.now()
    const patch: Partial<Source> = { currentPage: clampPage(currentPage, s.totalPages), progressAt: now, updatedAt: now }
    if (sourceStatus(s) === 'to-read') {
      patch.status = 'reading'
      patch.startedAt = s.startedAt ?? now
    }
    await db.sources.update(sourceId, patch)
  })
}

export async function toggleFavorite(sourceId: string): Promise<void> {
  await db.transaction('rw', db.sources, async () => {
    const s = await db.sources.get(sourceId)
    if (!s) return
    await db.sources.update(sourceId, { favorite: !s.favorite, updatedAt: Date.now() })
  })
}

export async function togglePinNote(noteId: string): Promise<void> {
  await db.transaction('rw', db.notes, async () => {
    const n = await db.notes.get(noteId)
    if (!n) return
    await db.notes.update(noteId, { pinned: !n.pinned, updatedAt: Date.now() })
  })
}

/* --------------------------------- covers --------------------------------- */

export async function setCover(sourceId: string, blob: Blob): Promise<void> {
  await db.transaction('rw', [db.covers, db.sources], async () => {
    const now = Date.now()
    await db.covers.put({ sourceId, blob, updatedAt: now })
    await db.sources.update(sourceId, { hasCover: true, updatedAt: now })
  })
}

export async function removeCover(sourceId: string): Promise<void> {
  await db.transaction('rw', [db.covers, db.sources], async () => {
    await db.covers.delete(sourceId)
    await db.sources.update(sourceId, { hasCover: false, updatedAt: Date.now() })
  })
}

export function getCover(sourceId: string): Promise<CoverRecord | undefined> {
  return db.covers.get(sourceId)
}

/* ---------------------------------- lists --------------------------------- */

export type SourceSort = 'updated' | 'title' | 'author' | 'added' | 'year'

export interface SourceFilter {
  status?: ReadingStatus
  favorite?: boolean
  collectionId?: string
  tag?: string
  sort?: SourceSort
}

const trCompare = (a: string, b: string) => a.localeCompare(b, 'tr')

/** Non-trashed sources with optional filters. Default sort: 'updated' (newest first). */
export async function listSourcesFiltered(opts: SourceFilter = {}): Promise<Source[]> {
  let list = await db.sources.filter(alive).toArray()
  if (opts.status) list = list.filter((s) => sourceStatus(s) === opts.status)
  if (opts.favorite) list = list.filter((s) => !!s.favorite)
  if (opts.collectionId) list = list.filter((s) => s.collectionIds.includes(opts.collectionId!))
  if (opts.tag) list = list.filter((s) => s.tags.includes(opts.tag!))
  switch (opts.sort ?? 'updated') {
    case 'title':
      list.sort((a, b) => trCompare(a.title, b.title))
      break
    case 'author':
      // No author sorts last.
      list.sort((a, b) => {
        const x = a.authors[0]
        const y = b.authors[0]
        if (!x !== !y) return x ? -1 : 1
        return (x && y ? trCompare(x, y) : 0) || trCompare(a.title, b.title)
      })
      break
    case 'added':
      list.sort((a, b) => b.createdAt - a.createdAt)
      break
    case 'year':
      // Newest year first; no year last.
      list.sort((a, b) => (b.year ?? -Infinity) - (a.year ?? -Infinity) || trCompare(a.title, b.title))
      break
    default:
      list.sort((a, b) => b.updatedAt - a.updatedAt)
  }
  return list
}

/** Sources currently being read, most recently updated first. */
export async function listContinueReading(limit = 10): Promise<Source[]> {
  const list = await db.sources.where('status').equals('reading').filter(alive).toArray()
  return list.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, limit)
}

export interface NotesOrderOptions {
  pinnedFirst?: boolean
}

/** Notes of a source by pageStart (no page last), then createdAt. Optionally pinned notes first. */
export async function listNotesForSourceOrdered(sourceId: string, opts: NotesOrderOptions = {}): Promise<Note[]> {
  const notes = (await db.notes.where('sourceId').equals(sourceId).toArray()).filter(alive)
  return notes.sort((a, b) => {
    if (opts.pinnedFirst && !!a.pinned !== !!b.pinned) return a.pinned ? -1 : 1
    const pa = a.pageStart ?? Number.POSITIVE_INFINITY
    const pb = b.pageStart ?? Number.POSITIVE_INFINITY
    if (pa !== pb) return pa < pb ? -1 : 1
    return a.createdAt - b.createdAt
  })
}

export interface LibraryStats {
  sources: number
  byStatus: Record<ReadingStatus, number>
  favorites: number
  notesTotal: number
  /** Notes created in the last 7 days. */
  notesThisWeek: number
  /** Sum over sources of known progress (currentPage; totalPages for finished ones when known). */
  pagesRead: number
}

export async function getLibraryStats(now = Date.now()): Promise<LibraryStats> {
  const [sources, notes] = await Promise.all([db.sources.filter(alive).toArray(), db.notes.filter(alive).toArray()])
  const byStatus: Record<ReadingStatus, number> = { 'to-read': 0, reading: 0, finished: 0, abandoned: 0 }
  let pagesRead = 0
  let favorites = 0
  for (const s of sources) {
    const st = sourceStatus(s)
    byStatus[st]++
    if (s.favorite) favorites++
    pagesRead += st === 'finished' ? (s.totalPages ?? s.currentPage ?? 0) : (s.currentPage ?? 0)
  }
  const weekAgo = now - 7 * 24 * 60 * 60 * 1000
  return {
    sources: sources.length,
    byStatus,
    favorites,
    notesTotal: notes.length,
    notesThisWeek: notes.filter((n) => n.createdAt >= weekAgo).length,
    pagesRead,
  }
}
