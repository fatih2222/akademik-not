import {
  db,
  extractLinkedNoteIds,
  getCollection,
  getNote,
  getSource,
  listNotesByCollection,
  listNotesBySource,
  listSourcesFiltered,
  pageLabel,
  type Note,
} from '../../data'
import { extractSubpageRowIds } from '../editor/subpage'
import type { ExportSourceInput } from './model'

export type ExportScope =
  | { kind: 'source'; sourceId: string }
  | { kind: 'collection'; collectionId: string }
  | { kind: 'note'; noteId: string }

export interface LoadedExportData {
  title: string
  sources: ExportSourceInput[]
  looseNotes: Note[]
  /** Titles of every living note the exported notes link to (one query); deleted targets are absent. */
  linkTitles: Map<string, string>
}

export interface LoadOptions {
  /** Shelves: also export the sub-notes of the notes on the shelf (default true). */
  includeChildren?: boolean
}

/** Titles of the notes linked from `notes`, collected with a single bulk read. */
async function loadLinkTitles(notes: readonly Pick<Note, 'content'>[]): Promise<Map<string, string>> {
  const ids = new Set<string>()
  for (const n of notes) for (const id of [...extractLinkedNoteIds(n.content), ...extractSubpageRowIds(n.content)]) ids.add(id)
  const titles = new Map<string, string>()
  if (ids.size === 0) return titles
  const found = await db.notes.bulkGet([...ids])
  for (const n of found) if (n && !n.deletedAt) titles.set(n.id, pageLabel(n))
  return titles
}

/** Living descendants (by parentId) of `roots` that are not already in `roots`. */
async function descendantsOf(roots: readonly Note[]): Promise<Note[]> {
  const all = (await db.notes.toArray()).filter((n) => !n.deletedAt)
  const kids = new Map<string, Note[]>()
  for (const n of all) {
    if (!n.parentId) continue
    const list = kids.get(n.parentId)
    if (list) list.push(n)
    else kids.set(n.parentId, [n])
  }
  const seen = new Set(roots.map((n) => n.id))
  const out: Note[] = []
  const stack = roots.map((n) => n.id)
  while (stack.length > 0) {
    for (const c of kids.get(stack.pop()!) ?? []) {
      if (seen.has(c.id)) continue
      seen.add(c.id)
      out.push(c)
      stack.push(c.id)
    }
  }
  return out
}

/** Reads the book or shelf with its non-trashed notes (data layer already hides trashed rows). */
export async function loadExportData(scope: ExportScope, options: LoadOptions = {}): Promise<LoadedExportData> {
  if (scope.kind === 'source') {
    const source = await getSource(scope.sourceId)
    if (!source || source.deletedAt) throw new Error('Kaynak bulunamadı.')
    const notes = await listNotesBySource(source.id)
    return {
      title: source.title,
      sources: [{ id: source.id, title: source.title, citable: source, notes }],
      looseNotes: [],
      linkTitles: await loadLinkTitles(notes),
    }
  }

  if (scope.kind === 'note') {
    const note = await getNote(scope.noteId)
    if (!note) throw new Error('Not bulunamadı.')
    const source = note.sourceId ? await getSource(note.sourceId) : undefined
    const title = note.title.trim() || 'Başlıksız not'
    const linkTitles = await loadLinkTitles([note])
    if (source && !source.deletedAt) {
      return { title, sources: [{ id: source.id, title: source.title, citable: source, notes: [note] }], looseNotes: [], linkTitles }
    }
    return { title, sources: [], looseNotes: [note], linkTitles }
  }

  const collection = await getCollection(scope.collectionId)
  if (!collection) throw new Error('Raf bulunamadı.')
  const shelfSources = await listSourcesFiltered({ collectionId: scope.collectionId, sort: 'title' })
  const sources: ExportSourceInput[] = []
  const inSources = new Set<string>()
  for (const s of shelfSources) {
    const notes = await listNotesBySource(s.id)
    notes.forEach((n) => inSources.add(n.id))
    sources.push({ id: s.id, title: s.title, citable: s, notes })
  }
  const shelfNotes = await listNotesByCollection(scope.collectionId)
  const withKids = options.includeChildren === false ? shelfNotes : [...shelfNotes, ...(await descendantsOf(shelfNotes))]
  const rest = withKids.filter((n) => !inSources.has(n.id))
  const looseNotes: Note[] = []
  const bySource = new Map(sources.map((s) => [s.id, s]))
  for (const n of rest) {
    const src = n.sourceId ? await getSource(n.sourceId) : undefined
    if (!src || src.deletedAt) {
      looseNotes.push(n)
      continue
    }
    let entry = bySource.get(src.id)
    if (!entry) {
      entry = { id: src.id, title: src.title, citable: src, notes: [] }
      bySource.set(src.id, entry)
      sources.push(entry)
    }
    entry.notes.push(n)
  }
  return {
    title: collection.name,
    sources,
    looseNotes,
    linkTitles: await loadLinkTitles([...sources.flatMap((s) => s.notes), ...looseNotes]),
  }
}
