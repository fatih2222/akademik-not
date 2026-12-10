import { useLiveQuery } from 'dexie-react-hooks'
import { db } from './db'
import {
  getCollection,
  getNote,
  getSource,
  getSourceByPdfFileId,
  listAllTags,
  listCollections,
  listNotes,
  listNotesByCollection,
  listNotesBySource,
  listNotesByTag,
  listSources,
} from './repo'

/*
 * All hooks return `undefined` while loading (useLiveQuery semantics).
 * For single-record hooks a missing record is `null`-like: loaded + not found => `null`.
 */

export const useNotes = () => useLiveQuery(() => listNotes(), [])
export const useNote = (id: string | undefined) =>
  useLiveQuery(async () => (id ? ((await getNote(id)) ?? null) : null), [id])
export const useNotesBySource = (sourceId: string | undefined) =>
  useLiveQuery(() => (sourceId ? listNotesBySource(sourceId) : []), [sourceId])
export const useNotesByTag = (tag: string | undefined) =>
  useLiveQuery(() => (tag ? listNotesByTag(tag) : []), [tag])
export const useNotesByCollection = (collectionId: string | undefined) =>
  useLiveQuery(() => (collectionId ? listNotesByCollection(collectionId) : []), [collectionId])

export const useSources = () => useLiveQuery(() => listSources(), [])
export const useSource = (id: string | undefined) =>
  useLiveQuery(async () => (id ? ((await getSource(id)) ?? null) : null), [id])
export const useSourceByPdfFileId = (fileId: string | undefined) =>
  useLiveQuery(async () => (fileId ? ((await getSourceByPdfFileId(fileId)) ?? null) : null), [fileId])

export const useCollections = () => useLiveQuery(() => listCollections(), [])
export const useCollection = (id: string | undefined) =>
  useLiveQuery(async () => (id ? ((await getCollection(id)) ?? null) : null), [id])

export const useAllTags = () => useLiveQuery(() => listAllTags(), [])

/** Notes of a PDF file that carry a pdfAnchor (highlights). */
export const usePdfHighlights = (sourceId: string | undefined) =>
  useLiveQuery(
    async () =>
      sourceId
        ? (await db.notes.where('sourceId').equals(sourceId).toArray()).filter((n) => !!n.pdfAnchor)
        : [],
    [sourceId],
  )
