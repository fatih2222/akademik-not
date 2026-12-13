import { coverColorForTitle } from './cover'
import { db } from './db'
import { extractLinkedNoteIds } from './noteLinks'
import { purgeNote, purgeSource, writeTombstone } from './trash'
import type { Collection, Concept, Note, PdfFile, Source } from './types'

const newId = () => crypto.randomUUID()

/* ---------------------------------- Notes --------------------------------- */

export type NoteInput = Partial<Omit<Note, 'id' | 'createdAt' | 'updatedAt'>>

export async function createNote(input: NoteInput = {}): Promise<Note> {
  const now = Date.now()
  const note: Note = {
    sourceId: null,
    kind: 'free',
    title: '',
    content: null,
    plainText: '',
    tags: [],
    collectionIds: [],
    pinned: false,
    deletedAt: null,
    ...input,
    id: newId(),
    createdAt: now,
    updatedAt: now,
  }
  note.linkedNoteIds = input.linkedNoteIds ?? extractLinkedNoteIds(note.content)
  await db.notes.add(note)
  return note
}

export async function updateNote(
  id: string,
  patch: Partial<Omit<Note, 'id' | 'createdAt'>>,
): Promise<void> {
  const linked =
    patch.linkedNoteIds === undefined && 'content' in patch ? { linkedNoteIds: extractLinkedNoteIds(patch.content) } : {}
  await db.notes.update(id, { ...patch, ...linked, updatedAt: Date.now() })
}

/* ---------------------------- Links & concepts ---------------------------- */

/** Non-trashed notes that link to `noteId` (newest edit first). */
export async function listBacklinks(noteId: string): Promise<Note[]> {
  const notes = await db.notes.where('linkedNoteIds').equals(noteId).toArray()
  return notes.filter((n) => alive(n) && n.id !== noteId).sort((a, b) => b.updatedAt - a.updatedAt)
}

export function getConcept(tag: string): Promise<Concept | undefined> {
  return db.concepts.get(tag)
}

/** Saves the concept definition of a tag (empty text keeps an empty record so the state merges across devices). */
export async function setConceptDescription(tag: string, text: string): Promise<void> {
  await db.concepts.put({ tag, description: text, updatedAt: Date.now() })
}

/** PERMANENT delete (+ tombstone). Prefer trashNote() for user-facing deletes. */
export async function deleteNote(id: string): Promise<void> {
  await purgeNote(id)
}

/** True when a note holds nothing worth keeping: no title, blank text, no pdf anchor, no tags. */
export function isNoteEmpty(note: Pick<Note, 'title' | 'plainText' | 'pdfAnchor' | 'tags'>): boolean {
  return !note.title.trim() && !note.plainText.trim() && !note.pdfAnchor && note.tags.length === 0
}

/**
 * A note that was emptied long after it was written (the user cleared an old note) is not
 * thrown away: it goes to the trash so it can be restored. Only notes that never held anything
 * (edited within a few minutes of creation) are hard-deleted.
 */
const NEVER_USED_MS = 5 * 60_000
function neverUsed(n: Note): boolean {
  return n.updatedAt - n.createdAt <= NEVER_USED_MS
}

/** An empty page that holds sub-pages is a container, not junk. */
async function hasLivingSubpages(id: string): Promise<boolean> {
  return (await db.notes.where('parentId').equals(id).filter((k) => !k.deletedAt).count()) > 0
}

/** An empty page that its parent shows as a row (a `subpage` node) is kept, so the row never points at nothing. */
async function isReferencedByParentRow(n: Note): Promise<boolean> {
  if (!n.parentId) return false
  const parent = await db.notes.get(n.parentId)
  if (!parent || parent.deletedAt) return false
  const json = JSON.stringify(parent.content ?? null)
  return json.includes('"subpage"') && json.includes(n.id)
}

