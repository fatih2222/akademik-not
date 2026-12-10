import Dexie, { type Table } from 'dexie'
import type { Collection, Note, PdfFile, PdfPageText, Source } from './types'

export class AkademikNotDB extends Dexie {
  notes!: Table<Note, string>
  sources!: Table<Source, string>
  collections!: Table<Collection, string>
  pdfFiles!: Table<PdfFile, string>
  pdfPageTexts!: Table<PdfPageText, string>

  constructor(name = 'akademik-not') {
    super(name)
    this.version(1).stores({
      notes: 'id, sourceId, kind, *tags, *collectionIds, createdAt, updatedAt',
      sources: 'id, type, title, *authors, *tags, *collectionIds, updatedAt',
      collections: 'id, name, parentId',
      pdfFiles: 'id, name',
      pdfPageTexts: 'id, fileId, page',
    })
  }
}

export const db = new AkademikNotDB()
