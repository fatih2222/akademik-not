import { db } from './db'
import type { Collection, Note, PdfFile, Source } from './types'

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
    ...input,
    id: newId(),
    createdAt: now,
    updatedAt: now,
  }
  await db.notes.add(note)
  return note
}

export async function updateNote(
  id: string,
  patch: Partial<Omit<Note, 'id' | 'createdAt'>>,
): Promise<void> {
  await db.notes.update(id, { ...patch, updatedAt: Date.now() })
}

export async function deleteNote(id: string): Promise<void> {
  await db.notes.delete(id)
}

export function getNote(id: string): Promise<Note | undefined> {
  return db.notes.get(id)
}

/** All notes, newest first (by createdAt). */
export async function listNotes(): Promise<Note[]> {
  return db.notes.orderBy('createdAt').reverse().toArray()
}

/** Notes of a source ordered by pageStart (notes without page last), then createdAt. */
export async function listNotesBySource(sourceId: string): Promise<Note[]> {
  const notes = await db.notes.where('sourceId').equals(sourceId).toArray()
  return notes.sort((a, b) => {
    const pa = a.pageStart ?? Number.POSITIVE_INFINITY
    const pb = b.pageStart ?? Number.POSITIVE_INFINITY
    if (pa !== pb) return pa < pb ? -1 : 1
    return a.createdAt - b.createdAt
  })
}

export async function listNotesByTag(tag: string): Promise<Note[]> {
  const notes = await db.notes.where('tags').equals(tag).toArray()
  return notes.sort((a, b) => b.createdAt - a.createdAt)
}

export async function listNotesByCollection(collectionId: string): Promise<Note[]> {
  const notes = await db.notes.where('collectionIds').equals(collectionId).toArray()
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
 * Deletes a source. If `deleteNotes` is true its notes are deleted too,
 * otherwise they are kept and detached (sourceId = null).
 * PDF sources also lose their PdfFile and extracted page texts.
 */
export async function deleteSource(id: string, deleteNotes: boolean): Promise<void> {
  await db.transaction('rw', [db.sources, db.notes, db.pdfFiles, db.pdfPageTexts], async () => {
    const source = await db.sources.get(id)
    if (!source) return
    if (deleteNotes) {
      await db.notes.where('sourceId').equals(id).delete()
    } else {
      await db.notes.where('sourceId').equals(id).modify({ sourceId: null, updatedAt: Date.now() })
    }
    if (source.pdfFileId) {
      await db.pdfPageTexts.where('fileId').equals(source.pdfFileId).delete()
      await db.pdfFiles.delete(source.pdfFileId)
    }
    await db.sources.delete(id)
  })
}

export function getSource(id: string): Promise<Source | undefined> {
  return db.sources.get(id)
}

/** All sources, most recently updated first. */
export async function listSources(): Promise<Source[]> {
  return db.sources.orderBy('updatedAt').reverse().toArray()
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
  await db.transaction('rw', [db.collections, db.notes, db.sources], async () => {
    const col = await db.collections.get(id)
    if (!col) return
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
  await db.notes.each((n) => add(n.tags))
  await db.sources.each((s) => add(s.tags))
  return [...counts.entries()]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'tr'))
}