/** Removes the note if it is empty: hard delete (+ tombstone) when it never held content, else trash. Returns true when removed. */
export async function discardNoteIfEmpty(id: string, now = Date.now()): Promise<boolean> {
  return db.transaction('rw', [db.notes, db.deletions], async () => {
    const n = await db.notes.get(id)
    if (!n || n.deletedAt || !isNoteEmpty(n) || (await hasLivingSubpages(id)) || (await isReferencedByParentRow(n))) return false
    if (neverUsed(n)) {
      await db.notes.delete(id)
      await writeTombstone('notes', id, now)
    } else {
      await db.notes.update(id, { deletedAt: now, updatedAt: now })
    }
    return true
  })
}

/** Startup cleanup: removes empty, non-trashed notes not touched for `olderThanMs` (see discardNoteIfEmpty). Returns the number removed. */
export async function cleanupEmptyNotes(olderThanMs: number, now = Date.now()): Promise<number> {
  return db.transaction('rw', [db.notes, db.deletions], async () => {
    const cutoff = now - olderThanMs
    const candidates = await db.notes.filter((n) => !n.deletedAt && n.updatedAt <= cutoff && isNoteEmpty(n)).toArray()
    const stale: Note[] = []
    for (const n of candidates) if (!(await hasLivingSubpages(n.id)) && !(await isReferencedByParentRow(n))) stale.push(n)
    for (const n of stale) {
      if (neverUsed(n)) {
        await db.notes.delete(n.id)
        await writeTombstone('notes', n.id, now)
      } else {
        await db.notes.update(n.id, { deletedAt: now, updatedAt: now })
      }
    }
    return stale.length
  })
}

export function getNote(id: string): Promise<Note | undefined> {
  return db.notes.get(id)
}

const alive = <T extends { deletedAt?: number | null }>(r: T) => !r.deletedAt

/** All (non-trashed) notes, newest first (by createdAt). */
export async function listNotes(): Promise<Note[]> {
  return db.notes.orderBy('createdAt').reverse().filter(alive).toArray()
}

/** Most recently edited (non-trashed) notes. */
export async function listRecentNotes(limit = 10): Promise<Note[]> {
  return db.notes.orderBy('updatedAt').reverse().filter(alive).limit(limit).toArray()
}

/** Notes of a source ordered by pageStart (notes without page last), then createdAt. */
export async function listNotesBySource(sourceId: string): Promise<Note[]> {
  const notes = (await db.notes.where('sourceId').equals(sourceId).toArray()).filter(alive)
  return notes.sort((a, b) => {
    const pa = a.pageStart ?? Number.POSITIVE_INFINITY
    const pb = b.pageStart ?? Number.POSITIVE_INFINITY
    if (pa !== pb) return pa < pb ? -1 : 1
    return a.createdAt - b.createdAt
  })
}

export async function listNotesByTag(tag: string): Promise<Note[]> {
  const notes = (await db.notes.where('tags').equals(tag).toArray()).filter(alive)
  return notes.sort((a, b) => b.createdAt - a.createdAt)
}

export async function listNotesByCollection(collectionId: string): Promise<Note[]> {
  const notes = (await db.notes.where('collectionIds').equals(collectionId).toArray()).filter(alive)
  return notes.sort((a, b) => b.createdAt - a.createdAt)
}

/* --------------------------------- Sources -------------------------------- */

export type SourceInput = Partial<Omit<Source, 'id' | 'createdAt' | 'updatedAt'>> & {
  title: string
}

export async function createSource(input: SourceInput): Promise<Source> {
  const now = Date.now()
  const source: Source = {
    type: 'book',
    authors: [],
    tags: [],
    collectionIds: [],
    status: 'to-read',
    favorite: false,
    hasCover: false,
    coverColor: coverColorForTitle(input.title),
    deletedAt: null,
    ...input,
    id: newId(),
    createdAt: now,
    updatedAt: now,
  }
  await db.sources.add(source)
  return source
}

export async function updateSource(
  id: string,
  patch: Partial<Omit<Source, 'id' | 'createdAt'>>,
): Promise<void> {
  await db.sources.update(id, { ...patch, updatedAt: Date.now() })
}

/**
 * PERMANENTLY deletes a source (+ tombstone). If `deleteNotes` is true its notes are deleted too,
 * otherwise they are kept and detached (sourceId = null).
 * PDF sources also lose their PdfFile and extracted page texts; the cover is removed.
 * Prefer trashSource() for user-facing deletes.
 */
