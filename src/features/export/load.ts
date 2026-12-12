import {
  getCollection,
  getNote,
  getSource,
  listNotesByCollection,
  listNotesBySource,
  listSourcesFiltered,
  type Note,
} from '../../data'
import type { ExportSourceInput } from './model'

export type ExportScope =
  | { kind: 'source'; sourceId: string }
  | { kind: 'collection'; collectionId: string }
  | { kind: 'note'; noteId: string }

export interface LoadedExportData {
  title: string
  sources: ExportSourceInput[]
  looseNotes: Note[]
}

/** Reads the book or shelf with its non-trashed notes (data layer already hides trashed rows). */
export async function loadExportData(scope: ExportScope): Promise<LoadedExportData> {
  if (scope.kind === 'source') {
    const source = await getSource(scope.sourceId)
    if (!source || source.deletedAt) throw new Error('Kaynak bulunamadı.')
    return {
      title: source.title,
      sources: [{ id: source.id, title: source.title, citable: source, notes: await listNotesBySource(source.id) }],
      looseNotes: [],
    }
  }

  if (scope.kind === 'note') {
    const note = await getNote(scope.noteId)
    if (!note) throw new Error('Not bulunamadı.')
    const source = note.sourceId ? await getSource(note.sourceId) : undefined
    const title = note.title.trim() || 'Başlıksız not'
    if (source && !source.deletedAt) {
      return { title, sources: [{ id: source.id, title: source.title, citable: source, notes: [note] }], looseNotes: [] }
    }
    return { title, sources: [], looseNotes: [note] }
  }

  const collection = await getCollection(scope.collectionId)
  if (!collection) throw new Error('Raf bulunamadı.')
  const shelfSources = await listSourcesFiltered({ collectionId: scope.collectionId, sort: 'title' })
  const sources: ExportSourceInput[] = []
  for (const s of shelfSources) {
    sources.push({ id: s.id, title: s.title, citable: s, notes: await listNotesBySource(s.id) })
  }
  const shelfNotes = await listNotesByCollection(scope.collectionId)
  return {
    title: collection.name,
    sources,
    looseNotes: shelfNotes.filter((n) => !n.sourceId),
  }
}
