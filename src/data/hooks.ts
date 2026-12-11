import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { db } from './db'
import {
  getLibraryStats,
  listContinueReading,
  listNotesForSourceOrdered,
  listSourcesFiltered,
  type SourceFilter,
} from './library'
import { listTrash } from './trash'
import {
  getCollection,
  getConcept,
  getNote,
  listBacklinks,
  getSource,
  getSourceByPdfFileId,
  listAllTags,
  listCollections,
  listNotes,
  listNotesByCollection,
  listNotesBySource,
  listNotesByTag,
  listRecentNotes,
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

/** Non-trashed notes linking to `noteId`. */
export const useBacklinks = (noteId: string | undefined) =>
  useLiveQuery(() => (noteId ? listBacklinks(noteId) : []), [noteId])
/** Concept record of a tag; `null` when none saved yet. */
export const useConcept = (tag: string | undefined) =>
  useLiveQuery(async () => (tag ? ((await getConcept(tag)) ?? null) : null), [tag])

export const useAllTags =() => useLiveQuery(() => listAllTags(), [])

/** Notes of a PDF file that carry a pdfAnchor (highlights). */
export const usePdfHighlights = (sourceId: string | undefined) =>
  useLiveQuery(
    async () =>
      sourceId
        ? (await db.notes.where('sourceId').equals(sourceId).toArray()).filter((n) => !!n.pdfAnchor && !n.deletedAt)
        : [],
    [sourceId],
  )

/* ---- v2 hooks ---- */

export const useSourcesFiltered = (opts: SourceFilter = {}) => {
  const key = JSON.stringify(opts)
  return useLiveQuery(() => listSourcesFiltered(opts), [key])
}
export const useContinueReading = (limit = 10) => useLiveQuery(() => listContinueReading(limit), [limit])
export const useRecentNotes = (limit = 10) => useLiveQuery(() => listRecentNotes(limit), [limit])
export const useNotesForSourceOrdered = (sourceId: string | undefined, pinnedFirst = false) =>
  useLiveQuery(() => (sourceId ? listNotesForSourceOrdered(sourceId, { pinnedFirst }) : []), [sourceId, pinnedFirst])
export const useLibraryStats = () => useLiveQuery(() => getLibraryStats(), [])
export const useTrash = () => useLiveQuery(() => listTrash(), [])

/** Object URL of a source's cover image (null when none). Revoked automatically. */
export function useCoverUrl(sourceId: string | undefined): string | null {
  const stamp = useLiveQuery(
    async () => (sourceId ? ((await db.covers.get(sourceId))?.updatedAt ?? 0) : 0),
    [sourceId],
  )
  const [loaded, setLoaded] = useState<{ sourceId: string; stamp: number; url: string } | null>(null)
  useEffect(() => {
    if (!sourceId || !stamp) return
    let cancelled = false
    let created: string | null = null
    void db.covers.get(sourceId).then((rec) => {
      if (cancelled || !rec) return
      created = URL.createObjectURL(rec.blob)
      setLoaded({ sourceId, stamp, url: created })
    })
    return () => {
      cancelled = true
      if (created) URL.revokeObjectURL(created)
    }
  }, [sourceId, stamp])
  return loaded && loaded.sourceId === sourceId && loaded.stamp === stamp ? loaded.url : null
}