export async function deleteSource(id: string, deleteNotes: boolean): Promise<void> {
  await purgeSource(id, deleteNotes)
}

export function getSource(id: string): Promise<Source | undefined> {
  return db.sources.get(id)
}

/** All (non-trashed) sources, most recently updated first. See also listSourcesFiltered in library.ts. */
export async function listSources(): Promise<Source[]> {
  return db.sources.orderBy('updatedAt').reverse().filter(alive).toArray()
}

export function getSourceByPdfFileId(fileId: string): Promise<Source | undefined> {
  return db.sources.filter((s) => s.pdfFileId === fileId).first()
}

/** Stores a PDF file and creates a 'pdf' Source (title from filename). */
export async function addPdf(file: File): Promise<{ source: Source; pdfFile: PdfFile }> {
  const now = Date.now()
  const pdfFile: PdfFile = {
    id: newId(),
    name: file.name,
    size: file.size,
    blob: file,
    createdAt: now,
  }
  const source: Source = {
    id: newId(),
    type: 'pdf',
    title: file.name.replace(/\.pdf$/i, ''),
    authors: [],
    tags: [],
    collectionIds: [],
    status: 'to-read',
    favorite: false,
    hasCover: false,
    coverColor: coverColorForTitle(file.name),
    deletedAt: null,
    pdfFileId: pdfFile.id,
    createdAt: now,
    updatedAt: now,
  }
  await db.transaction('rw', [db.pdfFiles, db.sources], async () => {
    await db.pdfFiles.add(pdfFile)
    await db.sources.add(source)
  })
  return { source, pdfFile }
}

export function getPdfFile(id: string): Promise<PdfFile | undefined> {
  return db.pdfFiles.get(id)
}

/* ------------------------------- Collections ------------------------------ */

export type CollectionInput = Partial<Omit<Collection, 'id' | 'createdAt'>> & { name: string }

export async function createCollection(input: CollectionInput): Promise<Collection> {
  const collection: Collection = {
    color: '#2f5d62',
    parentId: null,
    ...input,
    id: newId(),
    createdAt: Date.now(),
  }
  await db.collections.add(collection)
  return collection
}

export async function updateCollection(
  id: string,
  patch: Partial<Omit<Collection, 'id' | 'createdAt'>>,
): Promise<void> {
  await db.collections.update(id, patch)
}

/** Deletes a collection, removes it from notes/sources and re-parents children to its parent. */
export async function deleteCollection(id: string): Promise<void> {
  await db.transaction('rw', [db.collections, db.notes, db.sources, db.deletions], async () => {
    const col = await db.collections.get(id)
    if (!col) return
    await writeTombstone('collections', id)
    await db.collections.where('parentId').equals(id).modify({ parentId: col.parentId })
    const strip = (ids: string[]) => ids.filter((c) => c !== id)
    await db.notes
      .where('collectionIds')
      .equals(id)
      .modify((n) => {
        n.collectionIds = strip(n.collectionIds)
      })
    await db.sources
      .where('collectionIds')
      .equals(id)
      .modify((s) => {
        s.collectionIds = strip(s.collectionIds)
      })
    await db.collections.delete(id)
  })
}

export function getCollection(id: string): Promise<Collection | undefined> {
  return db.collections.get(id)
}

export async function listCollections(): Promise<Collection[]> {
  const all = await db.collections.toArray()
  return all.sort((a, b) => a.name.localeCompare(b.name, 'tr'))
}

/* ---------------------------------- Tags ---------------------------------- */

export interface TagCount {
  tag: string
  count: number
}

/** Distinct tags across notes and sources with usage counts, most used first. */
export async function listAllTags(): Promise<TagCount[]> {
  const counts = new Map<string, number>()
  const add = (tags: string[]) => {
    for (const t of new Set(tags)) counts.set(t, (counts.get(t) ?? 0) + 1)
  }
  await db.notes.each((n) => {
    if (!n.deletedAt) add(n.tags)
  })
  await db.sources.each((s) => {
    if (!s.deletedAt) add(s.tags)
  })
  return [...counts.entries()]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'tr'))
}
