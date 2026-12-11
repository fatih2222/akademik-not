import { NOTE_KINDS, NOTE_KIND_LABELS, type Note, type NoteKind } from '../../data/types'
import { dayLabel, startOfDay } from './dates'
import { sameTag } from './tags'

/** A note without its (heavy) editor document: what lists need. */
export type NoteLike = Omit<Note, 'content'>

export type NoteSort = 'updated' | 'created' | 'source'
export type NoteGroupBy = 'none' | 'source' | 'kind' | 'day'

export const NOTE_SORT_LABELS: Record<NoteSort, string> = {
  updated: 'Son güncellenen',
  created: 'Oluşturma tarihi',
  source: 'Kaynak ve sayfa',
}

export const NOTE_GROUP_LABELS: Record<NoteGroupBy, string> = {
  none: 'Yok',
  source: 'Kaynak',
  kind: 'Tür',
  day: 'Gün',
}

export interface NoteFilters {
  kind?: NoteKind | null
  /** A source id, or 'none' for notes without a source. */
  sourceId?: string | null
  collectionId?: string | null
  tag?: string | null
  pinnedOnly?: boolean
}

export function filterNotes<T extends NoteLike>(notes: readonly T[], f: NoteFilters): T[] {
  return notes.filter((n) => {
    if (f.kind && n.kind !== f.kind) return false
    if (f.sourceId === 'none' ? n.sourceId !== null : f.sourceId ? n.sourceId !== f.sourceId : false) return false
    if (f.collectionId && !n.collectionIds.includes(f.collectionId)) return false
    if (f.tag && !n.tags.some((t) => sameTag(t, f.tag!))) return false
    if (f.pinnedOnly && !n.pinned) return false
    return true
  })
}

/** Counts per kind for the filter chips (computed on the list WITHOUT the kind filter). */
export function kindCounts(notes: readonly NoteLike[]): Record<NoteKind | 'all', number> {
  const out: Record<NoteKind | 'all', number> = { all: notes.length, quote: 0, thought: 0, summary: 0, free: 0 }
  for (const n of notes) out[n.kind]++
  return out
}

const trCompare = (a: string, b: string) => a.localeCompare(b, 'tr')

export interface SortOptions {
  /** Pinned notes first (stable). Ignored for the 'source' sort. */
  pinnedFirst?: boolean
}

/** Returns a new, sorted array. `sourceTitles` maps source id -> title. */
export function sortNotes<T extends NoteLike>(
  notes: readonly T[],
  sort: NoteSort,
  sourceTitles: ReadonlyMap<string, string> = new Map(),
  opts: SortOptions = {},
): T[] {
  const list = [...notes]
  switch (sort) {
    case 'created':
      list.sort((a, b) => b.createdAt - a.createdAt)
      break
    case 'source':
      list.sort((a, b) => {
        // Notes without a (known) source go last.
        const ta = a.sourceId ? sourceTitles.get(a.sourceId) : undefined
        const tb = b.sourceId ? sourceTitles.get(b.sourceId) : undefined
        if (!ta !== !tb) return ta ? -1 : 1
        if (ta && tb && ta !== tb) return trCompare(ta, tb)
        if (ta && tb && a.sourceId !== b.sourceId) return (a.sourceId ?? '') < (b.sourceId ?? '') ? -1 : 1
        const pa = a.pageStart ?? Number.POSITIVE_INFINITY
        const pb = b.pageStart ?? Number.POSITIVE_INFINITY
        if (pa !== pb) return pa < pb ? -1 : 1
        return a.createdAt - b.createdAt
      })
      break
    default:
      list.sort((a, b) => b.updatedAt - a.updatedAt)
  }
  if (opts.pinnedFirst && sort !== 'source') {
    // Array.prototype.sort is stable: only lifts pinned notes.
    list.sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned))
  }
  return list
}

export interface NoteGroup<T extends NoteLike = NoteLike> {
  key: string
  label: string
  notes: T[]
}

export interface GroupContext {
  sourceTitles?: ReadonlyMap<string, string>
  /** Which timestamp defines the day group. */
  dayField?: 'updatedAt' | 'createdAt'
  now?: number
}

/** Groups an already sorted list; group order = first appearance (kinds: fixed order; no-source last). */
export function groupNotes<T extends NoteLike>(
  notes: readonly T[],
  by: NoteGroupBy,
  ctx: GroupContext = {},
): NoteGroup<T>[] {
  if (by === 'none') return notes.length ? [{ key: 'all', label: '', notes: [...notes] }] : []
  const now = ctx.now ?? Date.now()
  const groups = new Map<string, NoteGroup<T>>()
  for (const n of notes) {
    let key: string
    let label: string
    if (by === 'kind') {
      key = n.kind
      label = NOTE_KIND_LABELS[n.kind]
    } else if (by === 'source') {
      const title = n.sourceId ? ctx.sourceTitles?.get(n.sourceId) : undefined
      key = title && n.sourceId ? n.sourceId : 'none'
      label = title ?? 'Kaynaksız'
    } else {
      const ts = n[ctx.dayField ?? 'updatedAt']
      key = String(startOfDay(ts))
      label = dayLabel(ts, now)
    }
    const g = groups.get(key)
    if (g) g.notes.push(n)
    else groups.set(key, { key, label, notes: [n] })
  }
  const list = [...groups.values()]
  if (by === 'kind') list.sort((a, b) => NOTE_KINDS.indexOf(a.key as NoteKind) - NOTE_KINDS.indexOf(b.key as NoteKind))
  if (by === 'source') list.sort((a, b) => Number(a.key === 'none') - Number(b.key === 'none'))
  return list
}

/** Keeps at most `limit` notes over all groups (for incremental "show more" rendering). */
export function takeNotes<T extends NoteLike>(groups: readonly NoteGroup<T>[], limit: number): NoteGroup<T>[] {
  const out: NoteGroup<T>[] = []
  let left = limit
  for (const g of groups) {
    if (left <= 0) break
    out.push(left >= g.notes.length ? g : { ...g, notes: g.notes.slice(0, left) })
    left -= g.notes.length
  }
  return out
}

export const PAGE_SIZE = 50
