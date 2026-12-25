import { db } from './db'
import type { DeletionTable, Note, Source } from './types'

export const TRASH_RETENTION_MS = 30 * 24 * 60 * 60 * 1000

export const tombstoneId = (table: DeletionTable, recordId: string) => `${table}:${recordId}`

/** Writes (or refreshes) a tombstone. Call inside a transaction that includes db.deletions. */
// NOTE: kept non-async on purpose: nested native async helpers can lose the Dexie transaction zone.
export function writeTombstone(table: DeletionTable, recordId: string, deletedAt = Date.now()): Promise<void> {
  return db.deletions.put({ id: tombstoneId(table, recordId), table, recordId, deletedAt }).then(() => undefined)
}

export const isTrashed = (r: { deletedAt?: number | null }): boolean => !!r.deletedAt

/* --------------------------------- trash ---------------------------------- */

/**
 * Moves notes to the trash together with their sub-pages (marked `trashedWithParentId`, restored
 * with the page). Returns the ids the caller asked for that were actually trashed.
 */
export async function trashNotesWithSubpages(ids: string[], now = Date.now()): Promise<string[]> {
  return db.transaction('rw', db.notes, async () => {
    const done: string[] = []
    // Ancestors first: a selected sub-page then goes into the trash with its selected parent
    // (trashedWithParentId), so one undo of the parent brings both back together.
    const depth = new Map<string, number>()
    for (const id of ids) {
      let d = 0
      let n = await db.notes.get(id)
      const seen = new Set([id])
      while (n?.parentId && !seen.has(n.parentId) && d < 100) {
        seen.add(n.parentId)
        d++
        n = await db.notes.get(n.parentId)
      }
      depth.set(id, d)
    }
    const ordered = [...ids].sort((x, y) => (depth.get(x) ?? 0) - (depth.get(y) ?? 0))
    for (const id of ordered) {
      const n = await db.notes.get(id)
      if (!n || n.deletedAt) continue
      await db.notes.update(id, { deletedAt: now, updatedAt: now })
      done.push(id)
      // Breadth-first walk of the alive descendants.
      let level = [id]
      const seen = new Set(level)
      while (level.length) {
        const kids = await db.notes.where('parentId').anyOf(level).toArray()
        level = []
        for (const k of kids) {
          if (seen.has(k.id)) continue
          seen.add(k.id)
          level.push(k.id)
          if (!k.deletedAt) await db.notes.update(k.id, { deletedAt: now, trashedWithParentId: id, updatedAt: now })
        }
      }
    }
    return done
  })
}

export async function trashNote(id: string): Promise<void> {
  await trashNotesWithSubpages([id])
}

export async function restoreNote(id: string): Promise<void> {
  await db.transaction('rw', [db.notes, db.sources], async () => {
    const n = await db.notes.get(id)
    if (!n || !n.deletedAt) return
    const now = Date.now()
    const src = n.sourceId ? await db.sources.get(n.sourceId) : undefined
    const sourceGone = n.sourceId !== null && (!src || !!src.deletedAt)
    // Parent page still in the trash (or gone): the restored page moves to the top level.
    const parent = n.parentId ? await db.notes.get(n.parentId) : undefined
    const parentGone = !!n.parentId && (!parent || !!parent.deletedAt)
    await db.notes.update(id, {
      deletedAt: null,
      trashedWithSourceId: undefined,
      trashedWithParentId: undefined,
      updatedAt: now,
      // Source is still in the trash (or gone): restore the note detached, remember the link.
      ...(sourceGone ? { sourceId: null, detachedFromSourceId: src ? n.sourceId! : undefined } : {}),
      ...(parentGone ? { parentId: null } : {}),
    })
    // Sub-pages that went to the trash with this page come back with it.
    const subs = await db.notes.filter((x) => x.trashedWithParentId === id).toArray()
    for (const x of subs) await db.notes.update(x.id, { deletedAt: null, trashedWithParentId: undefined, updatedAt: now })
    // The page itself went to the trash with a page above it: its own sub-pages carry that page's mark.
    const group = n.trashedWithParentId
    let level = group ? [id] : []
    while (level.length) {
      const kids = (await db.notes.where('parentId').anyOf(level).toArray()).filter((k) => k.deletedAt && k.trashedWithParentId === group)
      for (const k of kids) await db.notes.update(k.id, { deletedAt: null, trashedWithParentId: undefined, updatedAt: now })
      level = kids.map((k) => k.id)
    }
  })
}

export interface TrashSourceOptions {
  /** true: notes go to the trash with the source (restored together). false: notes stay, detached (sourceId = null). */
  withNotes: boolean
}

export async function trashSource(id: string, opts: TrashSourceOptions): Promise<void> {
  await db.transaction('rw', [db.sources, db.notes], async () => {
    const s = await db.sources.get(id)
    if (!s || s.deletedAt) return
    const now = Date.now()
    await db.sources.update(id, { deletedAt: now, updatedAt: now })
    const notes = await db.notes.where('sourceId').equals(id).toArray()
    for (const n of notes) {
      if (n.deletedAt) continue
      if (opts.withNotes) {
        await db.notes.update(n.id, { deletedAt: now, trashedWithSourceId: id, updatedAt: now })
      } else {
        await db.notes.update(n.id, { sourceId: null, detachedFromSourceId: id, updatedAt: now })
      }
    }
  })
}

