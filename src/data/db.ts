import Dexie, { type Table } from 'dexie'
import { coverColorForTitle } from './cover'
import { extractLinkedNoteIds } from './noteLinks'
import type { Collection, Concept, CoverRecord, Deletion, Note, PdfFile, PdfPageText, Source, ReadingSession, PdfInk } from './types'

export class AkademikNotDB extends Dexie {
  notes!: Table<Note, string>
  sources!: Table<Source, string>
  collections!: Table<Collection, string>
  pdfFiles!: Table<PdfFile, string>
  pdfPageTexts!: Table<PdfPageText, string>
  covers!: Table<CoverRecord, string>
  deletions!: Table<Deletion, string>
  concepts!: Table<Concept, string>
  readingSessions!: Table<ReadingSession, string>
  pdfInk!: Table<PdfInk, string>

  constructor(name = 'akademik-not') {
    super(name)
    this.version(1).stores({
      notes: 'id, sourceId, kind, *tags, *collectionIds, createdAt, updatedAt',
      sources: 'id, type, title, *authors, *tags, *collectionIds, updatedAt',
      collections: 'id, name, parentId',
      pdfFiles: 'id, name',
      pdfPageTexts: 'id, fileId, page',
    })
    // v2: library fields, trash, covers, tombstones. Existing rows get defaults; updatedAt is NOT bumped.
    this.version(2)
      .stores({
        notes: 'id, sourceId, kind, *tags, *collectionIds, createdAt, updatedAt, deletedAt',
        sources: 'id, type, title, *authors, *tags, *collectionIds, updatedAt, status, deletedAt',
        covers: 'sourceId',
        deletions: 'id, table, deletedAt',
      })
      .upgrade(async (tx) => {
        await tx
          .table('sources')
          .toCollection()
          .modify((s: Source) => {
            s.status ??= 'to-read'
            s.favorite ??= false
            s.hasCover ??= false
            s.coverColor ??= coverColorForTitle(s.title ?? '')
            s.deletedAt ??= null
          })
        await tx
          .table('notes')
          .toCollection()
          .modify((n: Note) => {
            n.pinned ??= false
            n.deletedAt ??= null
          })
      })
    // v3: note links (backlinks index) and concept pages. updatedAt is NOT bumped.
    this.version(3)
      .stores({
        notes: 'id, sourceId, kind, *tags, *collectionIds, createdAt, updatedAt, deletedAt, *linkedNoteIds',
        concepts: 'tag, updatedAt',
      })
      .upgrade(async (tx) => {
        await tx
          .table('notes')
          .toCollection()
          .modify((n: Note) => {
            n.linkedNoteIds = extractLinkedNoteIds(n.content)
          })
      })
    // v4: reading sessions (timer, stats, streak).
    this.version(4).stores({
      readingSessions: 'id, sourceId, startedAt',
    })
    // v5: page tree (notes nested under notes). Existing notes stay top level (no parentId).
    this.version(5).stores({
      notes: 'id, sourceId, kind, *tags, *collectionIds, createdAt, updatedAt, deletedAt, *linkedNoteIds, parentId',
    })
    // v6: pen ink on PDF pages (one row per file + page).
    this.version(6).stores({
      pdfInk: 'id, fileId, [fileId+page], updatedAt',
    })
  }
}

export const db = new AkademikNotDB()