export async function restoreSource(id: string): Promise<void> {
  await db.transaction('rw', [db.sources, db.notes], async () => {
    const s = await db.sources.get(id)
    if (!s || !s.deletedAt) return
    const now = Date.now()
    await db.sources.update(id, { deletedAt: null, updatedAt: now })
    const notes = await db.notes.where('sourceId').equals(id).toArray()
    for (const n of notes) {
      if (n.trashedWithSourceId === id) {
        await db.notes.update(n.id, { deletedAt: null, trashedWithSourceId: undefined, updatedAt: now })
      }
    }
    // Relink notes that were detached when the source was trashed.
    const detached = await db.notes.filter((n) => n.detachedFromSourceId === id).toArray()
    for (const n of detached) {
      await db.notes.update(n.id, {
        sourceId: n.sourceId ?? id,
        detachedFromSourceId: undefined,
        updatedAt: now,
      })
    }
  })
}

export interface TrashContents {
  notes: Note[]
  sources: Source[]
}

/** Trashed items, most recently trashed first. Notes trashed with a source carry `trashedWithSourceId`. */
export async function listTrash(): Promise<TrashContents> {
  const [notes, sources] = await Promise.all([
    db.notes.where('deletedAt').above(0).toArray(),
    db.sources.where('deletedAt').above(0).toArray(),
  ])
  const byDel = (a: { deletedAt?: number | null }, b: { deletedAt?: number | null }) => (b.deletedAt ?? 0) - (a.deletedAt ?? 0)
  return { notes: notes.sort(byDel), sources: sources.sort(byDel) }
}

/* --------------------------------- purge ---------------------------------- */

const PURGE_TABLES = () => [db.sources, db.notes, db.pdfFiles, db.pdfPageTexts, db.covers, db.deletions, db.readingSessions, db.pdfInk]

/** Automatic clean-up: the tombstone carries the row's last change, so a newer edit on another device survives a merge. */
const lastChange = (n: Note) => n.updatedAt

/** Permanent delete of a note + tombstone. Must run inside a transaction covering notes+deletions (or standalone). */
function purgeNoteRow(id: string, at = (_n: Note) => Date.now()): Promise<void> {
  // Sub-pages trashed with it are purged too; other children move to the top level.
  return db.notes
    .where('parentId')
    .equals(id)
    .toArray()
    .then((kids) =>
      Promise.all(
        kids.map((k) =>
          k.deletedAt && k.trashedWithParentId === id
            ? db.notes.delete(k.id).then(() => writeTombstone('notes', k.id, at(k)))
            : db.notes.update(k.id, { parentId: null, updatedAt: Date.now() }).then(() => undefined),
        ),
      ),
    )
    .then(() => db.notes.filter((x) => x.trashedWithParentId === id && !!x.deletedAt).toArray())
    .then((deep) => Promise.all(deep.map((k) => db.notes.delete(k.id).then(() => writeTombstone('notes', k.id, at(k))))))
    .then(() => db.notes.get(id))
    .then((n) => db.notes.delete(id).then(() => writeTombstone('notes', id, n ? at(n) : undefined)))
}

export async function purgeNote(id: string): Promise<void> {
  await db.transaction('rw', [db.notes, db.deletions], () => purgeNoteRow(id))
}

async function purgeSourceRow(id: string, deleteAllNotes = false, auto = false): Promise<void> {
  const source = await db.sources.get(id)
  if (!source) return
  const notes = await db.notes.where('sourceId').equals(id).toArray()
  const now = Date.now()
  for (const n of notes) {
    if (deleteAllNotes || n.trashedWithSourceId === id) await purgeNoteRow(n.id, auto ? lastChange : undefined)
    else await db.notes.update(n.id, { sourceId: null, updatedAt: now })
  }
  const detached = await db.notes.filter((n) => n.detachedFromSourceId === id).toArray()
  for (const n of detached) await db.notes.update(n.id, { detachedFromSourceId: undefined })
  if (source.pdfFileId) {
    await db.pdfPageTexts.where('fileId').equals(source.pdfFileId).delete()
    await db.pdfInk.where('fileId').equals(source.pdfFileId).delete()
    await db.pdfFiles.delete(source.pdfFileId)
  }
  await db.covers.delete(id)
  await db.readingSessions.where('sourceId').equals(id).delete()
  await db.sources.delete(id)
  await writeTombstone('sources', id, auto ? source.updatedAt : now)
}

/**
 * Permanently deletes a source: notes trashed with it, pdf blob, page texts, cover; writes tombstones.
 * Other notes are detached (sourceId = null), or deleted too with `deleteAllNotes`.
 */
export async function purgeSource(id: string, deleteAllNotes = false): Promise<void> {
  await db.transaction('rw', PURGE_TABLES(), () => purgeSourceRow(id, deleteAllNotes))
}

export async function emptyTrash(): Promise<{ notes: number; sources: number }> {
  return db.transaction('rw', PURGE_TABLES(), async () => {
    const { notes, sources } = await listTrash()
    for (const s of sources) await purgeSourceRow(s.id)
    for (const note of notes) {
      if (await db.notes.get(note.id)) await purgeNoteRow(note.id)
    }
    return { notes: notes.length, sources: sources.length }
  })
}

/** Purges trash items older than 30 days. Call at startup. */
export async function purgeOldTrash(now = Date.now()): Promise<{ notes: number; sources: number }> {
  const cutoff = now - TRASH_RETENTION_MS
  return db.transaction('rw', PURGE_TABLES(), async () => {
    const old = await db.sources.where('deletedAt').between(1, cutoff, true, false).toArray()
    for (const s of old) await purgeSourceRow(s.id, false, true)
    const oldNotes = await db.notes.where('deletedAt').between(1, cutoff, true, false).toArray()
    for (const note of oldNotes) {
      if (await db.notes.get(note.id)) await purgeNoteRow(note.id, lastChange)
    }
    return { notes: oldNotes.length, sources: old.length }
  })
}
